// What the public site and the coach's back office share: free times, bookings, the calendar and notes.
import site from "../site.json";
import { busy, connected, dropEvent, outsideBusy, putEvent } from "./calendar.js";
import { workingTimes } from "./hours.js";
import { bangkokDay, openTimes } from "./times.js";

export const AHEAD = { noticeDays: 0, daysAhead: 366 }; // the coach adds bookings from LINE by hand, often far ahead
export const HOLD = 35 * 60e3; // how long a chosen time is kept for someone who has not paid; the site says 30 minutes

export class Refused extends Error {
  constructor(status, code) {
    super(code);
    Object.assign(this, { status, code });
  }
}
export const json = (data, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
export const log = (message, more = {}) => console.log(JSON.stringify({ message, ...more }));

export async function hash(text) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function body(request, most = 10_000) {
  if (!request.headers.get("Content-Type")?.startsWith("application/json")) throw new Refused(415, "json-only");
  if (+(request.headers.get("Content-Length") ?? 1e9) > most) throw new Refused(413, "too-long");
  try {
    const data = await request.json();
    if (data && typeof data === "object") return data;
  } catch {}
  throw new Refused(400, "bad-json");
}

export function details(data) {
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

// Free means: a working time, not booked or held here, and clear in the coach's calendar.
// A client's own unpaid hold does not stand in their way, even if they start again in a new tab.
// If the calendar cannot be read we offer nothing, rather than a time that may be taken.
// The coach may book sooner and further ahead than clients can.
export async function free(env, me = {}, coach = false) {
  const now = Date.now();
  const { results } = await env.DB.prepare(
    "SELECT day, time FROM bookings WHERE day >= ? AND status <> 'cancelled' AND id IS NOT ? AND NOT (status = 'started' AND (hold < ? OR (phone IS ? AND email IS ?)))",
  )
    .bind(bangkokDay(now), me.id ?? null, now, me.phone ?? null, me.email ?? null)
    .all();
  const rules = { ...(await workingTimes(env)), ...(coach && AHEAD) };
  const days = openTimes(rules, now, results);
  if (!site.booking.googleCalendar) return days;
  try {
    if (!connected(env)) throw new Error("calendar is not connected");
    return outsideBusy(days, await busy(env, now, now + (rules.daysAhead + 2) * 864e5), site.booking);
  } catch (error) {
    console.error(JSON.stringify({ message: "calendar not read", error: String(error) }));
    throw new Refused(503, "calendar");
  }
}

export const offers = (days, day, time) => days.some((d) => d.day === day && d.times.includes(time));

// Takes a time for one booking, together with whatever else that change writes down. Times whose hold
// has run out are let go first, and so are other unpaid holds of the same person.
export async function claim(env, me, statement) {
  const letGo = env.DB.prepare("UPDATE bookings SET want=day || ' ' || time, day=NULL, time=NULL, hold=NULL WHERE status='started' AND day IS NOT NULL AND id IS NOT ? AND (hold < ? OR (phone IS ? AND email IS ?))").bind(me.id, Date.now(), me.phone, me.email);
  try {
    return (await env.DB.batch([letGo, statement]))[1].meta.changes > 0;
  } catch (error) {
    if (String(error).includes("UNIQUE")) throw new Refused(409, "taken");
    throw error;
  }
}

// Keeps a time for someone who has not paid yet.
export async function hold(env, row, day, time) {
  if (!offers(await free(env, row), day, time)) throw new Refused(409, "taken");
  // A payment page may already be open for longer than this hold, so never shorten one.
  const until = Date.now() + HOLD;
  const done = await claim(env, row, env.DB.prepare("UPDATE bookings SET day=?, time=?, want=NULL, hold=MAX(COALESCE(hold, 0), ?) WHERE id=? AND status='started'").bind(day, time, until, row.id));
  if (!done) throw new Refused(409, "changed");
}

// Once the money or the slip is here, the held time becomes an appointment. If the hold had already run out,
// the client still gets the time when nobody else took it. Otherwise they choose again without paying again.
// Safe to call twice: Stripe's message and the client's return often arrive together.
export async function secure(env, ctx, id, origin) {
  const read = () => env.DB.prepare("SELECT * FROM bookings WHERE id=?").bind(id).first();
  const row = await read();
  const [day, time] = row?.day ? [row.day, row.time] : (row?.want?.split(" ") ?? []);
  if (row?.status !== "paid" || !day) return row;
  try {
    if (!(row.day && row.hold >= Date.now()) && !offers(await free(env, row), day, time)) throw new Refused(409, "taken");
    await setTime(env, row, day, time);
    log("time booked", { id });
    ctx.waitUntil(Promise.all([sync(env, id, origin), tellBooked(env, row, day, time, origin)]));
  } catch (error) {
    if (!["taken", "changed"].includes(error.code)) throw error;
    if (error.code === "taken") {
      const { meta } = await env.DB.prepare("UPDATE bookings SET day=NULL, time=NULL, hold=NULL, want=NULL WHERE id=? AND status='paid' AND day IS ? AND want IS ?").bind(id, row.day, row.want).run();
      if (meta.changes) ctx.waitUntil(note(env, "ชำระแล้ว แต่เวลาที่เลือกไม่ว่างแล้ว", `มีลูกค้าชำระเงินหลังหมดเวลาที่กันไว้ และเวลานั้นมีคนจองไปแล้ว ลูกค้าเลือกเวลาใหม่ได้เองบนเว็บ หรือเลือกให้ได้ที่ ${origin}/admin/`));
    }
  }
  return read();
}
export const tellBooked = (env, row, day, time, origin) => note(env, `จองใหม่: ${day} ${time}`, `มีการจองใหม่ วันที่ ${day} เวลา ${time}\n${row.payment ? "ชำระเงินผ่าน Stripe แล้ว ดูได้ที่" : "ดูสลิปและยืนยันได้ที่"} ${origin}/admin/`);

// Brings the calendar in line with a booking. If Google is down the nightly run tries again.
export async function sync(env, id, origin) {
  if (!site.booking.googleCalendar || !connected(env)) return false;
  const row = await env.DB.prepare("SELECT * FROM bookings WHERE id=?").bind(id).first();
  if (!row?.day || row.status === "started") return true; // a hold is not an appointment yet
  try {
    await (row.status === "cancelled" ? dropEvent(env, row) : putEvent(env, row, site.booking.length, origin));
    await env.DB.prepare("UPDATE bookings SET synced=status WHERE id=?").bind(id).run();
    return true;
  } catch (error) {
    console.error(JSON.stringify({ message: "calendar not updated", id, error: String(error) }));
    return false;
  }
}

// Money that Stripe has confirmed makes the appointment firm. A slip still waits for the coach.
export async function setTime(env, row, day, time) {
  const status = row.status !== "paid" ? row.status : row.payment ? "confirmed" : "booked";
  const done = await claim(env, row, env.DB.prepare("UPDATE bookings SET day=?, time=?, status=?, hold=NULL, want=NULL, synced=NULL WHERE id=? AND status=? AND day IS ? AND time IS ?").bind(day, time, status, row.id, row.status, row.day, row.time));
  if (!done) throw new Refused(409, "changed"); // someone else changed this booking a moment ago
}

// The key sits after the #, which browsers never send to a server or pass on to another site.
export const linkTo = (row) => `/${row.lang === "en" ? "en/" : ""}bill#${row.id}.${row.bill_key}`;
// Notes to the coach hold no name or contact details; those stay behind the sign-in.
export async function note(env, subject, text) {
  if (!env.EMAIL || !env.NOTIFY_FROM || !env.NOTIFY_TO) return;
  try {
    await env.EMAIL.send({ from: env.NOTIFY_FROM, to: env.NOTIFY_TO, subject, text });
  } catch (error) {
    console.error(JSON.stringify({ message: "note not sent", error: error.code ?? String(error) }));
  }
}

// Money received and returned, one row each. A slip that the coach confirmed counts as the whole price.
export const MONEY = `SELECT p.booking, p.id, 'in' AS kind, p.created_at AS at, p.amount, COALESCE(p.method, '') AS method, 'succeeded' AS state FROM payments p
  UNION ALL SELECT r.booking, r.id, 'back', r.created_at, r.amount, COALESCE(p.method, ''), r.state FROM refunds r LEFT JOIN payments p ON p.id=r.payment WHERE r.state NOT IN ('failed', 'canceled')
  UNION ALL SELECT b.id, b.id, 'in', b.created_at, b.total, 'slip', 'succeeded' FROM bookings b WHERE b.slip IS NOT NULL AND b.status='confirmed' AND b.payment IS NULL AND b.total IS NOT NULL`;
export const MONTH = "strftime('%Y-%m', at, '+7 hours')";

// The person goes. Only the month's sums of their money stay, without a name or a booking.
export async function erase(env, rows) {
  const slips = rows.map((r) => r.slip).filter(Boolean);
  if (slips.length) await env.SLIPS.delete(slips);
  if (rows.length)
    await env.DB.batch(
      rows.flatMap((r) => [
        env.DB.prepare(`INSERT INTO kept_money (month, kind, method, amount, count) SELECT ${MONTH}, kind, method, SUM(amount), COUNT(*) FROM (${MONEY}) WHERE booking=? GROUP BY 1, 2, 3 ON CONFLICT DO UPDATE SET amount=amount+excluded.amount, count=count+excluded.count`).bind(r.id),
        ...["bookings WHERE id=?", "payments WHERE booking=?", "refunds WHERE booking=?"].map((what) => env.DB.prepare("DELETE FROM " + what).bind(r.id)),
      ]),
    );
}
