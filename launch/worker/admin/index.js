// The coach's back office: everything under /admin.
import site from "../../site.json";
import { body, claim, details, erase, free, hash, json, linkTo, log, note, offers, Refused, secure, setTime, sync } from "../bookings.js";
import { connected, dropEvent } from "../calendar.js";
import { byStripe, closePage, freshReceipt, giveBack, moneyOf } from "../stripe.js";
import { ledger, pendingRefund, share } from "../terms.js";
import { bangkokDay } from "../times.js";
import { results as visitResults } from "../visits.js";
import { calendar } from "./calendar.js";
import { enter, forgetMe, IDLE, leave, leaveAll, outside, owners } from "./door.js";
import { latest, write } from "./record.js";

const onlyOwner = (me) => {
  if (me.role !== "owner") throw new Refused(403, "owner-only");
};
const isAttempt = (a) => typeof a === "string" && /^[\w-]{36}$/.test(a);
const bahtOf = (satang) => (satang / 100).toLocaleString("en-US");

export async function backOffice(request, env, ctx, { pathname: path, origin, searchParams }) {
  if (path.startsWith("/admin/api/")) {
    const what = path.slice("/admin/api/".length);
    // Watching the clock and signing out must not count as use.
    const quiet = ["me", "out"].includes(what);
    return api(request, env, ctx, await enter(request, env, ctx, { quiet }), what, origin, searchParams);
  }
  if (request.method !== "GET" && request.method !== "HEAD") throw new Refused(405, "method");
  const page = !/\.(js|css)$/.test(path);
  try {
    const { cookies = [] } = await enter(request, env, ctx, { page });
    const file = await env.ASSETS.fetch(request);
    const reply = new Response(file.body, file);
    if (page) reply.headers.set("Cache-Control", "no-store");
    for (const c of cookies) reply.headers.append("Set-Cookie", c);
    return reply;
  } catch (error) {
    if (!page || error.code !== "ended") throw error;
    return new Response(null, { status: 302, headers: [["Location", outside(origin)], ["Cache-Control", "no-store"], ["Set-Cookie", forgetMe]] });
  }
}

async function api(request, env, ctx, me, path, origin, searchParams) {
  const { method } = request;
  const signedOut = () => new Response(JSON.stringify({ to: outside(origin) }), { headers: [["Content-Type", "application/json"], ["Cache-Control", "no-store"], ["Set-Cookie", forgetMe]] });

  // ---- Signing out, and who is in ----
  if (method === "GET" && path === "me") return json({ email: me.email, role: me.role, left: Math.min(me.session.seen + IDLE, me.session.ends) - Date.now(), longest: me.session.ends - Date.now() });
  if (method === "POST" && path === "still") return json({ ok: true }); // someone is still working on the page
  if (method === "POST" && path === "out") {
    await leave(env, me);
    await write(env, me.email, "out");
    return signedOut();
  }
  if (method === "POST" && path === "out-everywhere") {
    await leaveAll(env, me.email);
    await write(env, me.email, "out-everywhere");
    return signedOut();
  }
  if (method === "GET" && path === "security") {
    const now = Date.now();
    const [sessions, people] = await env.DB.batch([
      env.DB.prepare("SELECT id, name, place, seen FROM sessions WHERE email=? AND ended IS NULL AND ends>? AND seen>? ORDER BY seen DESC").bind(me.email, now, now - IDLE),
      env.DB.prepare("SELECT email, role FROM people WHERE role<>'none' ORDER BY added_at"),
    ]);
    const always = owners(env);
    const list = [...always.map((email) => ({ email, role: "owner", always: true })), ...people.results.filter((p) => !always.includes(p.email))];
    return json({ sessions: sessions.results.map((s) => ({ ...s, here: s.id === me.session.id })), people: list, activity: await latest(env) });
  }
  const [, sessionId] = path.match(/^sessions\/([\w-]{36})$/) ?? [];
  if (method === "DELETE" && sessionId) {
    const row = await env.DB.prepare("UPDATE sessions SET ended=? WHERE id=? AND email=? AND ended IS NULL RETURNING name").bind(Date.now(), sessionId, me.email).first();
    if (!row) throw new Refused(404, "not-found");
    await write(env, me.email, "out-device", null, row.name);
    return json({ ok: true });
  }
  if (path === "people" && ["POST", "DELETE"].includes(method)) {
    onlyOwner(me);
    const data = await body(request);
    const email = typeof data.email === "string" ? data.email.trim().toLowerCase() : "";
    if (email.length > 200 || !/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(email)) throw new Refused(400, "email");
    if (owners(env).includes(email)) throw new Refused(409, "always");
    if (method === "POST") {
      await env.DB.prepare("INSERT INTO people (email, role, added_at) VALUES (?,'manager',?) ON CONFLICT (email) DO UPDATE SET role='manager'").bind(email, new Date().toISOString()).run();
      ctx.waitUntil(note(env, "เพิ่มคนเข้าหลังบ้าน", `${me.email} ให้ ${email} เข้าหลังบ้าน Gentle Aura ได้ ในฐานะผู้จัดการ ดูได้ที่ ${origin}/admin/#security`));
    } else {
      await env.DB.batch([env.DB.prepare("UPDATE sessions SET ended=? WHERE email=? AND ended IS NULL").bind(Date.now(), email), env.DB.prepare("DELETE FROM people WHERE email=?").bind(email)]);
    }
    await write(env, me.email, method === "POST" ? "person-add" : "person-remove", null, email);
    return json({ ok: true });
  }

  // ---- Calendar and visitors ----
  if (path === "calendar" || path.startsWith("calendar/")) return calendar(request, env, me, path.slice("calendar/".length));
  if (method === "GET" && path === "times") return json({ days: await free(env, {}, true) });
  if (method === "GET" && path === "visits") {
    const days = +searchParams.get("days");
    if (![7, 30, 90].includes(days)) throw new Refused(400, "days");
    return json({ ...(await visitResults(env, days)), keepDays: site.keep.visitDays, url: site.url ?? origin });
  }

  // ---- Clients whom no free time suits ----
  const [, askId, askPart] = path.match(/^asks\/([\w-]{36})(?:\/(note|done))?$/) ?? [];
  if (askId) return aboutAsk(request, env, me, askId, askPart);

  // ---- Bookings ----
  if (method === "GET" && path === "bookings") return json(await list(env, me, origin));
  if (method === "POST" && path === "bookings") return add(request, env, me, origin);
  const [, id, part] = path.match(/^bookings\/([\w-]{36})(?:\/(slip|time|refund|receipt|paid|message|copy))?$/) ?? [];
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
  // What the client wrote is for the coach alone, and each look is written down first.
  if (method === "GET" && part === "message") {
    onlyOwner(me);
    await write(env, me.email, "message", id);
    return json({ message: row.message });
  }
  if (method === "GET" && part === "copy") return copyOf(env, ctx, me, row, origin);
  if (method === "POST" && !part) {
    const { status } = await body(request);
    const allowed = { confirmed: ["booked"], cancelled: ["started", "paid", "booked", "confirmed"] };
    if (!Object.hasOwn(allowed, status) || !allowed[status].includes(row.status)) throw new Refused(409, "status");
    if (status === "cancelled" && !(await closePage(env, row))) throw new Refused(409, "just-paid");
    await env.DB.prepare("UPDATE bookings SET status=? WHERE id=?").bind(status, id).run();
    await write(env, me.email, status === "confirmed" ? "confirm" : "cancel", id);
    return json({ ok: true, calendar: await sync(env, id, origin) });
  }
  if (method === "POST" && part === "time") {
    if (!["paid", "booked", "confirmed"].includes(row.status)) throw new Refused(409, "status");
    const { day, time } = await body(request);
    if (!offers(await free(env, row, true), day, time)) throw new Refused(409, "taken");
    await setTime(env, row, day, time);
    await env.DB.prepare("UPDATE asks SET done_at=? WHERE booking=? AND done_at IS NULL").bind(new Date().toISOString(), id).run();
    await write(env, me.email, "move", id, `${row.day ? `${row.day} ${row.time} ` : ""}${day} ${time}`);
    return json({ ok: true, calendar: await sync(env, id, origin) });
  }
  if (method === "POST" && part === "paid") return paidByTransfer(request, env, ctx, me, row, origin);
  if (method === "POST" && part === "refund") {
    const { amount, attempt, cancel } = await body(request);
    if (cancel === true && !(await closePage(env, row))) throw new Refused(409, "just-paid");
    const { left, payments } = await moneyOf(env, row);
    if (!Number.isInteger(amount) || amount < 100 || amount > left) throw new Refused(400, "amount");
    if (!isAttempt(attempt)) throw new Refused(400, "attempt");
    let states;
    try {
      states = await giveBack(env, row, share(payments, amount), attempt);
    } catch (error) {
      console.error(JSON.stringify({ message: "refund refused", id, error: error.code ?? String(error) }));
      if (error.part) await write(env, me.email, "refund-part", id, String(amount));
      throw new Refused(502, error.part ? "part" : error.code === "balance_insufficient" ? "balance" : "stripe");
    }
    await write(env, me.email, "refund", id, String(amount));
    ctx.waitUntil(note(env, `คืนเงิน ${bahtOf(amount)} บาท`, `${me.email} คืนเงิน ${bahtOf(amount)} บาทให้ลูกค้าคนหนึ่ง ดูได้ที่ ${origin}/admin/#bookings`));
    let done = true;
    if (cancel === true && row.status !== "cancelled") {
      await env.DB.prepare("UPDATE bookings SET status='cancelled' WHERE id=?").bind(id).run();
      await write(env, me.email, "cancel", id);
      done = await sync(env, id, origin);
    }
    return json({ ok: true, states, calendar: done });
  }
  if (method === "DELETE" && !part) {
    if (pendingRefund((await moneyOf(env, row)).refunds)) throw new Refused(409, "refunding");
    if (!(await closePage(env, row))) throw new Refused(409, "just-paid");
    // The calendar event goes first, so a client's name is never left behind there.
    if (row.day && row.status !== "cancelled" && connected(env)) await dropEvent(env, row);
    await erase(env, [row]);
    await write(env, me.email, "erase", id);
    log("erased", { id });
    return json({ ok: true });
  }
  throw new Refused(405, "method");
}

async function list(env, me, origin) {
  const { results } = await env.DB.prepare(
    "SELECT id, status, first, last, phone, email, message<>'' AS said, lang, slip IS NOT NULL AS slip, total, bill_key, by_hand, day, time, hold, want, created_at, day IS NULL OR status='started' OR synced IS status AS in_calendar FROM bookings ORDER BY created_at DESC LIMIT 500",
  ).all();
  const [payments, refunds] = (await env.DB.batch(["payments", "refunds"].map((what) => env.DB.prepare(`SELECT * FROM ${what} ORDER BY created_at`)))).map((r) => Map.groupBy(r.results, (x) => x.booking));
  const bookings = results.map(({ hold: until, want, bill_key, said, ...b }) => {
    const back = refunds.get(b.id) ?? [];
    const { paid, left, owed, due, payments: each } = ledger(b, payments.get(b.id) ?? [], back, site.deposit);
    // An unpaid booking has no appointment, only the time the client wants and perhaps still holds.
    if (b.status === "started") Object.assign(b, { wants: b.day ? { day: b.day, time: b.time } : want && { day: want.split(" ")[0], time: want.split(" ")[1] }, held: !!b.day && until >= Date.now(), day: null, time: null });
    // The coach can send the private link again, for the bills or to pay the rest.
    const link = paid || b.by_hand ? `${origin}${linkTo({ ...b, bill_key })}` : null;
    return { ...b, ...(me.role === "owner" && { said }), paid, left, owed, due, link, payments: each.map(({ id, amount, method }) => ({ id, amount, method })), refunds: back.map(({ amount, state, reason, answer_by }) => ({ amount, state, reason, answer_by })) };
  });
  const asks = (await env.DB.prepare("SELECT id, booking, days, times, earliest, note<>'' AS said, name, contact_kind, contact, lang, created_at, done_at FROM asks ORDER BY created_at DESC LIMIT 200").all()).results;
  return { bookings, asks: asks.map(({ days, times, said, ...a }) => ({ ...a, days: JSON.parse(days), times: JSON.parse(times), ...(me.role === "owner" && { said }) })), role: me.role, calendar: site.booking.googleCalendar && connected(env), payment: site.payment, price: site.price * 100, keep: site.keep.messageDays };
}

async function aboutAsk(request, env, me, id, part) {
  const { method } = request;
  const row = await env.DB.prepare("SELECT booking, note FROM asks WHERE id=?").bind(id).first();
  if (!row) throw new Refused(404, "not-found");
  // The note is the client's own words, so it follows the rule of the booking message.
  if (method === "GET" && part === "note") {
    onlyOwner(me);
    await write(env, me.email, "ask-note", row.booking);
    return json({ message: row.note });
  }
  if (method === "POST" && part === "done") {
    const { done } = await body(request);
    if (typeof done !== "boolean") throw new Refused(400, "done");
    await env.DB.prepare("UPDATE asks SET done_at=? WHERE id=?").bind(done ? new Date().toISOString() : null, id).run();
    await write(env, me.email, done ? "ask-done" : "ask-open", row.booking);
    return json({ ok: true });
  }
  if (method === "DELETE" && !part) {
    await env.DB.prepare("DELETE FROM asks WHERE id=?").bind(id).run();
    await write(env, me.email, "ask-erase");
    return json({ ok: true });
  }
  throw new Refused(405, "method");
}

const transfer = (env, row, amount, attempt) =>
  env.DB.batch([
    env.DB.prepare("INSERT INTO payments (id, booking, amount, method, created_at) VALUES (?,?,?,'transfer',?) ON CONFLICT (id) DO NOTHING").bind("hand:" + attempt, row.id, amount, new Date().toISOString()),
    env.DB.prepare("UPDATE bookings SET payment=COALESCE(payment, ?), status=CASE status WHEN 'started' THEN 'paid' ELSE status END WHERE id=?").bind("hand:" + attempt, row.id),
  ]);

// Someone who booked with the coach directly, such as on LINE. The appointment is firm at once.
async function add(request, env, me, origin) {
  const data = await body(request);
  const d = details({ ...data, message: "", email: data.email || "none@none.none" });
  if (!data.email) d.email = "";
  const { paid = 0, attempt, ask = null } = data;
  if (!isAttempt(attempt)) throw new Refused(400, "attempt");
  if (!Number.isInteger(paid) || paid < 0 || paid > site.price * 100 || (paid && paid < 100)) throw new Refused(400, "amount");
  if (byStripe && !d.email && paid < site.price * 100) throw new Refused(400, "email"); // Stripe sends the bill there
  // Pressing twice makes one booking.
  if (await env.DB.prepare("SELECT 1 FROM bookings WHERE id=?").bind(attempt).first()) return json({ ok: true, id: attempt, calendar: true });
  if (!offers(await free(env, d, true), data.day, data.time)) throw new Refused(409, "taken");
  const now = new Date().toISOString();
  const row = { id: attempt };
  await claim(
    env,
    { ...d, id: attempt },
    env.DB.prepare("INSERT INTO bookings (id, key_hash, bill_key, total, first, last, phone, email, lang, day, time, status, by_hand, consent_at, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,'confirmed',1,?,?)").bind(
      attempt, await hash(crypto.randomUUID()), crypto.randomUUID() + crypto.randomUUID(), site.price * 100, d.first, d.last, d.phone, d.email, data.lang === "en" ? "en" : "th", data.day, data.time, now, now,
    ),
  );
  if (paid) await transfer(env, row, paid, attempt);
  // The request that led to this booking is answered, and from now on belongs to it.
  if (isAttempt(ask)) await env.DB.prepare("UPDATE asks SET done_at=?, booking=COALESCE(booking, ?) WHERE id=?").bind(now, attempt, ask).run();
  await write(env, me.email, "add", attempt, `${data.day} ${data.time}`);
  if (paid) await write(env, me.email, "paid", attempt, String(paid));
  return json({ ok: true, id: attempt, calendar: await sync(env, attempt, origin) }, 201);
}

// Money that arrived in the coach's bank account instead of through Stripe.
async function paidByTransfer(request, env, ctx, me, row, origin) {
  const { amount, attempt } = await body(request);
  if (!isAttempt(attempt)) throw new Refused(400, "attempt");
  if (!["started", "paid", "confirmed"].includes(row.status)) throw new Refused(409, "status");
  // First make sure the client is not paying the same money online right now.
  if (!(await closePage(env, row))) throw new Refused(409, "just-paid");
  const { paid } = await moneyOf(env, row);
  if (await env.DB.prepare("SELECT 1 FROM payments WHERE id=?").bind("hand:" + attempt).first()) return json({ ok: true, calendar: true });
  if (!Number.isInteger(amount) || amount < 100 || amount > (row.total ?? 0) - paid) throw new Refused(400, "amount");
  await transfer(env, row, amount, attempt);
  await write(env, me.email, "paid", row.id, String(amount));
  await secure(env, ctx, row.id, origin); // someone who had only registered now has an appointment
  return json({ ok: true, calendar: true });
}

// Everything the site holds about one client, as plain text they can read. This is their right under the PDPA.
async function copyOf(env, ctx, me, row, origin) {
  const { results } = await env.DB.prepare("SELECT * FROM bookings WHERE id=? OR (phone=? AND email=?) ORDER BY created_at").bind(row.id, row.phone, row.email).all();
  const at = (iso) => new Date(iso).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", dateStyle: "long", timeStyle: "short" });
  const lines = ["ข้อมูลที่ Gentle Aura เก็บเกี่ยวกับคุณ / What Gentle Aura holds about you", at(Date.now()), ""];
  for (const b of results) {
    const { payments, refunds } = await moneyOf(env, b);
    lines.push(
      `การจอง / Booking GA-${b.id.slice(0, 8).toUpperCase()}`,
      `ชื่อ / Name: ${b.first} ${b.last}`,
      `โทรศัพท์ / Phone: ${b.phone}`,
      `อีเมล / Email: ${b.email || "-"}`,
      `ภาษา / Language: ${b.lang}`,
      `สถานะ / Status: ${b.status}`,
      `นัด / Session: ${b.day ? `${b.day} ${b.time}` : "-"}`,
      `วันที่ให้ข้อมูล / Given on: ${at(b.created_at)}`,
      ...payments.map((p) => `ชำระเงิน / Paid: ${bahtOf(p.amount)} THB, ${p.method ?? "-"}, ${at(p.created_at)}`),
      ...refunds.map((r) => `คืนเงิน / Refund: ${bahtOf(r.amount)} THB, ${r.state}, ${at(r.created_at)}`),
      `สลิป / Slip: ${b.slip ? "มี / yes" : "-"}`,
      `ข้อความที่เขียนตอนจอง / Message when booking: ${!b.message ? "-" : me.role === "owner" ? b.message : "มีข้อความ โค้ชต้องเป็นคนดาวน์โหลดไฟล์นี้จึงจะเห็น / There is one. Only the coach can add it to this file."}`,
      "",
    );
  }
  const digits = (phone) => phone.replace(/[^\d+]/g, "").replace(/^\+?66/, "0"); // people write the same number in many ways
  const ids = new Set(results.map((b) => b.id));
  const asks = (await env.DB.prepare("SELECT * FROM asks ORDER BY created_at").all()).results.filter((a) => ids.has(a.booking) || (a.contact_kind === "phone" && digits(a.contact) === digits(row.phone)) || (a.contact_kind === "email" && row.email && a.contact.toLowerCase() === row.email.toLowerCase()));
  for (const a of asks)
    lines.push(
      `คำขอเวลาอื่น / Request for another time, ${at(a.created_at)}`,
      `ชื่อ / Name: ${a.name}`,
      `ติดต่อ / Contact: ${a.contact_kind} ${a.contact}`,
      `วัน / Days (0 = Sunday): ${JSON.parse(a.days).join(", ") || "any"}`,
      `ช่วงเวลา / Times: ${JSON.parse(a.times).join(", ") || "any"}`,
      `ตั้งแต่ / From: ${a.earliest ?? "-"}`,
      `ข้อความ / Note: ${!a.note ? "-" : me.role === "owner" ? a.note : "มีข้อความ โค้ชต้องเป็นคนดาวน์โหลดไฟล์นี้จึงจะเห็น / There is one. Only the coach can add it to this file."}`,
      "",
    );
  await write(env, me.email, "copy", row.id);
  ctx.waitUntil(note(env, "มีการดาวน์โหลดข้อมูลลูกค้า", `${me.email} ดาวน์โหลดข้อมูลของลูกค้าคนหนึ่ง ดูได้ที่ ${origin}/admin/#security`));
  return new Response("\ufeff" + lines.join("\r\n"), { headers: { "Content-Type": "text/plain; charset=utf-8", "Content-Disposition": `attachment; filename="gentle-aura-${row.id.slice(0, 8)}.txt"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}

// Every night: old sign-ins and old lines of the record go.
export async function tidy(env, now) {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM activity WHERE at < ?").bind(new Date(now - site.keep.activityDays * 864e5).toISOString()),
    env.DB.prepare("DELETE FROM sessions WHERE seen < ?").bind(now - site.keep.activityDays * 864e5),
    env.DB.prepare("DELETE FROM days_off WHERE last < ?").bind(bangkokDay(now, -7)),
    env.DB.prepare("DELETE FROM slots WHERE day < ?").bind(bangkokDay(now, -7)),
  ]);
}
