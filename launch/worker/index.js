import site from "../site.json";
import { backOffice, tidy } from "./admin/index.js";
import { forgetAsks, keepAsk, wishes } from "./asks.js";
import { body, claim, details, erase, free, hash, hold, HOLD, json, linkTo, log, note, offers, Refused, secure, setTime, sync, tellBooked } from "./bookings.js";
import { connected, dropEvent } from "./calendar.js";
import { byStripe, catchUp, freshReceipt, hear, moneyOf, paymentPage, readMessage, standing } from "./stripe.js";
import { depositFor, reminder } from "./terms.js";
import { bangkokDay } from "./times.js";
import { forget, forgetOld, record } from "./visits.js";

const SLIP_LIMIT = 8 * 1024 * 1024;
const REMIND_AT = "0 2 * * *"; // 09:00 in Bangkok, one of the two times in wrangler.jsonc

// A client can only touch the booking whose key their browser was given. The key in a private link shows
// the bills and takes the rest of the price, and nothing else.
async function own(request, env, id, lock = "key_hash") {
  const row = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(id).first();
  const given = await hash(request.headers.get("X-Booking-Key") ?? "");
  const same = row?.[lock] && crypto.subtle.timingSafeEqual(new TextEncoder().encode(given), new TextEncoder().encode(lock === "key_hash" ? row[lock] : await hash(row[lock])));
  if (!same) throw new Refused(404, "not-found");
  return row;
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

  // None of the free times suit them. Nothing is booked or paid; the coach writes back.
  if (method === "POST" && path === "/api/asks") {
    const data = await body(request);
    if (data.website) return json({ ok: true });
    const wish = wishes(data, Date.now());
    const paid = data.booking ? await own(request, env, String(data.booking)) : null;
    await keepAsk(env, wish, data.lang, paid?.id ?? null);
    log("asked for another time");
    ctx.waitUntil(note(env, "มีลูกค้าขอวันหรือเวลาอื่น", `มีลูกค้าที่เวลาว่างบนเว็บยังไม่ลงตัว ดูวันที่สะดวกและช่องทางติดต่อได้ที่ ${origin}/admin/`));
    return json({ ok: true }, 201);
  }

  // The client's private page. It shows no name or contact details, in case the link is passed on.
  const [, billOf, payRest] = path.match(/^\/api\/bills\/([\w-]{36})(\/pay)?$/) ?? [];
  if (billOf && method === (payRest ? "POST" : "GET")) {
    const row = await own(request, env, billOf, "bill_key");
    if (!row.payment && !row.by_hand) throw new Refused(404, "not-found");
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

const bahtOf = (satang) => (satang / 100).toLocaleString("en-US");
const dateOf = (ms, lang) => new Date(ms).toLocaleString(lang === "en" ? "en-GB" : "th-TH", { timeZone: "Asia/Bangkok", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

// PromptPay cannot be charged by itself later, so whoever paid a deposit is reminded by email to pay the rest.
async function remind(env) {
  if (!env.EMAIL || !env.NOTIFY_FROM || !site.url || !site.deposit) return;
  const now = Date.now();
  const { results } = await env.DB.prepare("SELECT * FROM bookings WHERE status='confirmed' AND (payment IS NOT NULL OR by_hand=1) AND email<>'' AND day >= ?").bind(bangkokDay(now)).all();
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

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    try {
      if (url.pathname === "/api/stripe") return await fromStripe(request, env, ctx, url.origin); // checked by its signature instead
      // Changes must come from this site's own pages.
      if (request.method !== "GET" && request.method !== "HEAD" && request.headers.get("Origin") !== url.origin) throw new Refused(403, "origin");
      if (/^\/admin(\/|$)/.test(url.pathname)) return await backOffice(request, env, ctx, url);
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
      "SELECT * FROM bookings WHERE CASE WHEN slip IS NULL AND payment IS NULL AND by_hand=0 THEN created_at < ? ELSE created_at < ? AND (day IS NULL OR day < ?) END LIMIT 500",
    )
      .bind(new Date(now - site.keep.unfinishedDays * 864e5).toISOString(), new Date(now - site.keep.finishedDays * 864e5).toISOString(), bangkokDay(now, -site.keep.finishedDays))
      .all();
    for (const row of results) if (row.day && row.status !== "cancelled" && connected(env)) await dropEvent(env, row);
    await erase(env, results);
    await forgetOld(env, bangkokDay(now, -site.keep.visitDays));
    await forgetAsks(env, bangkokDay(now, -site.keep.askDays));
    // What a client wrote is for preparing the session, so it goes long before the rest.
    await env.DB.prepare("UPDATE bookings SET message='' WHERE message<>'' AND (day < ? OR (day IS NULL AND status='cancelled'))").bind(bangkokDay(now, -site.keep.messageDays)).run();
    await tidy(env, now);
    log("old records erased", { count: results.length });
  },
};
