import { createRemoteJWKSet, jwtVerify } from "jose";
import site from "../site.json";
import { busy, connected, dropEvent, outsideBusy, putEvent } from "./calendar.js";
import { bangkokDay, openTimes } from "./times.js";

const SLIP_LIMIT = 8 * 1024 * 1024;

class Refused extends Error {
  constructor(status, code) {
    super(code);
    Object.assign(this, { status, code });
  }
}
const json = (data, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
const log = (message, more = {}) => console.log(JSON.stringify({ message, ...more }));

async function hash(text) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function body(request) {
  if (!request.headers.get("Content-Type")?.startsWith("application/json")) throw new Refused(415, "json-only");
  if (+(request.headers.get("Content-Length") ?? 1e9) > 10_000) throw new Refused(413, "too-long");
  try {
    const data = await request.json();
    if (data && typeof data === "object") return data;
  } catch {}
  throw new Refused(400, "bad-json");
}

function details(data) {
  const text = (key, most) => {
    const value = typeof data[key] === "string" ? data[key].trim() : "";
    if (value.length > most) throw new Refused(400, key);
    return value;
  };
  const d = { first: text("first", 80), last: text("last", 80), phone: text("phone", 20).replace(/[\s-]/g, ""), email: text("email", 200), message: text("message", 2000) };
  if (!d.first) throw new Refused(400, "first");
  if (!d.last) throw new Refused(400, "last");
  if (!/^(\+66|0)\d{8,9}$/.test(d.phone)) throw new Refused(400, "phone");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) throw new Refused(400, "email");
  if (data.consent !== true) throw new Refused(400, "consent");
  return d;
}

// A client can only touch the booking whose key their browser was given.
async function own(request, env, id) {
  const row = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(id).first();
  const given = await hash(request.headers.get("X-Booking-Key") ?? "");
  const same = row && crypto.subtle.timingSafeEqual(new TextEncoder().encode(given), new TextEncoder().encode(row.key_hash));
  if (!same) throw new Refused(404, "not-found");
  return row;
}

// Free means: a working time, not booked here, and clear in the coach's calendar.
// If the calendar cannot be read we offer nothing, rather than a time that may be taken.
async function free(env) {
  const now = Date.now();
  const { results } = await env.DB.prepare("SELECT day, time FROM bookings WHERE day >= ? AND status <> 'cancelled'").bind(bangkokDay(now)).all();
  const days = openTimes(site.booking, now, results);
  if (!site.booking.googleCalendar) return days;
  try {
    if (!connected(env)) throw new Error("calendar is not connected");
    return outsideBusy(days, await busy(env, now, now + (site.booking.daysAhead + 2) * 864e5), site.booking);
  } catch (error) {
    console.error(JSON.stringify({ message: "calendar not read", error: String(error) }));
    throw new Refused(503, "calendar");
  }
}

// Brings the calendar in line with a booking. If Google is down the nightly run tries again.
async function sync(env, id, origin) {
  if (!site.booking.googleCalendar || !connected(env)) return false;
  const row = await env.DB.prepare("SELECT * FROM bookings WHERE id=?").bind(id).first();
  if (!row?.day) return true;
  try {
    await (row.status === "cancelled" ? dropEvent(env, row) : putEvent(env, row, site.booking.length, origin));
    await env.DB.prepare("UPDATE bookings SET synced=status WHERE id=?").bind(id).run();
    return true;
  } catch (error) {
    console.error(JSON.stringify({ message: "calendar not updated", id, error: String(error) }));
    return false;
  }
}

// Trust the first bytes of the file, not the name or type the browser gives.
function pictureType(b) {
  const word = (from, to) => String.fromCharCode(...b.slice(from, to));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (word(1, 4) === "PNG") return "image/png";
  if (word(0, 4) === "RIFF" && word(8, 12) === "WEBP") return "image/webp";
  if (word(4, 8) === "ftyp" && ["heic", "heix", "mif1"].includes(word(8, 12))) return "image/heic";
}

async function client(request, env, ctx, path) {
  const { method } = request;
  if (method === "GET" && path === "/api/times") return json({ days: await free(env) });

  const who = request.headers.get("CF-Connecting-IP") ?? "local";
  if (!(await env.LIMIT.limit({ key: who })).success) throw new Refused(429, "slow-down");

  if (method === "POST" && path === "/api/bookings") {
    const data = await body(request);
    if (data.website) return json({ id: crypto.randomUUID(), key: "x" }); // a hidden field only bots fill in
    const d = details(data);
    const id = crypto.randomUUID();
    const key = crypto.randomUUID() + crypto.randomUUID();
    const now = new Date().toISOString();
    await env.DB.prepare("INSERT INTO bookings (id, key_hash, first, last, phone, email, message, lang, consent_at, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .bind(id, await hash(key), d.first, d.last, d.phone, d.email, d.message, data.lang === "en" ? "en" : "th", now, now)
      .run();
    log("registered", { id });
    return json({ id, key }, 201);
  }

  const [, id, part] = path.match(/^\/api\/bookings\/([\w-]{36})(?:\/(slip|time))?$/) ?? [];
  if (!id) throw new Refused(404, "not-found");
  const row = await own(request, env, id);

  if (method === "PUT" && !part) {
    if (!["started", "paid"].includes(row.status)) throw new Refused(409, "already-booked");
    const d = details(await body(request));
    await env.DB.prepare("UPDATE bookings SET first=?, last=?, phone=?, email=?, message=? WHERE id=?").bind(d.first, d.last, d.phone, d.email, d.message, id).run();
    return json({ ok: true });
  }

  if (method === "PUT" && part === "slip") {
    if (!["started", "paid"].includes(row.status)) throw new Refused(409, "already-booked");
    const size = +(request.headers.get("Content-Length") ?? 0);
    if (!size) throw new Refused(411, "no-file");
    if (size > SLIP_LIMIT) throw new Refused(413, "slip-size");
    const file = await request.arrayBuffer();
    const type = file.byteLength <= SLIP_LIMIT && pictureType(new Uint8Array(file, 0, Math.min(16, file.byteLength)));
    if (!type) throw new Refused(415, "slip-type");
    const name = `${id}/${crypto.randomUUID()}`;
    await env.SLIPS.put(name, file, { httpMetadata: { contentType: type } });
    await env.DB.prepare("UPDATE bookings SET slip=?, status='paid' WHERE id=?").bind(name, id).run();
    if (row.slip) await env.SLIPS.delete(row.slip);
    log("slip received", { id });
    return json({ ok: true });
  }

  if (method === "POST" && part === "time") {
    if (row.status !== "paid") throw new Refused(409, row.status === "started" ? "no-slip" : "already-booked");
    const { day, time } = await body(request);
    if (!(await free(env)).some((d) => d.day === day && d.times.includes(time))) throw new Refused(409, "taken");
    try {
      await env.DB.prepare("UPDATE bookings SET day=?, time=?, status='booked' WHERE id=?").bind(day, time, id).run();
    } catch (error) {
      if (String(error).includes("UNIQUE")) throw new Refused(409, "taken");
      throw error;
    }
    log("time booked", { id });
    const { origin } = new URL(request.url);
    ctx.waitUntil(Promise.all([sync(env, id, origin), tell(env, origin, day, time)]));
    return json({ ok: true, day, time });
  }
  throw new Refused(405, "method");
}

// The note holds no name or contact details; those stay behind the sign-in.
async function tell(env, origin, day, time) {
  if (!env.EMAIL || !env.NOTIFY_FROM || !env.NOTIFY_TO) return;
  try {
    await env.EMAIL.send({ from: env.NOTIFY_FROM, to: env.NOTIFY_TO, subject: `จองใหม่: ${day} ${time}`, text: `มีการจองใหม่ วันที่ ${day} เวลา ${time}\nดูสลิปและยืนยันได้ที่ ${origin}/admin/` });
  } catch (error) {
    console.error(JSON.stringify({ message: "note not sent", error: error.code ?? String(error) }));
  }
}

// Only people allowed in Cloudflare Access get past here. With nothing set up, nobody does.
let keys;
async function staff(request, env) {
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!env.TEAM_DOMAIN || !env.POLICY_AUD || !token) throw new Refused(403, "sign-in");
  keys ??= createRemoteJWKSet(new URL(env.TEAM_DOMAIN + "/cdn-cgi/access/certs"));
  try {
    await jwtVerify(token, keys, { issuer: env.TEAM_DOMAIN, audience: env.POLICY_AUD });
  } catch {
    throw new Refused(403, "sign-in");
  }
}

async function admin(request, env, path) {
  const { method } = request;
  if (method === "GET" && path === "/admin/api/bookings") {
    const { results } = await env.DB.prepare(
      "SELECT id, status, first, last, phone, email, message, lang, slip IS NOT NULL AS slip, day, time, created_at, day IS NULL OR synced IS status AS in_calendar FROM bookings ORDER BY created_at DESC LIMIT 500",
    ).all();
    return json({ bookings: results, calendar: site.booking.googleCalendar && connected(env) });
  }
  const [, id, part] = path.match(/^\/admin\/api\/bookings\/([\w-]{36})(?:\/(slip))?$/) ?? [];
  const row = id && (await env.DB.prepare("SELECT * FROM bookings WHERE id=?").bind(id).first());
  if (!row) throw new Refused(404, "not-found");
  if (method === "GET" && part) {
    const slip = row.slip && (await env.SLIPS.get(row.slip));
    if (!slip) throw new Refused(404, "not-found");
    return new Response(slip.body, { headers: { "Content-Type": slip.httpMetadata.contentType, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  }
  if (method === "POST" && !part) {
    const { status } = await body(request);
    const allowed = { confirmed: ["booked"], cancelled: ["started", "paid", "booked", "confirmed"] };
    if (!allowed[status]?.includes(row.status)) throw new Refused(409, "status");
    await env.DB.prepare("UPDATE bookings SET status=? WHERE id=?").bind(status, id).run();
    log("status changed", { id, status });
    return json({ ok: true, calendar: await sync(env, id, new URL(request.url).origin) });
  }
  if (method === "DELETE" && !part) {
    // The calendar event goes first, so a client's name is never left behind there.
    if (row.day && row.status !== "cancelled" && connected(env)) await dropEvent(env, row);
    await erase(env, [row]);
    log("erased", { id });
    return json({ ok: true });
  }
  throw new Refused(405, "method");
}

async function erase(env, rows) {
  const slips = rows.map((r) => r.slip).filter(Boolean);
  if (slips.length) await env.SLIPS.delete(slips);
  if (rows.length) await env.DB.batch(rows.map((r) => env.DB.prepare("DELETE FROM bookings WHERE id=?").bind(r.id)));
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    try {
      // Changes must come from this site's own pages.
      if (request.method !== "GET" && request.method !== "HEAD" && request.headers.get("Origin") !== url.origin) throw new Refused(403, "origin");
      if (url.pathname.startsWith("/admin")) {
        await staff(request, env);
        return url.pathname.startsWith("/admin/api/") ? await admin(request, env, url.pathname) : await env.ASSETS.fetch(request);
      }
      return await client(request, env, ctx, url.pathname);
    } catch (error) {
      if (error instanceof Refused) return json({ error: error.code }, error.status);
      console.error(JSON.stringify({ message: "failed", path: url.pathname.replace(/[\w-]{36}/, ":id"), error: String(error) }));
      return json({ error: "server" }, 500);
    }
  },

  // Every night: retry calendar changes that failed, then forget what is no longer needed.
  // The privacy policy quotes the same number of days.
  async scheduled(_event, env) {
    const now = Date.now();
    const late = await env.DB.prepare("SELECT id FROM bookings WHERE day >= ? AND synced IS NOT status LIMIT 50").bind(bangkokDay(now)).all();
    for (const { id } of late.results) await sync(env, id, site.url ?? "");
    const { results } = await env.DB.prepare(
      "SELECT * FROM bookings WHERE (day IS NULL AND created_at < ?) OR (day IS NOT NULL AND day < ?) LIMIT 500",
    )
      .bind(new Date(now - site.keep.unfinishedDays * 864e5).toISOString(), bangkokDay(now, -site.keep.finishedDays))
      .all();
    for (const row of results) if (row.day && row.status !== "cancelled" && connected(env)) await dropEvent(env, row);
    await erase(env, results);
    log("old records erased", { count: results.length });
  },
};
