import { createRemoteJWKSet, jwtVerify } from "jose";
import site from "../site.json";
import { busy, connected, dropEvent, outsideBusy, putEvent } from "./calendar.js";
import { byStripe, catchUp, closePage, freshReceipt, giveBack, hear, moneyOf, paymentPage, readMessage, standing } from "./stripe.js";
import { depositFor, ledger, pendingRefund, reminder, share } from "./terms.js";
import { bangkokDay, openTimes } from "./times.js";
import { forget, forgetOld, record, results as visitResults } from "./visits.js";

const SLIP_LIMIT = 8 * 1024 * 1024;
const REMIND_AT = "0 2 * * *"; // 09:00 in Bangkok, one of the two times in wrangler.jsonc
const HOLD = 35 * 60e3; // how long a chosen time is kept for someone who has not paid; the site says 30 minutes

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

// A client can only touch the booking whose key their browser was given. The key in a private link shows
// the bills and takes the rest of the price, and nothing else.
async function own(request, env, id, lock = "key_hash") {
  const row = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(id).first();
  const given = await hash(request.headers.get("X-Booking-Key") ?? "");
  const same = row?.[lock] && crypto.subtle.timingSafeEqual(new TextEncoder().encode(given), new TextEncoder().encode(lock === "key_hash" ? row[lock] : await hash(row[lock])));
  if (!same) throw new Refused(404, "not-found");
  return row;
}

// Free means: a working time, not booked or held here, and clear in the coach's calendar.
// A client's own unpaid hold does not stand in their way, even if they start again in a new tab.
// If the calendar cannot be read we offer nothing, rather than a time that may be taken.
async function free(env, me = {}) {
  const now = Date.now();
  const { results } = await env.DB.prepare(
    "SELECT day, time FROM bookings WHERE day >= ? AND status <> 'cancelled' AND id IS NOT ? AND NOT (status = 'started' AND (hold < ? OR (phone IS ? AND email IS ?)))",
  )
    .bind(bangkokDay(now), me.id ?? null, now, me.phone ?? null, me.email ?? null)
    .all();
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

const offers = (days, day, time) => days.some((d) => d.day === day && d.times.includes(time));

// Takes a time for one booking, together with whatever else that change writes down. Times whose hold
// has run out are let go first, and so are other unpaid holds of the same person.
async function claim(env, me, statement) {
  const letGo = env.DB.prepare("UPDATE bookings SET want=day || ' ' || time, day=NULL, time=NULL, hold=NULL WHERE status='started' AND day IS NOT NULL AND id IS NOT ? AND (hold < ? OR (phone IS ? AND email IS ?))").bind(me.id, Date.now(), me.phone, me.email);
  try {
    return (await env.DB.batch([letGo, statement]))[1].meta.changes > 0;
  } catch (error) {
    if (String(error).includes("UNIQUE")) throw new Refused(409, "taken");
    throw error;
  }
}

// Keeps a time for someone who has not paid yet.
async function hold(env, row, day, time) {
  if (!offers(await free(env, row), day, time)) throw new Refused(409, "taken");
  // A payment page may already be open for longer than this hold, so never shorten one.
  const until = Date.now() + HOLD;
  const done = await claim(env, row, env.DB.prepare("UPDATE bookings SET day=?, time=?, want=NULL, hold=MAX(COALESCE(hold, 0), ?) WHERE id=? AND status='started'").bind(day, time, until, row.id));
  if (!done) throw new Refused(409, "changed");
}

// Once the money or the slip is here, the held time becomes an appointment. If the hold had already run out,
// the client still gets the time when nobody else took it. Otherwise they choose again without paying again.
// Safe to call twice: Stripe's message and the client's return often arrive together.
async function secure(env, ctx, id, origin) {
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
const tellBooked = (env, row, day, time, origin) => note(env, `จองใหม่: ${day} ${time}`, `มีการจองใหม่ วันที่ ${day} เวลา ${time}\n${row.payment ? "ชำระเงินผ่าน Stripe แล้ว ดูได้ที่" : "ดูสลิปและยืนยันได้ที่"} ${origin}/admin/`);

// Brings the calendar in line with a booking. If Google is down the nightly run tries again.
async function sync(env, id, origin) {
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
  const { origin, searchParams } = new URL(request.url);
  if (method === "GET" && path === "/api/times") {
    const mine = searchParams.get("booking"); // so that a client going back still sees the time held for them
    return json({ days: await free(env, mine ? await own(request, env, mine) : {}) });
  }

  const who = request.headers.get("CF-Connecting-IP") ?? "local";
  // Visits have a limit of their own, so that counting never stands in the way of a booking.
  if (path === "/api/visits") {
    if (!["POST", "DELETE"].includes(method)) throw new Refused(405, "method");
    if (!(await env.VISIT_LIMIT.limit({ key: who })).success) throw new Refused(429, "slow-down");
    const data = await body(request);
    if (!(await (method === "POST" ? record(env, data, new URL(origin).hostname.replace(/^www\./, "")) : forget(env, data.visitor)))) throw new Refused(400, "visit");
    return json({ ok: true });
  }
  if (!(await env.LIMIT.limit({ key: who })).success) throw new Refused(429, "slow-down");

  if (method === "POST" && path === "/api/bookings") {
    const data = await body(request);
    if (data.website) return json({ id: crypto.randomUUID(), key: "x", bill: "x" }); // a hidden field only bots fill in
    const d = details(data);
    const id = crypto.randomUUID();
    const key = crypto.randomUUID() + crypto.randomUUID();
    const bill = crypto.randomUUID() + crypto.randomUUID();
    const now = new Date().toISOString();
    if (!offers(await free(env, d), data.day, data.time)) throw new Refused(409, "taken");
    await claim(
      env,
      { ...d, id },
      env.DB.prepare("INSERT INTO bookings (id, key_hash, bill_key, total, first, last, phone, email, message, lang, day, time, hold, consent_at, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(
        id, await hash(key), bill, site.price * 100, d.first, d.last, d.phone, d.email, d.message, data.lang === "en" ? "en" : "th", data.day, data.time, Date.now() + HOLD, now, now,
      ),
    );
    log("registered", { id });
    return json({ id, key, bill }, 201);
  }

  // The client's private page. It shows no name or contact details, in case the link is passed on.
  const [, billOf, payRest] = path.match(/^\/api\/bills\/([\w-]{36})(\/pay)?$/) ?? [];
  if (billOf && method === (payRest ? "POST" : "GET")) {
    const row = await own(request, env, billOf, "bill_key");
    if (!row.payment) throw new Refused(404, "not-found");
    let money = await moneyOf(env, row);
    let state;
    if (money.owed) {
      ({ state } = await catchUp(env, row)); // the client may be here before Stripe's message
      money = await moneyOf(env, row);
    }
    if (payRest) {
      if (!money.owed) throw new Refused(409, "nothing-owed");
      const { url, state } = await paymentPage(env, row, origin, money.owed, true);
      return json({ state, url });
    }
    return json({
      status: row.status,
      day: row.day,
      time: row.time,
      total: row.total,
      owed: money.owed,
      due: money.due,
      waiting: state === "waiting",
      payments: await Promise.all(money.payments.map(async (p) => ({ amount: p.amount, receipt: await freshReceipt(env, p) }))),
      refunds: money.refunds.map(({ amount, state }) => ({ amount, state })),
    });
  }

  const [, id, part] = path.match(/^\/api\/bookings\/([\w-]{36})(?:\/(slip|pay|time))?$/) ?? [];
  if (!id) throw new Refused(404, "not-found");
  const row = await own(request, env, id);

  if (method === "PUT" && !part) {
    if (!["started", "paid"].includes(row.status)) throw new Refused(409, "already-booked");
    const data = await body(request);
    const d = details(data);
    if (row.status === "started") await hold(env, { ...row, ...d }, data.day, data.time);
    await env.DB.prepare("UPDATE bookings SET first=?, last=?, phone=?, email=?, message=? WHERE id=?").bind(d.first, d.last, d.phone, d.email, d.message, id).run();
    return json({ ok: true });
  }

  if (part === "pay" && byStripe) {
    let answer;
    if (method === "GET") answer = await standing(env, row);
    else if (method === "POST") {
      if (row.status === "cancelled") throw new Refused(409, "already-booked");
      const { plan } = await body(request);
      // Never take money without a time. If the hold has run out, take the same time again or say it is gone,
      // but first ask Stripe, in case the money is already there.
      const late = row.status === "started" && !(row.day && row.hold >= Date.now());
      if (late) answer = await standing(env, row);
      if (!["paid", "waiting"].includes(answer?.state)) {
        if (late) await hold(env, row, ...(row.day ? [row.day, row.time] : (row.want?.split(" ") ?? [])));
        const deposit = plan === "deposit" && depositFor(await env.DB.prepare("SELECT * FROM bookings WHERE id=?").bind(id).first(), site.deposit, Date.now());
        if (plan === "deposit" && !deposit) throw new Refused(409, "no-deposit"); // too close to the session
        answer = await paymentPage(env, row, origin, deposit || row.total);
      }
      // Keep the time a little longer than Stripe keeps the page open.
      if (answer.closes) await env.DB.prepare("UPDATE bookings SET hold=MAX(COALESCE(hold, 0), ?) WHERE id=? AND status='started'").bind(answer.closes + 2 * 60e3, id).run();
    } else throw new Refused(405, "method");
    if (answer.state !== "paid") return json({ state: answer.state, url: method === "POST" ? answer.url : undefined });
    const now = await secure(env, ctx, id, origin);
    const { payments, owed, due } = await moneyOf(env, now);
    return json({ state: "paid", receipt: payments[0]?.receipt, paid: payments[0]?.amount, owed, due, day: now.day, time: now.time });
  }

  if (method === "PUT" && part === "slip" && !byStripe) {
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
    const now = await secure(env, ctx, id, origin);
    return json({ ok: true, day: now.day, time: now.time });
  }

  // Only for someone whose payment arrived after their time was gone.
  if (method === "POST" && part === "time") {
    if (row.status !== "paid") throw new Refused(409, row.status !== "started" ? "already-booked" : byStripe ? "not-paid" : "no-slip");
    const { day, time } = await body(request);
    if (!offers(await free(env, row), day, time)) throw new Refused(409, "taken");
    await setTime(env, row, day, time);
    log("time booked", { id });
    ctx.waitUntil(Promise.all([sync(env, id, origin), tellBooked(env, row, day, time, origin)]));
    return json({ ok: true, day, time });
  }
  throw new Refused(405, "method");
}

// Money that Stripe has confirmed makes the appointment firm. A slip still waits for the coach.
async function setTime(env, row, day, time) {
  const status = row.status !== "paid" ? row.status : row.payment ? "confirmed" : "booked";
  const done = await claim(env, row, env.DB.prepare("UPDATE bookings SET day=?, time=?, status=?, hold=NULL, want=NULL, synced=NULL WHERE id=? AND status=? AND day IS ? AND time IS ?").bind(day, time, status, row.id, row.status, row.day, row.time));
  if (!done) throw new Refused(409, "changed"); // someone else changed this booking a moment ago
}

// The key sits after the #, which browsers never send to a server or pass on to another site.
const linkTo = (row) => `/${row.lang === "en" ? "en/" : ""}bill#${row.id}.${row.bill_key}`;
const bahtOf = (satang) => (satang / 100).toLocaleString("en-US");
const dateOf = (ms, lang) => new Date(ms).toLocaleString(lang === "en" ? "en-GB" : "th-TH", { timeZone: "Asia/Bangkok", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

// PromptPay cannot be charged by itself later, so whoever paid a deposit is reminded by email to pay the rest.
async function remind(env) {
  if (!env.EMAIL || !env.NOTIFY_FROM || !site.url || !site.deposit) return;
  const now = Date.now();
  const { results } = await env.DB.prepare("SELECT * FROM bookings WHERE status='confirmed' AND payment IS NOT NULL AND day >= ?").bind(bangkokDay(now)).all();
  for (const row of results) {
    const money = await moneyOf(env, row);
    const stage = reminder(money, row, now);
    if (!stage) continue;
    const link = site.url.replace(/\/$/, "") + linkTo(row);
    const [subject, text] =
      row.lang === "en"
        ? ["Your Gentle Aura session: balance to pay", `Hello ${row.first},\n\nThe balance for your session is ${bahtOf(money.owed)} THB, to be paid by ${dateOf(money.due, "en")} (Bangkok time).\n\nPay or open your bill here:\n${link}\n\nThis link is yours alone. Please do not pass it on.\nIf you have already paid, you can ignore this email.\n\nGentle Aura`]
        : ["เซสชัน Gentle Aura ของคุณ: ชำระส่วนที่เหลือ", `สวัสดีคุณ${row.first}\n\nส่วนที่เหลือของเซสชันคือ ${bahtOf(money.owed)} บาท กรุณาชำระภายใน${dateOf(money.due, "th")}\n\nชำระเงินหรือเปิดบิลได้ที่\n${link}\n\nลิงก์นี้เป็นของคุณคนเดียว อย่าส่งต่อ\nถ้าชำระแล้ว ไม่ต้องทำอะไรเพิ่ม\n\nGentle Aura`];
    try {
      await env.EMAIL.send({ from: env.NOTIFY_FROM, to: row.email, subject, text });
      await env.DB.prepare("UPDATE bookings SET reminded=? WHERE id=?").bind(stage, row.id).run();
      log("reminded", { id: row.id, stage });
    } catch (error) {
      console.error(JSON.stringify({ message: "reminder not sent", id: row.id, error: error.code ?? String(error) }));
    }
  }
}

// Notes to the coach hold no name or contact details; those stay behind the sign-in.
async function note(env, subject, text) {
  if (!env.EMAIL || !env.NOTIFY_FROM || !env.NOTIFY_TO) return;
  try {
    await env.EMAIL.send({ from: env.NOTIFY_FROM, to: env.NOTIFY_TO, subject, text });
  } catch (error) {
    console.error(JSON.stringify({ message: "note not sent", error: error.code ?? String(error) }));
  }
}

// Stripe calls this when a payment arrives or a refund moves. If we fail, Stripe tries again for three days.
async function fromStripe(request, env, ctx, origin) {
  if (request.method !== "POST" || !byStripe) throw new Refused(405, "method");
  if (!env.STRIPE_KEY || !env.STRIPE_WEBHOOK_SECRET) throw new Error("Stripe is not connected");
  let event;
  try {
    event = await readMessage(env, request);
  } catch {
    throw new Refused(400, "signature");
  }
  const { paid, failed } = await hear(env, event);
  if (paid) await secure(env, ctx, paid, origin);
  if (failed) ctx.waitUntil(note(env, "คืนเงินไม่สำเร็จ", `มีการคืนเงินที่ไม่สำเร็จ เงินกลับเข้าบัญชี Stripe แล้ว ดูได้ที่ ${origin}/admin/`));
  return json({ received: true });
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
  const { origin, searchParams } = new URL(request.url);
  if (method === "GET" && path === "/admin/api/bookings") {
    const { results } = await env.DB.prepare(
      "SELECT id, status, first, last, phone, email, message, lang, slip IS NOT NULL AS slip, total, bill_key, day, time, hold, want, created_at, day IS NULL OR status='started' OR synced IS status AS in_calendar FROM bookings ORDER BY created_at DESC LIMIT 500",
    ).all();
    const [payments, refunds] = (await env.DB.batch(["payments", "refunds"].map((what) => env.DB.prepare(`SELECT * FROM ${what} ORDER BY created_at`)))).map((r) => Map.groupBy(r.results, (x) => x.booking));
    const bookings = results.map(({ hold: until, want, bill_key, ...b }) => {
      const back = refunds.get(b.id) ?? [];
      const { paid, left, owed, due, payments: each } = ledger(b, payments.get(b.id) ?? [], back, site.deposit);
      // An unpaid booking has no appointment, only the time the client wants and perhaps still holds.
      if (b.status === "started") Object.assign(b, { wants: b.day ? { day: b.day, time: b.time } : want && { day: want.split(" ")[0], time: want.split(" ")[1] }, held: !!b.day && until >= Date.now(), day: null, time: null });
      // The coach can send the private link again, for the bills or to pay the rest.
      const link = paid ? `${origin}${linkTo({ ...b, bill_key })}` : null;
      return { ...b, paid, left, owed, due, link, payments: each.map(({ id, amount, method }) => ({ id, amount, method })), refunds: back.map(({ amount, state, reason, answer_by }) => ({ amount, state, reason, answer_by })) };
    });
    return json({ bookings, calendar: site.booking.googleCalendar && connected(env), payment: site.payment });
  }
  if (method === "GET" && path === "/admin/api/visits") {
    const days = +searchParams.get("days");
    if (![7, 30, 90].includes(days)) throw new Refused(400, "days");
    return json({ ...(await visitResults(env, days)), keepDays: site.keep.visitDays, url: site.url ?? origin });
  }
  const [, id, part] = path.match(/^\/admin\/api\/bookings\/([\w-]{36})(?:\/(slip|time|refund|receipt))?$/) ?? [];
  const row = id && (await env.DB.prepare("SELECT * FROM bookings WHERE id=?").bind(id).first());
  if (!row) throw new Refused(404, "not-found");
  if (method === "GET" && part === "slip") {
    const slip = row.slip && (await env.SLIPS.get(row.slip));
    if (!slip) throw new Refused(404, "not-found");
    return new Response(slip.body, { headers: { "Content-Type": slip.httpMetadata.contentType, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  }
  if (method === "GET" && part === "receipt") {
    const payment = (await moneyOf(env, row)).payments.find((p) => p.id === searchParams.get("payment"));
    const to = payment && (await freshReceipt(env, payment));
    if (!to) throw new Refused(404, "not-found");
    return new Response(null, { status: 302, headers: { Location: to, "Cache-Control": "no-store" } });
  }
  if (method === "POST" && !part) {
    const { status } = await body(request);
    const allowed = { confirmed: ["booked"], cancelled: ["started", "paid", "booked", "confirmed"] };
    if (!allowed[status]?.includes(row.status)) throw new Refused(409, "status");
    if (status === "cancelled" && !(await closePage(env, row))) throw new Refused(409, "just-paid");
    await env.DB.prepare("UPDATE bookings SET status=? WHERE id=?").bind(status, id).run();
    log("status changed", { id, status });
    return json({ ok: true, calendar: await sync(env, id, origin) });
  }
  if (method === "POST" && part === "time") {
    if (!["paid", "booked", "confirmed"].includes(row.status)) throw new Refused(409, "status");
    const { day, time } = await body(request);
    if (!offers(await free(env, row), day, time)) throw new Refused(409, "taken");
    await setTime(env, row, day, time);
    log("time changed", { id });
    return json({ ok: true, calendar: await sync(env, id, origin) });
  }
  if (method === "POST" && part === "refund") {
    const { amount, attempt, cancel } = await body(request);
    if (cancel === true && !(await closePage(env, row))) throw new Refused(409, "just-paid");
    const { left, payments } = await moneyOf(env, row);
    if (!Number.isInteger(amount) || amount < 100 || amount > left) throw new Refused(400, "amount");
    if (typeof attempt !== "string" || !/^[\w-]{36}$/.test(attempt)) throw new Refused(400, "attempt");
    let states;
    try {
      states = await giveBack(env, row, share(payments, amount), attempt);
    } catch (error) {
      console.error(JSON.stringify({ message: "refund refused", id, error: error.code ?? String(error) }));
      throw new Refused(502, error.part ? "part" : error.code === "balance_insufficient" ? "balance" : "stripe");
    }
    log("refund asked", { id });
    let calendar = true;
    if (cancel === true && row.status !== "cancelled") {
      await env.DB.prepare("UPDATE bookings SET status='cancelled' WHERE id=?").bind(id).run();
      calendar = await sync(env, id, origin);
    }
    return json({ ok: true, states, calendar });
  }
  if (method === "DELETE" && !part) {
    if (pendingRefund((await moneyOf(env, row)).refunds)) throw new Refused(409, "refunding");
    if (!(await closePage(env, row))) throw new Refused(409, "just-paid");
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
  if (rows.length) await env.DB.batch(rows.flatMap((r) => ["bookings WHERE id=?", "payments WHERE booking=?", "refunds WHERE booking=?"].map((what) => env.DB.prepare("DELETE FROM " + what).bind(r.id))));
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    try {
      if (url.pathname === "/api/stripe") return await fromStripe(request, env, ctx, url.origin); // checked by its signature instead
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
  async scheduled(event, env) {
    if (event.cron === REMIND_AT) return remind(env);
    const now = Date.now();
    const late = await env.DB.prepare("SELECT id FROM bookings WHERE day >= ? AND status <> 'started' AND synced IS NOT status LIMIT 50").bind(bangkokDay(now)).all();
    for (const { id } of late.results) await sync(env, id, site.url ?? "");
    const { results } = await env.DB.prepare(
      "SELECT * FROM bookings WHERE CASE WHEN slip IS NULL AND payment IS NULL THEN created_at < ? ELSE created_at < ? AND (day IS NULL OR day < ?) END LIMIT 500",
    )
      .bind(new Date(now - site.keep.unfinishedDays * 864e5).toISOString(), new Date(now - site.keep.finishedDays * 864e5).toISOString(), bangkokDay(now, -site.keep.finishedDays))
      .all();
    for (const row of results) if (row.day && row.status !== "cancelled" && connected(env)) await dropEvent(env, row);
    await erase(env, results);
    await forgetOld(env, bangkokDay(now, -site.keep.visitDays));
    log("old records erased", { count: results.length });
  },
};
