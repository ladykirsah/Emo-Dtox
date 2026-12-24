// Runs the real server on this machine with a pretend Google, a pretend Stripe and a pretend sign-in, then books sessions.
//   node test/run.mjs stripe   clients pay through Stripe
//   node test/run.mjs slip     clients send a slip and the coach checks it
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import http from "node:http";
import { tmpdir } from "node:os";
import { exportJWK, exportPKCS8, generateKeyPair, SignJWT } from "jose";
import sharp from "sharp";
import Stripe from "stripe";
import { pieces } from "../src/live.js";
import { openTimes, plannedTimes } from "../worker/times.js";
import { depositFor, dueAt, ledger, reminder, share } from "../worker/terms.js";
import { sourceOf } from "../worker/visits.js";
import { outsideBusy, roomy } from "../worker/calendar.js";

const site = JSON.parse(await readFile("site.json", "utf8"));
const { booking } = site;
const byStripe = (process.argv[2] ?? site.payment) === "stripe";
const PORT = +(process.env.PORT ?? 8799);
const base = `http://127.0.0.1:${PORT}`;
if (await fetch(base).then(() => true, () => false)) throw new Error(`port ${PORT} is in use, perhaps by an earlier run`);
if (!existsSync("dist/index.html")) throw new Error("run npm run build first");

// ---- The time rules on their own ----
{
  const rules = { openDays: [4, 5], times: ["10:00", "13:30", "17:00"], daysAhead: 8, noticeDays: 1, length: 180, gap: 30 };
  const now = Date.parse("2026-12-23T18:00:00Z"); // already Thursday 24 December in Bangkok
  const open = openTimes(rules, now, [{ day: "2026-12-25", time: "10:00" }]);
  assert.deepEqual(open.map((d) => d.day), ["2026-12-25", "2026-12-31", "2027-01-01"]);
  assert.deepEqual(open[0].times, ["13:30", "17:00"]);
  const left = (start, end) => outsideBusy([{ day: "2026-12-25", times: rules.times }], [{ start, end }], rules)[0]?.times;
  assert.deepEqual(left("2026-12-25T06:00:00Z", "2026-12-25T06:10:00Z"), ["17:00"], "a 13:00 event blocks 13:30, and 10:00 for want of a gap");
  assert.deepEqual(left("2026-12-25T06:00:00Z", "2026-12-25T06:01:00Z").includes("10:00"), false);
  assert.deepEqual(left("2026-12-24T17:00:00Z", "2026-12-25T17:00:00Z"), undefined, "an all-day event closes the day");
  assert.ok(roomy(rules) && !roomy({ ...rules, gap: 31 }));
  // Days off, and single times opened or closed by hand.
  const own = { ...rules, off: [{ first: "2026-12-25", last: "2026-12-30" }], slots: [{ day: "2026-12-25", time: "11:00", open: 1 }, { day: "2026-12-31", time: "10:00", open: 0 }] };
  assert.deepEqual(openTimes(own, now, []).map((d) => [d.day, ...d.times]), [["2026-12-25", "11:00"], ["2026-12-31", "13:30", "17:00"], ["2027-01-01", ...rules.times]]);
  assert.deepEqual(openTimes(rules, now, [{ day: "2026-12-25", time: "11:00" }])[0].times, ["17:00"], "a booking at an unusual time blocks the times it runs into");
  assert.deepEqual(openTimes({ ...rules, noticeDays: 0 }, Date.parse("2026-12-24T14:00:00+07:00"), [])[0], { day: "2026-12-24", times: ["17:00"] }, "times that are over are not offered");
  assert.deepEqual(plannedTimes({ ...rules, openDays: [] }, "2026-12-25"), []);
}

// ---- The money rules on their own ----
{
  const deposit = 24; // hours before the session that the rest is due
  const row = { day: "2027-01-05", time: "10:00", total: 1590000, deposit: 500000, status: "confirmed", reminded: 0, created_at: "2026-12-24T00:00:00Z" };
  const due = Date.parse("2027-01-04T10:00:00+07:00");
  assert.equal(dueAt(row, deposit), due);
  assert.equal(depositFor(row, deposit, due - 1), 500000);
  assert.equal(depositFor(row, deposit, due), null, "too late for a deposit");
  assert.equal(depositFor({ ...row, deposit: 0 }, deposit, due - 1), null);
  const [first, second] = [{ id: "a", amount: 500000, method: "promptpay" }, { id: "b", amount: 1090000, method: "card" }];
  assert.deepEqual([ledger(row, [first], [], deposit)].map(({ paid, left, owed, due }) => [paid, left, owed, due]), [[500000, 500000, 1090000, due]]);
  const both = ledger(row, [first, second], [{ payment: "b", amount: 90000, state: "succeeded" }, { payment: "a", amount: 500000, state: "failed" }], deposit);
  assert.deepEqual([both.owed, both.due, both.left], [0, null, 1500000]);
  assert.deepEqual(share(both.payments, 1200000).map(({ id, amount }) => [id, amount]), [["b", 1000000], ["a", 200000]]);
  assert.equal(ledger({ ...row, status: "cancelled" }, [first], [], deposit).owed, 0);
  const owes = { owed: 1, due };
  const hours = (n) => due - n * 3600e3;
  assert.deepEqual([80, 70, 20, -1].map((n) => reminder(owes, row, hours(n))), [0, 1, 2, 2]);
  assert.deepEqual([70, 20].map((n) => reminder(owes, { ...row, reminded: 1 }, hours(n))), [0, 2]);
  assert.equal(reminder(owes, { ...row, reminded: 2 }, hours(1)), 0);
  assert.equal(reminder(owes, row, due + 25 * 3600e3), 0, "the session has begun");
  assert.equal(reminder({ owed: 0, due }, row, hours(1)), 0);
}

// ---- Where a visit came from ----
{
  const from = (data) => Object.values(sourceOf(data, "aura.example")).join(",");
  assert.equal(from({ site: "google.co.th" }), "search,,,");
  assert.equal(from({ site: "gemini.google.com" }), "ai,,,");
  assert.equal(from({ site: "l.facebook.com", from: "LINE", medium: "message", campaign: " ปีใหม่ 2027 " }), "line,,message,ปีใหม่ 2027", "a campaign link wins");
  assert.equal(from({ app: "instagram" }), "instagram,,,");
  assert.equal(from({ site: "blog.example" }), "other,blog.example,,");
  assert.equal(from({ site: "notfacebook.com" }), "other,notfacebook.com,,");
  for (const own of ["aura.example", "checkout.stripe.com", undefined]) assert.equal(from({ site: own }), "direct,,,");
  assert.equal(from({ from: "=HYPERLINK(1)", campaign: "<b>", app: "made-up" }), "direct,,,", "strange words are dropped");
}

// ---- Pretend Google and pretend Cloudflare Access ----
const access = await generateKeyPair("RS256", { extractable: true });
const google = { busy: [], events: new Map(), down: false, blind: false };
const bank = { sessions: new Map(), refunds: new Map(), seen: new Map(), short: false, next: 1 };
// Just enough of Stripe: payment pages, payments and refunds, with its rule that a repeated request does nothing new.
function pretendStripe(request, text) {
  const { pathname } = new URL(request.url, "http://stripe");
  const data = Object.fromEntries(new URLSearchParams(text));
  const once = request.headers["idempotency-key"];
  if (request.headers.authorization !== "Bearer rk_test_pretend") return [{ error: { type: "invalid_request_error", message: "key" } }, 401];
  if (once && bank.seen.has(once)) return bank.seen.get(once);
  const [, , what, id, act] = pathname.replace("/checkout/", "/").split("/");
  let answer;
  if (what === "sessions" && request.method === "POST" && !id) {
    const made = { id: "cs_test_" + bank.next++, object: "checkout.session", status: "open", payment_status: "unpaid", payment_intent: null, client_reference_id: data.client_reference_id, customer_email: data.customer_email, expires_at: +data.expires_at, amount_total: +data["line_items[0][price_data][unit_amount]"], currency: data["line_items[0][price_data][currency]"], sent: data };
    made.url = "https://checkout.stripe.com/c/pay/" + made.id;
    bank.sessions.set(made.id, made);
    answer = [made];
  } else if (what === "sessions") {
    const found = bank.sessions.get(id);
    if (act === "expire") {
      if (found.status !== "open") return [{ error: { type: "invalid_request_error", message: "not open" } }, 400];
      found.status = "expired";
    }
    answer = [found];
  } else if (what === "refunds" && request.method === "POST") {
    if (bank.short) return [{ error: { type: "invalid_request_error", code: "balance_insufficient", message: "short" } }, 400];
    const made = { id: "re_" + bank.next++, object: "refund", amount: +data.amount, payment_intent: data.payment_intent, status: data.instructions_email ? "requires_action" : "pending", created: 1798000000, sent: data, ...(data.instructions_email && { next_action: { type: "display_details", display_details: { expires_at: 1800000000 } } }) };
    bank.refunds.set(made.id, made);
    answer = [made];
  } else if (what === "payment_intents") {
    // Each time it is asked, Stripe hands out a new link to the receipt.
    const found = [...bank.sessions.values()].find((s) => s.payment_intent?.id === id)?.payment_intent;
    answer = [{ ...found, latest_charge: { ...found.latest_charge, receipt_url: found.latest_charge.receipt_url + "?new=" + bank.next++ } }];
  } else answer = [bank.refunds.get(id)];
  answer = structuredClone(answer);
  if (once) bank.seen.set(once, answer);
  return answer;
}
const mock = http.createServer(async (request, reply) => {
  let text = "";
  for await (const part of request) text += part;
  const send = (data, status = 200) => reply.writeHead(status, { "Content-Type": "application/json" }).end(status === 204 ? undefined : JSON.stringify(data));
  if (request.url === "/cdn-cgi/access/certs") return send({ keys: [{ ...(await exportJWK(access.publicKey)), alg: "RS256", kid: "1" }] });
  if (request.url.startsWith("/v1/")) return send(...pretendStripe(request, text));
  if (google.down) return send({}, 503);
  if (request.url === "/token") return send(text.includes("assertion=ey") ? { access_token: "t", expires_in: 3600 } : {}, text.includes("assertion=ey") ? 200 : 400);
  if (request.headers.authorization !== "Bearer t") return send({}, 401);
  if (request.url === "/freeBusy") {
    const { timeMin, timeMax } = JSON.parse(text);
    if (Date.parse(timeMax) - Date.parse(timeMin) > 60 * 864e5) return send({ error: "timeRangeTooLong" }, 400);
    const times = [...google.events.values()].map((e) => ({ start: e.start.dateTime, end: e.end.dateTime }));
    return send({ calendars: { "coach@example.com": google.blind ? { errors: [{ reason: "notFound" }] } : { busy: [...google.busy, ...times] } } });
  }
  const [, id] = request.url.match(/^\/calendars\/coach%40example\.com\/events(?:\/(\w+))?$/) ?? [];
  if (request.method === "DELETE") return send({}, google.events.delete(id) ? 204 : 410);
  const event = JSON.parse(text);
  if (request.method === "POST" && google.events.has(event.id)) return send({}, 409);
  google.events.set(id ?? event.id, { ...google.events.get(id), ...event });
  send({});
});
await new Promise((done) => mock.listen(0, "127.0.0.1", done));
const mockUrl = `http://127.0.0.1:${mock.address().port}`;

const work = await mkdtemp(tmpdir() + "/gentle-aura-");
// The site under test is a copy, so that the payment setting can be changed for it.
const copy = work + "/site";
for (const part of ["worker", "src", "migrations", "dist", "wrangler.jsonc"]) await cp(part, `${copy}/${part}`, { recursive: true });
await symlink(process.cwd() + "/node_modules", copy + "/node_modules");
await writeFile(copy + "/site.json", JSON.stringify({ ...site, live: false, payment: byStripe ? "stripe" : "slip", url: "https://aura.example", deposit: { amount: 5000, balanceHoursBefore: 24 } }));
// Emails are only written down on this machine. The tests read them in the server's own output.
await writeFile(copy + "/wrangler.jsonc", (await readFile("wrangler.jsonc", "utf8")).replace('// "send_email": [{ "name": "EMAIL" }],', '"send_email": [{ "name": "EMAIL" }],'));
const { privateKey } = await generateKeyPair("RS256", { extractable: true });
const vars = {
  GOOGLE_ACCOUNT: JSON.stringify({ client_email: "site@example.com", private_key: await exportPKCS8(privateKey) }),
  CALENDAR_ID: "coach@example.com",
  GOOGLE_TOKEN_URL: mockUrl + "/token",
  GOOGLE_CALENDAR_URL: mockUrl,
  TEAM_DOMAIN: mockUrl,
  POLICY_AUD: "test",
  OWNERS: "Coach@example.com",
  NOTIFY_FROM: "hello@aura.example",
  STRIPE_KEY: "rk_test_pretend",
  STRIPE_WEBHOOK_SECRET: "whsec_pretend",
  STRIPE_API: mockUrl,
};
await writeFile(work + "/vars", Object.entries(vars).map(([k, v]) => `${k}='${v}'`).join("\n"));
const options = { cwd: copy, env: { ...process.env, WRANGLER_SEND_METRICS: "false", CI: "1" } };
const sql = (command) => {
  const run = spawnSync("npx", ["wrangler", "d1", "execute", "DB", "--local", "--persist-to", work, "--json", "--command", command], { ...options, encoding: "utf8" });
  if (run.status) throw new Error(run.stdout + run.stderr);
  return JSON.parse(run.stdout)[0].results;
};
const made = spawnSync("npx", ["wrangler", "d1", "migrations", "apply", "DB", "--local", "--persist-to", work], { ...options, encoding: "utf8" });
if (made.status) throw new Error(made.stdout + made.stderr);
const server = spawn("npx", ["wrangler", "dev", "--port", PORT, "--persist-to", work, "--env-file", work + "/vars", "--show-interactive-dev-session=false"], { ...options, detached: true });
let output = "";
for (const s of [server.stdout, server.stderr]) s.on("data", (d) => (output += d));

// Each step visits from its own address, so only the last step meets the limit on tries.
let visitor = 1;
const ask = async (method, path, { body, key, headers = {}, origin = base } = {}) => {
  const file = body instanceof Uint8Array;
  const reply = await fetch(base + path, {
    method,
    redirect: "manual",
    headers: { "CF-Connecting-IP": "192.0.2." + visitor, ...(origin && { Origin: origin }), ...(key && { "X-Booking-Key": key }), ...(body && !file && { "Content-Type": "application/json" }), ...headers },
    body: file ? body : body && JSON.stringify(body),
  });
  const type = reply.headers.get("Content-Type") ?? "";
  return { status: reply.status, headers: reply.headers, data: type.includes("json") ? await reply.json() : await reply.arrayBuffer() };
};
const person = { first: "ทดสอบ", last: "ระบบ", phone: "081-234-5678", email: "a@example.com", message: "", consent: true, lang: "th" };
const picture = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
const until = async (test, what) => {
  for (let i = 0; i < 50; i++) {
    if (await test()) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.fail(what);
};
const pages = new Stripe("rk_test_pretend").webhooks;
const fromStripe = async (type, object, secret = "whsec_pretend") => {
  const payload = JSON.stringify({ id: "evt_" + bank.next++, object: "event", type, data: { object: { id: object.id } } });
  return ask("POST", "/api/stripe", { origin: null, headers: { "Stripe-Signature": pages.generateTestHeaderString({ payload, secret }), "Content-Type": "application/json" }, body: new TextEncoder().encode(payload) });
};
const pageOf = (url) => bank.sessions.get(url.split("/").at(-1));
// The client pays on Stripe's page. Whether the site hears about it is up to each step.
const payOn = (url, method = "promptpay") => {
  const page = pageOf(url);
  assert.equal(page.status, "open", "a closed page takes no money");
  const payment_intent = { id: "pi_" + bank.next++, latest_charge: { receipt_url: "https://pay.stripe.com/receipts/" + page.id, payment_method_details: { type: method } } };
  return Object.assign(page, { status: "complete", payment_status: "paid", payment_intent });
};
const eventOf = (id) => google.events.get(id.replaceAll("-", ""));
let failed = 0;
const step = async (name, run) => {
  visitor++;
  try {
    await run();
    console.log("ok   " + name);
  } catch (error) {
    failed++;
    console.log("FAIL " + name + "\n     " + error.message.replaceAll("\n", "\n     "));
  }
};

try {
  await until(async () => fetch(base + "/").then((r) => r.ok, () => false), "the server did not start:\n" + output).catch(async () => until(async () => fetch(base + "/").then((r) => r.ok, () => false), "the server did not start:\n" + output));
  // Signs in as Cloudflare Access would, then opens the back office as a browser would.
  const token = (email, { audience = "test", key = access.privateKey, at = Math.floor(Date.now() / 1000), hours = 24, ...more } = {}) =>
    new SignJWT({ email, jti: crypto.randomUUID(), ...more }).setProtectedHeader({ alg: "RS256", kid: "1" }).setIssuer(mockUrl).setAudience(audience).setIssuedAt(at).setExpirationTime(at + hours * 3600).sign(key);
  const enter = async (pass, cookies = "", agent = "Mozilla/5.0 (iPhone) Safari") => {
    const reply = await ask("GET", "/admin/", { headers: { "Cf-Access-Jwt-Assertion": pass, Cookie: cookies, "User-Agent": agent } });
    const set = reply.headers.getSetCookie();
    return { status: reply.status, to: reply.headers.get("Location"), set, headers: { "Cf-Access-Jwt-Assertion": pass, Cookie: set.map((c) => c.split(";")[0]).join("; ") } };
  };
  const signIn = async (email, more) => {
    const made = await enter(await token(email, more));
    assert.equal(made.status, 200, "signing in as " + email);
    return { headers: made.headers };
  };
  const staff = await signIn("coach@example.com");
  const days = async () => (await ask("GET", "/api/times")).data.days;
  const offered = (list, { day, time }) => list.some((d) => d.day === day && d.times.includes(time));
  const soonest = async () => {
    const [day] = await days();
    return { day: day.day, time: day.times[0] };
  };
  let people = 0;
  const other = () => ({ ...person, email: `person${++people}@example.com` });
  const enrol = async (body = other()) => {
    const want = await soonest();
    const { data } = await ask("POST", "/api/bookings", { body: { ...body, ...want } });
    assert.ok(data.id, "register: " + JSON.stringify(data));
    return [data, want];
  };
  const pay = ({ id, key }, plan = "full") => ask("POST", `/api/bookings/${id}/pay`, { key, body: { plan } });
  const lapse = ({ id }) => sql(`UPDATE bookings SET hold=1 WHERE id='${id}'`);
  // Someone who has a time and has paid for it, or sent a slip.
  const ready = async () => {
    const [data, want] = await enrol();
    Object.assign(data, want);
    if (byStripe) assert.equal((await fromStripe("checkout.session.completed", payOn((await pay(data)).data.url))).status, 200);
    else assert.equal((await ask("PUT", `/api/bookings/${data.id}/slip`, { body: picture, key: data.key })).status, 200);
    return data;
  };
  const everyone = async () => (await ask("GET", "/admin/api/bookings", staff)).data.bookings;
  const listed = async (id) => (await everyone()).find((b) => b.id === id);
  let a, slot;

  await step("pages open, with safety headers", async () => {
    for (const path of ["/", "/en/", "/privacy", "/en/terms", "/robots.txt"]) assert.equal((await ask("GET", path)).status, 200, path);
    const { headers } = await ask("GET", "/");
    assert.match(headers.get("Content-Security-Policy"), /default-src 'none'/);
    assert.equal((await ask("GET", "/nothing-here")).status, 404);
  });
  await step("wrong details, missing consent and other websites are refused", async () => {
    assert.equal((await ask("POST", "/api/bookings", { body: { ...person, phone: "123" } })).data.error, "phone");
    assert.equal((await ask("POST", "/api/bookings", { body: { ...person, consent: "yes" } })).data.error, "consent");
    assert.equal((await ask("POST", "/api/bookings", { body: person, origin: "https://evil.example" })).status, 403);
    assert.equal((await ask("POST", "/api/bookings", { body: person, origin: null })).status, 403);
  });
  if (byStripe) {
    await step("time, details, pay: the money makes the appointment firm", async () => {
      assert.equal((await ask("POST", "/api/bookings", { body: person })).data.error, "taken", "a booking needs a time");
      [a, slot] = await enrol(person);
      const state = async () => (await ask("GET", `/api/bookings/${a.id}/pay`, { key: a.key })).data.state;
      assert.equal((await ask("POST", `/api/bookings/${a.id}/time`, { body: slot, key: a.key })).data.error, "not-paid");
      assert.equal((await ask("PUT", `/api/bookings/${a.id}/slip`, { body: picture, key: a.key })).status, 405, "no slips when Stripe is used");
      assert.equal((await ask("POST", `/api/bookings/${a.id}/pay`, { key: "wrong", body: {} })).status, 404);
      assert.equal(await state(), "none");
      const [one, two] = await Promise.all([pay(a), pay(a)]);
      assert.match(one.data.url, /^https:\/\/checkout\.stripe\.com\//);
      assert.equal(one.data.url, two.data.url, "two quick presses open one page");
      assert.equal((await pay(a)).data.url, one.data.url, "coming back opens the same page");
      const { sent } = [...bank.sessions.values()][0];
      assert.equal(sent["line_items[0][price_data][unit_amount]"], String(site.price * 100));
      assert.equal(sent["line_items[0][price_data][currency]"], "thb");
      assert.equal(sent["payment_intent_data[receipt_email]"], person.email);
      assert.equal(sent.customer_creation, "always", "refund emails need a customer");
      assert.ok(!Object.keys(sent).some((k) => k.startsWith("payment_method_types")));
      assert.equal(sent.success_url, base + "/?pay=done#start");
      assert.equal(await state(), "open");
      assert.equal((await ask("POST", `/api/bookings/${a.id}/time`, { body: slot, key: a.key })).data.error, "not-paid", "opening the page is not paying");
      // The message from Stripe is late. The client's return is enough.
      const page = payOn(one.data.url);
      const back = (await ask("GET", `/api/bookings/${a.id}/pay`, { key: a.key })).data;
      assert.deepEqual(back, { state: "paid", receipt: page.payment_intent.latest_charge.receipt_url, paid: site.price * 100, owed: 0, due: null, ...slot });
      assert.equal((await pay(a)).data.state, "paid", "paying again is not offered");
      assert.equal((await ask("POST", `/api/bookings/${a.id}/time`, { body: slot, key: a.key })).data.error, "already-booked");
      await until(() => eventOf(a.id), "no event was made");
      assert.equal(eventOf(a.id).status, "confirmed");
      assert.equal((await fromStripe("checkout.session.completed", page)).status, 200, "the late message changes nothing");
      assert.equal((await listed(a.id)).status, "confirmed");
    });
    await step("a payment counts even if the client never comes back, and only if Stripe signed the message", async () => {
      const [b] = await enrol();
      const { url } = (await pay(b)).data;
      const page = pageOf(url);
      assert.equal((await fromStripe("checkout.session.completed", page)).status, 200);
      assert.equal((await listed(b.id)).status, "started", "finished but not yet paid");
      payOn(url, "card");
      assert.equal((await fromStripe("checkout.session.async_payment_succeeded", page, "whsec_wrong")).status, 400);
      assert.equal((await listed(b.id)).status, "started");
      assert.equal((await fromStripe("checkout.session.async_payment_succeeded", page)).status, 200);
      const row = await listed(b.id);
      assert.deepEqual([row.status, row.paid, row.payments[0].method], ["confirmed", site.price * 100, "card"]);
    });
    await step("the bill link shows the bill, with a new link from Stripe, and nothing else", async () => {
      const b = await ready();
      const bill = (key, id = b.id) => ask("GET", "/api/bills/" + id, { key });
      const { status, data } = await bill(b.bill);
      assert.equal(status, 200);
      assert.deepEqual([data.status, data.day, data.time, data.payments.length, data.payments[0].amount, data.owed, data.refunds], ["confirmed", b.day, b.time, 1, site.price * 100, 0, []]);
      assert.match(data.payments[0].receipt, /^https:\/\/pay\.stripe\.com\/receipts\/.+\?new=/);
      assert.ok(!/person\d|0812|ทดสอบ/.test(JSON.stringify(data)), "no name or contact details");
      assert.equal((await bill("wrong")).status, 404);
      assert.equal((await bill(b.key)).status, 404);
      assert.equal((await bill(b.bill, a.id)).status, 404, "one key opens one bill");
      assert.equal((await ask("PUT", `/api/bookings/${b.id}`, { body: person, key: b.bill })).status, 404, "it cannot change the booking");
      const [unpaid] = await enrol();
      assert.equal((await bill(unpaid.bill, unpaid.id)).status, 404);
      const { payments, link } = await listed(b.id);
      assert.ok(link.endsWith(`/bill#${b.id}.${b.bill}`), "the coach can send the link again");
      assert.equal((await ask("GET", `/admin/api/bookings/${b.id}/receipt?payment=${payments[0].id}`)).status, 403);
      assert.equal((await ask("POST", `/api/bills/${b.id}/pay`, { key: b.bill })).data.error, "nothing-owed");
      assert.match((await ask("GET", `/admin/api/bookings/${b.id}/receipt?payment=${payments[0].id}`, staff)).headers.get("Location"), /\?new=/);
      for (const path of ["/bill", "/en/bill"]) assert.equal((await ask("GET", path)).status, 200);
    });
    await step("a new email gets a new page, and a cancelled booking's page is closed", async () => {
      const [b, want] = await enrol();
      const first = pageOf((await pay(b)).data.url);
      assert.equal((await ask("PUT", `/api/bookings/${b.id}`, { body: { ...person, ...want, email: "b@example.com" }, key: b.key })).status, 200);
      const second = pageOf((await pay(b)).data.url);
      assert.deepEqual([first.status, second.status, second.customer_email], ["expired", "open", "b@example.com"]);
      assert.equal((await ask("POST", `/admin/api/bookings/${b.id}`, { ...staff, body: { status: "cancelled" } })).status, 200);
      assert.equal(second.status, "expired");
      assert.equal((await pay(b)).status, 409);
    });
    await step("the time is held while the client pays, and free again if they do not", async () => {
      const [b, want] = await enrol();
      assert.ok(!offered(await days(), want), "others no longer see it");
      assert.ok(offered((await ask("GET", "/api/times?booking=" + b.id, { key: b.key })).data.days, want), "the client still does");
      assert.equal((await ask("GET", "/api/times?booking=" + b.id, { key: "wrong" })).status, 404);
      assert.equal((await ask("POST", "/api/bookings", { body: { ...other(), ...want } })).data.error, "taken");
      const { url } = (await pay(b)).data;
      const page = pageOf(url);
      const minutes = (page.expires_at * 1000 - Date.now()) / 60e3;
      assert.ok(minutes > 30 && minutes < 37, "Stripe's page closes after about half an hour");
      const [{ hold }] = sql(`SELECT hold FROM bookings WHERE id='${b.id}'`);
      assert.ok(hold > page.expires_at * 1000, "the time is held for longer than the page can take money");
      assert.ok(!eventOf(b.id), "nothing in the calendar yet");
      let row = await listed(b.id);
      assert.deepEqual([row.day, row.wants, row.held], [null, want, true]);
      lapse(b);
      assert.ok(offered(await days(), want), "free again");
      row = await listed(b.id);
      assert.deepEqual([row.wants, row.held], [want, false]);
      // Nobody took it, so coming back to pay holds it once more.
      assert.ok((await pay(b)).data.url);
      assert.ok(!offered(await days(), want));
      // This time someone does take it. No money is taken from the first client.
      lapse(b);
      assert.equal((await ask("POST", "/api/bookings", { body: { ...other(), ...want } })).status, 201);
      assert.equal((await pay(b)).data.error, "taken");
      // Another time makes it right, on the same booking.
      const next = await soonest();
      assert.equal((await ask("PUT", `/api/bookings/${b.id}`, { body: { ...person, ...next }, key: b.key })).status, 200);
      assert.ok((await pay(b)).data.url);
      assert.ok(!offered(await days(), next));
    });
    await step("the same person starting again does not block themselves", async () => {
      const who = other();
      const want = await soonest();
      const first = (await ask("POST", "/api/bookings", { body: { ...who, ...want } })).data;
      assert.equal((await ask("POST", "/api/bookings", { body: { ...who, ...want } })).status, 201);
      assert.equal((await listed(first.id)).held, false);
    });
    await step("money that arrives after the hold still gets the time, if nobody took it", async () => {
      const [b, want] = await enrol();
      const page = payOn((await pay(b)).data.url);
      lapse(b);
      const [message, back] = await Promise.all([fromStripe("checkout.session.completed", page), ask("GET", `/api/bookings/${b.id}/pay`, { key: b.key })]);
      assert.deepEqual([message.status, back.data.state, back.data.day, back.data.time], [200, "paid", want.day, want.time]);
      assert.equal((await listed(b.id)).status, "confirmed");
      await until(() => eventOf(b.id), "no event was made");
    });
    await step("money that arrives after someone took the time: the client chooses again and pays nothing more", async () => {
      const [b, want] = await enrol();
      const page = payOn((await pay(b)).data.url);
      lapse(b);
      assert.equal((await ask("POST", "/api/bookings", { body: { ...other(), ...want } })).status, 201);
      assert.equal((await fromStripe("checkout.session.completed", page)).status, 200);
      const back = (await pay(b)).data;
      assert.deepEqual([back.state, back.day, back.time], ["paid", null, null]);
      assert.equal((await listed(b.id)).status, "paid");
      const next = await soonest();
      assert.equal((await ask("POST", `/api/bookings/${b.id}/time`, { body: next, key: b.key })).status, 200);
      const row = await listed(b.id);
      assert.deepEqual([row.status, row.day, row.time], ["confirmed", next.day, next.time]);
    });
    await step("if the calendar cannot be read when late money arrives, Stripe is asked to try again", async () => {
      const [b, want] = await enrol();
      const page = payOn((await pay(b)).data.url);
      lapse(b);
      google.blind = true;
      assert.equal((await fromStripe("checkout.session.completed", page)).status, 503);
      google.blind = false;
      assert.equal((await fromStripe("checkout.session.completed", page)).status, 200);
      const row = await listed(b.id);
      assert.deepEqual([row.status, row.day], ["confirmed", want.day]);
    });
    await step("a full refund: asked, waiting for the client's bank, done", async () => {
      const b = await ready();
      await until(() => eventOf(b.id), "no event was made");
      const row = await listed(b.id);
      const refund = (body) => ask("POST", `/admin/api/bookings/${b.id}/refund`, { ...staff, body });
      const attempt = crypto.randomUUID();
      assert.equal((await refund({ amount: row.paid + 1, attempt })).data.error, "amount");
      assert.equal((await refund({ amount: -5, attempt })).data.error, "amount");
      assert.equal((await ask("POST", `/admin/api/bookings/${b.id}/refund`, { body: { amount: row.paid, attempt } })).status, 403, "only the coach can refund");
      bank.short = true;
      assert.equal((await refund({ amount: row.paid, attempt: crypto.randomUUID(), cancel: true })).data.error, "balance");
      assert.equal((await listed(b.id)).status, "confirmed", "a refused refund leaves the appointment alone");
      bank.short = false;
      assert.deepEqual((await refund({ amount: row.paid, attempt, cancel: true })).data, { ok: true, states: ["requires_action"], calendar: true });
      assert.ok(!eventOf(b.id));
      const [made] = [...bank.refunds.values()];
      assert.equal(made.sent.instructions_email, row.email);
      let now = await listed(b.id);
      assert.deepEqual([now.status, now.left, now.refunds[0].state, now.refunds[0].answer_by], ["cancelled", 0, "requires_action", "2027-01-15T08:00:00.000Z"]);
      assert.equal((await refund({ amount: 100, attempt: crypto.randomUUID() })).data.error, "amount", "nothing is left to refund");
      assert.equal((await ask("DELETE", `/admin/api/bookings/${b.id}`, staff)).data.error, "refunding");
      made.status = "succeeded";
      await fromStripe("refund.updated", made);
      await fromStripe("refund.created", made); // arrives late
      now = await listed(b.id);
      assert.deepEqual(now.refunds.map((r) => r.state), ["succeeded"]);
    });
    await step("a part refund that fails can be tried again, and pressing twice refunds once", async () => {
      const b = await ready();
      const attempt = crypto.randomUUID();
      const refund = (body) => ask("POST", `/admin/api/bookings/${b.id}/refund`, { ...staff, body });
      const before = bank.refunds.size;
      await Promise.all([refund({ amount: 500000, attempt }), refund({ amount: 500000, attempt })]);
      assert.equal(bank.refunds.size, before + 1);
      const made = [...bank.refunds.values()].at(-1);
      assert.equal((await listed(b.id)).left, site.price * 100 - 500000);
      assert.equal((await listed(b.id)).status, "confirmed", "the booking stays unless the coach cancels it");
      Object.assign(made, { status: "failed", failure_reason: "declined" });
      await fromStripe("refund.failed", made);
      const now = await listed(b.id);
      assert.deepEqual([now.left, now.refunds[0].state, now.refunds[0].reason], [site.price * 100, "failed", "declined"]);
      // A refund made in Stripe itself shows up here too.
      const outside = { id: "re_outside", object: "refund", amount: 100000, payment_intent: made.payment_intent, status: "succeeded", created: 1798000001 };
      bank.refunds.set(outside.id, outside);
      await fromStripe("refund.created", outside);
      assert.equal((await listed(b.id)).left, site.price * 100 - 100000);
    });
    await step("a deposit holds the appointment, and the private link takes the rest", async () => {
      const last = (await days()).at(-1);
      const who = other();
      const b = (await ask("POST", "/api/bookings", { body: { ...who, day: last.day, time: last.times[0] } })).data;
      const full = pageOf((await pay(b)).data.url);
      const first = (await pay(b, "deposit")).data.url;
      assert.deepEqual([full.status, pageOf(first).amount_total], ["expired", 500000], "changing one's mind closes the other page");
      const private_ = (method, part = "") => ask(method, `/api/bills/${b.id}${part}`, { key: b.bill });
      assert.equal((await private_("POST", "/pay")).status, 404, "the link takes nothing before the deposit");
      payOn(first);
      const back = (await ask("GET", `/api/bookings/${b.id}/pay`, { key: b.key })).data;
      const due = Date.parse(`${last.day}T${last.times[0]}:00+07:00`) - 24 * 3600e3;
      assert.deepEqual([back.state, back.day, back.paid, back.owed, back.due], ["paid", last.day, 500000, 1090000, due]);
      let row = await listed(b.id);
      assert.deepEqual([row.status, row.paid, row.owed, row.due], ["confirmed", 500000, 1090000, due]);
      const [one, two] = await Promise.all([private_("POST", "/pay"), private_("POST", "/pay")]);
      assert.equal(one.data.url, two.data.url);
      const page = pageOf(one.data.url);
      assert.deepEqual([page.amount_total, page.sent.success_url], [1090000, base + "/bill?pay=done"]);
      assert.ok(!JSON.stringify(page.sent).includes(b.bill), "Stripe never sees the key");
      assert.equal((await private_("GET")).data.owed, 1090000, "opening the page is not paying");
      payOn(one.data.url, "card");
      const now = (await private_("GET")).data; // before Stripe's message
      assert.deepEqual([now.owed, now.payments.map((p) => p.amount)], [0, [500000, 1090000]]);
      assert.notEqual(now.payments[0].receipt, now.payments[1].receipt, "each payment has its own bill");
      await fromStripe("checkout.session.completed", page);
      row = await listed(b.id);
      assert.deepEqual([row.paid, row.owed, row.payments.length], [1590000, 0, 2]);
      assert.equal((await private_("POST", "/pay")).data.error, "nothing-owed");
      // One refund over both payments: the rest first, then part of the deposit.
      const before = bank.refunds.size;
      const give = await ask("POST", `/admin/api/bookings/${b.id}/refund`, { ...staff, body: { amount: 1200000, attempt: crypto.randomUUID(), cancel: true } });
      assert.deepEqual(give.data.states, ["pending", "requires_action"]);
      assert.deepEqual([...bank.refunds.values()].slice(before).map((r) => [r.amount, r.payment_intent]), [[1090000, page.payment_intent.id], [110000, pageOf(first).payment_intent.id]]);
      row = await listed(b.id);
      assert.deepEqual([row.status, row.left, row.owed], ["cancelled", 390000, 0]);
      assert.equal((await private_("GET")).data.refunds.length, 2);
    });
    await step("a cancelled booking takes no more money, and the due time follows a moved appointment", async () => {
      const last = (await days()).at(-1);
      const b = (await ask("POST", "/api/bookings", { body: { ...other(), day: last.day, time: last.times[0] } })).data;
      payOn((await pay(b, "deposit")).data.url);
      await ask("GET", `/api/bookings/${b.id}/pay`, { key: b.key });
      const was = (await listed(b.id)).due;
      const to = (await days()).at(-3);
      await ask("POST", `/admin/api/bookings/${b.id}/time`, { ...staff, body: { day: to.day, time: to.times[0] } });
      assert.ok((await listed(b.id)).due < was);
      const open = pageOf((await ask("POST", `/api/bills/${b.id}/pay`, { key: b.bill })).data.url);
      assert.equal((await ask("POST", `/admin/api/bookings/${b.id}`, { ...staff, body: { status: "cancelled" } })).status, 200);
      assert.equal(open.status, "expired");
      assert.equal((await ask("POST", `/api/bills/${b.id}/pay`, { key: b.bill })).data.error, "nothing-owed");
    });
    await step("no deposit when the session is too soon", async () => {
      const [b] = await enrol();
      sql(`UPDATE bookings SET day='${new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10)}', time='23:59' WHERE id='${b.id}'`);
      assert.equal((await pay(b, "deposit")).data.error, "no-deposit");
      assert.equal(pageOf((await pay(b)).data.url).amount_total, site.price * 100);
    });
  } else await step("time, details, slip: saved, and in the calendar as not yet confirmed", async () => {
    [a, slot] = await enrol(person);
    assert.equal((await ask("POST", `/api/bookings/${a.id}/time`, { body: slot, key: a.key })).data.error, "no-slip");
    assert.equal((await ask("PUT", `/api/bookings/${a.id}/slip`, { body: new TextEncoder().encode("<svg onload=alert(1)>"), key: a.key })).data.error, "slip-type");
    assert.equal((await ask("PUT", `/api/bookings/${a.id}/slip`, { body: picture, key: "wrong" })).status, 404);
    assert.deepEqual((await ask("PUT", `/api/bookings/${a.id}/slip`, { body: picture, key: a.key })).data, { ok: true, ...slot });
    await until(() => eventOf(a.id), "no event was made");
    assert.equal(eventOf(a.id).status, "tentative");
    assert.equal(Date.parse(eventOf(a.id).end.dateTime) - Date.parse(eventOf(a.id).start.dateTime), booking.length * 60e3);
    assert.equal(eventOf(a.id).start.dateTime, new Date(`${slot.day}T${slot.time}:00+07:00`).toISOString());
    assert.ok(!JSON.stringify(eventOf(a.id)).includes("081"), "no phone number in the calendar");
  });
  if (!byStripe) await step("a slip that comes after someone took the time: the client chooses again", async () => {
    const [b, want] = await enrol();
    lapse(b);
    assert.equal((await ask("POST", "/api/bookings", { body: { ...other(), ...want } })).status, 201);
    assert.deepEqual((await ask("PUT", `/api/bookings/${b.id}/slip`, { body: picture, key: b.key })).data, { ok: true, day: null, time: null });
    assert.equal((await ask("POST", `/api/bookings/${b.id}/time`, { body: await soonest(), key: b.key })).status, 200);
    assert.equal((await listed(b.id)).status, "booked");
  });
  await step("two people cannot take the same time", async () => {
    const want = await soonest();
    assert.notDeepEqual(want, slot);
    const answers = await Promise.all([other(), other()].map((who) => ask("POST", "/api/bookings", { body: { ...who, ...want } })));
    assert.deepEqual(answers.map((r) => r.status).sort(), [201, 409]);
  });
  await step("the coach moves an appointment, and the calendar follows", async () => {
    const b = await ready();
    const was = { day: b.day, time: b.time };
    await until(() => eventOf(b.id), "no event was made");
    const { status } = await listed(b.id);
    const last = (await days()).at(-1);
    const want = { day: last.day, time: last.times.at(-1) };
    const move = (body, who = staff) => ask("POST", `/admin/api/bookings/${b.id}/time`, { ...who, body });
    assert.equal((await move(want, {})).status, 403, "only the coach can move it");
    assert.equal((await move({ day: want.day, time: "03:00" })).data.error, "taken");
    assert.deepEqual((await move(want)).data, { ok: true, calendar: true });
    assert.equal(eventOf(b.id).start.dateTime, new Date(`${want.day}T${want.time}:00+07:00`).toISOString());
    const row = await listed(b.id);
    assert.deepEqual([row.day, row.time, row.status, row.in_calendar], [want.day, want.time, status, 1]);
    assert.ok((await days()).some((d) => d.day === was.day && d.times.includes(was.time)), "the old time is free again");
    google.down = true;
    assert.equal((await ask("GET", "/api/times")).data.error, "calendar");
    google.down = false;
    // A client who has paid but lost their time can be given one as well.
    const c = await ready();
    sql(`UPDATE bookings SET status='paid', day=NULL, time=NULL WHERE id='${c.id}'`);
    await ask("POST", `/admin/api/bookings/${c.id}/time`, { ...staff, body: await soonest() });
    assert.equal((await listed(c.id)).status, byStripe ? "confirmed" : "booked");
  });
  await step("times that are busy in the calendar are not offered or accepted", async () => {
    const last = (await days()).at(-1);
    google.busy = [{ start: `${last.day}T00:00:00+07:00`, end: `${last.day}T23:59:00+07:00` }];
    assert.ok(!(await days()).some((d) => d.day === last.day));
    google.busy = [];
  });
  await step("if the calendar cannot be read, no times are offered", async () => {
    google.blind = true;
    assert.equal((await ask("GET", "/api/times")).data.error, "calendar");
    google.blind = false;
  });
  await step("clients can book as far ahead as the setting says, and no further", async () => {
    const { days } = (await ask("GET", "/api/times")).data;
    const far = Date.now() + 7 * 3600e3 + booking.daysAhead * 864e5;
    const last = days.at(-1).day;
    assert.ok(last <= new Date(far).toISOString().slice(0, 10) && Date.parse(last) > far - 4 * 864e5, last);
    const time = days.at(-1).times[0];
    // An event near the end is seen too, although Google is asked in parts.
    google.busy = [{ start: `${last}T00:00:00+07:00`, end: `${last}T23:59:00+07:00` }];
    assert.ok(!(await ask("GET", "/api/times")).data.days.some((d) => d.day === last));
    google.busy = [];
    assert.equal((await ask("POST", "/api/bookings", { body: { ...other(), day: last, time } })).status, 201);
    const beyond = new Date(far + 3 * 864e5).toISOString().slice(0, 10);
    assert.equal((await ask("POST", "/api/bookings", { body: { ...other(), day: beyond, time } })).status, 409);
  });
  await step("the booking list is closed without a sign-in", async () => {
    for (const path of ["/admin", "/admin/", "/admin/index.html", "/admin/api/bookings", `/admin/api/bookings/${a.id}/slip`]) assert.equal((await ask("GET", path)).status, 403, path);
    const wrong = await new SignJWT({}).setProtectedHeader({ alg: "RS256", kid: "1" }).setIssuer(mockUrl).setAudience("other").setExpirationTime("1h").sign(access.privateKey);
    assert.equal((await ask("GET", "/admin/api/bookings", { headers: { "Cf-Access-Jwt-Assertion": wrong } })).status, 403);
    const stranger = (await generateKeyPair("RS256")).privateKey;
    const now = Math.floor(Date.now() / 1000);
    for (const bad of [await token("coach@example.com", { key: stranger }), await token("coach@example.com", { audience: "other" }), await token("coach@example.com", { at: now - 7200, hours: 1 }), "x.y.z"]) {
      assert.equal((await enter(bad)).status, 403, "a forged or old pass opens nothing");
      assert.equal((await ask("GET", "/admin/api/me", { headers: { ...staff.headers, "Cf-Access-Jwt-Assertion": bad } })).status, 403, "not even with a good cookie");
    }
    assert.equal((await enter(await token("someone@example.com"))).status, 403, "Cloudflare let them in, but nobody invited them here");
  });
  // ---- Signing in and out ----
  const api = (who, method, path, body) => ask(method, "/admin/api/" + path, { ...who, body });
  const night = () => fetch(base + "/cdn-cgi/handler/scheduled?cron=0+20+*+*+*");
  await step("signing in: one pass starts one session, kept in a safe cookie", async () => {
    const pass = await token("coach@example.com");
    const first = await enter(pass);
    assert.equal(first.set.length, 2);
    for (const c of first.set) assert.match(c, /^__Host-.*Path=\/; Secure; HttpOnly; SameSite=Lax/);
    assert.equal((await api(first, "GET", "me")).data.role, "owner");
    assert.equal((await ask("GET", "/admin/api/me", { headers: { "Cf-Access-Jwt-Assertion": pass } })).status, 401, "the pass alone is not enough");
    const again = await enter(pass);
    assert.equal(again.status, 302);
    assert.equal(again.to, "/cdn-cgi/access/logout?returnTo=" + encodeURIComponent(base + "/admin/"));
    await api(staff, "POST", "people", { email: "other@example.com" });
    assert.equal((await ask("GET", "/admin/api/me", { headers: { ...first.headers, "Cf-Access-Jwt-Assertion": await token("other@example.com") } })).status, 401, "a cookie works only for its own person");
    assert.ok(!JSON.stringify(sql("SELECT * FROM sessions")).includes(first.headers.Cookie.split("__Host-desk=")[1].split(";")[0]), "the key itself is not stored");
  });
  await step("signing out ends the session at once, and the same pass cannot open it again", async () => {
    const pass = await token("coach@example.com");
    const me = await enter(pass);
    const out = await api(me, "POST", "out");
    assert.match(out.data.to, /^\/cdn-cgi\/access\/logout/);
    assert.match(out.headers.getSetCookie()[0], /^__Host-desk=;.*Max-Age=0/);
    assert.equal((await api(me, "GET", "bookings")).data.error, "ended");
    assert.equal((await enter(pass, me.headers.Cookie)).status, 302);
    assert.equal((await api(staff, "GET", "me")).status, 200, "the other device stays signed in");
    assert.equal((await ask("POST", "/admin/api/out", { ...staff, origin: "https://evil.example" })).status, 403);
  });
  await step("30 minutes without use, or 12 hours in all, ends the session", async () => {
    const idle = await signIn("coach@example.com");
    const { id } = (await api(idle, "GET", "security")).data.sessions.find((s) => s.here);
    const set = (what) => sql(`UPDATE sessions SET ${what} WHERE id='${id}'`);
    set(`seen=${Date.now() - 29 * 60e3}`);
    const { left } = (await api(idle, "GET", "me")).data;
    assert.ok(left > 50e3 && left <= 60e3, "looking at the clock is not use: " + left);
    assert.ok((await api(idle, "GET", "me")).data.left <= left);
    await api(idle, "POST", "still");
    assert.ok((await api(idle, "GET", "me")).data.left > 29 * 60e3, "staying signed in");
    set(`seen=${Date.now() - 31 * 60e3}`);
    assert.equal((await api(idle, "GET", "bookings")).status, 401);
    assert.equal((await api(idle, "POST", "still")).status, 401, "it cannot be woken again");
    set(`seen=${Date.now()}, ends=${Date.now() - 1}`);
    assert.equal((await api(idle, "GET", "bookings")).status, 401);
  });
  await step("one device can be signed out from another, and all of them at once", async () => {
    assert.equal((await enter(await token("boss@example.com"))).status, 403, "not invited yet");
    assert.equal((await api(staff, "POST", "people", { email: "Boss@example.com" })).status, 200);
    const [one, two, three] = [await signIn("boss@example.com"), await signIn("boss@example.com"), await signIn("boss@example.com")];
    const list = async (who) => (await api(who, "GET", "security")).data.sessions;
    const mine = (await list(two)).find((s) => s.here).id;
    assert.equal((await api(staff, "DELETE", "sessions/" + mine)).status, 404, "only one's own devices");
    assert.equal((await api(one, "DELETE", "sessions/" + mine)).status, 200);
    assert.equal((await api(two, "GET", "me")).status, 401);
    assert.equal((await list(one)).length, 2);
    const waiting = await token("boss@example.com"); // signed in at Cloudflare, but this page was never opened
    await new Promise((r) => setTimeout(r, 1100));
    assert.equal((await api(one, "POST", "out-everywhere")).status, 200);
    for (const who of [one, three]) assert.equal((await api(who, "GET", "me")).status, 401);
    assert.equal((await enter(waiting)).status, 302, "an earlier sign-in no longer opens the door");
    assert.equal((await api(staff, "GET", "me")).status, 200, "other people stay");
    await new Promise((r) => setTimeout(r, 1100));
    const back = await signIn("boss@example.com");
    assert.equal((await api(staff, "DELETE", "people", { email: "boss@example.com" })).status, 200);
    assert.equal((await api(back, "GET", "me")).status, 403);
    assert.equal((await enter(await token("boss@example.com"))).status, 403);
    assert.equal((await api(staff, "DELETE", "people", { email: "coach@example.com" })).data.error, "always");
  });
  await step("who may do what: a visitor nothing, a manager all but the coach's own matters", async () => {
    await api(staff, "POST", "people", { email: "manager@example.com" });
    const manager = await signIn("manager@example.com");
    const { id } = (await api(staff, "GET", "bookings")).data.bookings[0];
    sql(`UPDATE bookings SET message='ข้อความลับ' WHERE id='${id}'`);
    const open = [["GET", "me"], ["GET", "security"], ["GET", "calendar"], ["GET", "times"], ["GET", "visits?days=30"], ["GET", "bookings"], ["GET", `bookings/${id}/copy`]];
    const change = [["POST", "still"], ["POST", "out"], ["POST", "out-everywhere"], ["POST", "calendar/hours"], ["POST", "calendar/slot"], ["POST", "calendar/off"], ["DELETE", "calendar/off/" + id], ["DELETE", "sessions/" + id], ["POST", "bookings"], ...["", "/time", "/refund", "/paid"].map((x) => ["POST", `bookings/${id}${x}`]), ["DELETE", "bookings/" + id]];
    const own = [["GET", `bookings/${id}/message`], ["POST", "people"], ["DELETE", "people"]];
    for (const [method, path] of [...open, ...change, ...own]) {
      const body = method === "GET" ? undefined : {};
      assert.equal((await api({}, method, path, body)).status, 403, `${method} ${path} without a pass`);
      assert.equal((await api({ headers: { "Cf-Access-Jwt-Assertion": manager.headers["Cf-Access-Jwt-Assertion"] } }, method, path, body)).status, 401, `${method} ${path} without a session`);
    }
    for (const [method, path] of open) {
      const reply = await api(manager, method, path);
      assert.equal(reply.status, 200, path);
      const text = reply.data instanceof ArrayBuffer ? new TextDecoder().decode(reply.data) : JSON.stringify(reply.data);
      assert.ok(!text.includes("ข้อความลับ"), path + " does not show what the client wrote");
    }
    for (const [method, path] of own) assert.equal((await api(manager, method, path, method === "GET" ? undefined : { email: "manager@example.com" })).data.error, "owner-only", path);
    assert.ok((await api(manager, "GET", "bookings")).data.bookings.every((b) => !("said" in b)));
    // The coach sees that there is a message, and each look is written down.
    const seen = (await api(staff, "GET", "bookings")).data;
    assert.ok(seen.bookings.find((b) => b.id === id).said && !JSON.stringify(seen).includes("ข้อความลับ"));
    assert.equal((await api(staff, "GET", `bookings/${id}/message`)).data.message, "ข้อความลับ");
    const { activity } = (await api(staff, "GET", "security")).data;
    assert.deepEqual([activity[0].what, activity[0].booking, activity[0].who], ["message", id, "coach@example.com"]);
    assert.ok(!JSON.stringify(activity).includes("ข้อความลับ"));
    assert.ok(activity.some((x) => x.what === "copy" && x.who === "manager@example.com"));
    assert.ok(activity.some((x) => x.what === "refused" && x.who === "someone@example.com"));
    assert.match(new TextDecoder().decode((await api(staff, "GET", `bookings/${id}/copy`)).data), /ข้อความลับ/, "the client's own copy is complete");
    for (const change of ["UPDATE activity SET who='nobody'", "DELETE FROM activity"]) assert.throws(() => sql(change), /the record cannot be/);
  });
  // ---- The coach's calendar ----
  await step("closed times are never offered to clients or accepted, and opened ones are", async () => {
    const [day] = await days();
    const want = { day: day.day, time: day.times[0] };
    const slot = (time, open) => api(staff, "POST", "calendar/slot", { day: want.day, time, open });
    assert.equal((await slot(want.time, false)).status, 200);
    assert.ok(!offered(await days(), want));
    assert.equal((await ask("POST", "/api/bookings", { body: { ...other(), ...want } })).data.error, "taken");
    const state = async (time) => (await api(staff, "GET", "calendar")).data.days.find((d) => d.day === want.day).times.find((x) => x.time === time)?.state;
    assert.equal(await state(want.time), "closed");
    assert.equal((await slot(want.time, true)).status, 200);
    assert.ok(offered(await days(), want));
    assert.equal(await state(want.time), "open");
    assert.equal((await slot("11:00", true)).data.error, "too-close");
    // A whole day off, then one time opened in it by hand.
    const off = await api(staff, "POST", "calendar/off", { first: want.day, last: want.day, note: "พัก" });
    assert.equal(off.status, 200);
    assert.ok(!(await days()).some((d) => d.day === want.day));
    await slot("12:00", true);
    const booked = (await everyone()).filter((b) => b.day === want.day && b.status !== "cancelled");
    if (!booked.length) assert.deepEqual((await days()).find((d) => d.day === want.day).times, ["12:00"]);
    await slot("12:00", false);
    const { data } = await api(staff, "GET", "calendar");
    assert.equal((await api(staff, "DELETE", "calendar/off/" + data.off[0].id)).status, 200);
    assert.ok(offered(await days(), want));
    // Other usual hours.
    const hours = { openDays: data.openDays, times: data.times };
    assert.equal((await api(staff, "POST", "calendar/hours", { ...hours, times: ["10:00", "11:00"] })).data.error, "too-close");
    assert.equal((await api(staff, "POST", "calendar/hours", { ...hours, times: [] })).data.error, "times");
    assert.equal((await api(staff, "POST", "calendar/hours", { openDays: [], times: hours.times })).status, 200);
    assert.deepEqual(await days(), []);
    assert.equal((await api(staff, "POST", "calendar/hours", hours)).status, 200);
    assert.ok(offered(await days(), want));
  });
  // ---- Bookings added by hand ----
  const byHand = (body) => api(staff, "POST", "bookings", { first: "เพิ่ม", last: "เอง", phone: "0899999999", email: "", lang: "th", consent: true, paid: site.price * 100, attempt: crypto.randomUUID(), ...body });
  await step("a booking added by hand is firm at once and never lands on a taken time", async () => {
    const want = await soonest();
    const attempt = crypto.randomUUID();
    assert.equal((await byHand({ ...want, consent: false })).data.error, "consent");
    assert.equal((await byHand({ ...want, paid: -1 })).data.error, "amount");
    const [one, two] = await Promise.all([byHand({ ...want, attempt }), ask("POST", "/api/bookings", { body: { ...other(), ...want } })]);
    assert.deepEqual([one.status, two.status].sort(), [201, 409], "the coach and a client at the same moment");
    const next = one.status === 201 ? want : await soonest();
    if (one.status !== 201) assert.equal((await byHand({ ...next, attempt })).status, 201);
    assert.equal((await byHand({ ...next, attempt })).status, 200, "pressing twice makes one booking");
    const row = await listed(attempt);
    assert.deepEqual([row.status, row.day, row.time, row.paid, row.owed, row.payments.map((p) => p.method)], ["confirmed", next.day, next.time, site.price * 100, 0, ["transfer"]]);
    assert.equal(eventOf(attempt).status, "confirmed");
    assert.ok(!offered(await days(), next));
    assert.equal((await byHand({ ...next, attempt: crypto.randomUUID() })).data.error, "taken");
    // Giving a transfer back is written down only. Nothing is asked of Stripe.
    const before = bank.refunds.size;
    const back = await api(staff, "POST", `bookings/${attempt}/refund`, { amount: 500000, attempt: crypto.randomUUID(), cancel: true });
    assert.deepEqual([back.data.states, bank.refunds.size], [["succeeded"], before]);
    assert.equal((await listed(attempt)).left, site.price * 100 - 500000);
  });
  await step("the coach can add a booking by hand further ahead than clients can book", async () => {
    assert.ok((await api(staff, "GET", "calendar")).data.days.length > 360);
    const far = (await api(staff, "GET", "times")).data.days.at(-1);
    assert.ok(Date.parse(far.day) > Date.now() + (booking.daysAhead + 60) * 864e5, far.day);
    const attempt = crypto.randomUUID();
    assert.equal((await byHand({ day: far.day, time: far.times[0], attempt })).status, 201);
    assert.equal((await api(staff, "DELETE", "bookings/" + attempt)).status, 200);
  });
  if (byStripe) await step("someone added by hand can pay online, by transfer, or some of each", async () => {
    const want = await soonest();
    assert.equal((await byHand({ ...want, paid: 0 })).data.error, "email");
    const { data } = await byHand({ ...want, paid: 0, email: "hand@example.com" });
    let row = await listed(data.id);
    assert.deepEqual([row.paid, row.owed], [0, site.price * 100]);
    const key = row.link.split(".").at(-1);
    const bill = (method, part = "") => ask(method, `/api/bills/${data.id}${part}`, { key });
    assert.deepEqual([(await bill("GET")).status, (await bill("GET")).data.owed], [200, site.price * 100]);
    const first = pageOf((await bill("POST", "/pay")).data.url);
    assert.equal(first.amount_total, site.price * 100);
    const attempt = crypto.randomUUID();
    const got = (amount, n = attempt) => api(staff, "POST", `bookings/${data.id}/paid`, { amount, attempt: n });
    assert.equal((await got(site.price * 100 + 1)).data.error, "amount");
    assert.equal((await got(500000)).status, 200);
    assert.equal(first.status, "expired", "the page for the whole price closes");
    assert.equal((await got(500000)).status, 200);
    assert.equal((await listed(data.id)).paid, 500000, "pressing twice counts once");
    const second = pageOf((await bill("POST", "/pay")).data.url);
    assert.equal(second.amount_total, site.price * 100 - 500000);
    payOn((await bill("POST", "/pay")).data.url, "card");
    assert.equal((await got(100000, crypto.randomUUID())).data.error, "just-paid", "not while the client has just paid online");
    row = await listed(data.id);
    assert.deepEqual([row.paid, row.owed], [site.price * 100, 0]);
    const { payments } = (await bill("GET")).data;
    assert.equal(payments.length, 2);
    assert.equal(payments.filter((p) => p.receipt).length, 1, "a transfer has no bill from Stripe");
    // One refund over both kinds.
    const back = await api(staff, "POST", `bookings/${data.id}/refund`, { amount: site.price * 100, attempt: crypto.randomUUID(), cancel: true });
    assert.deepEqual(back.data.states.sort(), ["pending", "succeeded"]);
    assert.equal((await listed(data.id)).left, 0);
  });
  if (byStripe) await step("a client who registered online and then paid by transfer gets the appointment", async () => {
    const [b, want] = await enrol();
    const page = pageOf((await pay(b)).data.url);
    assert.equal((await api(staff, "POST", `bookings/${b.id}/paid`, { amount: site.price * 100, attempt: crypto.randomUUID() })).status, 200);
    assert.equal(page.status, "expired");
    const row = await listed(b.id);
    assert.deepEqual([row.status, row.day, row.time, row.owed], ["confirmed", want.day, want.time, 0]);
  });
  await step("what a client wrote is erased 30 days after the session, and the booking stays", async () => {
    const [soon, old] = [crypto.randomUUID(), crypto.randomUUID()];
    for (const id of [soon, old]) assert.equal((await byHand({ ...(await soonest()), attempt: id })).status, 201);
    const ago = (n) => new Date(Date.now() + 7 * 3600e3 - n * 864e5).toISOString().slice(0, 10);
    sql(`UPDATE bookings SET message='ลับ', day='${ago(site.keep.messageDays - 1)}' WHERE id='${soon}'; `);
    sql(`UPDATE bookings SET message='ลับ', day='${ago(site.keep.messageDays + 1)}' WHERE id='${old}'`);
    await night();
    assert.equal(sql(`SELECT message FROM bookings WHERE id='${old}'`)[0].message, "");
    assert.equal(sql(`SELECT message FROM bookings WHERE id='${soon}'`)[0].message, "ลับ");
    assert.ok(await listed(old));
  });
  if (!byStripe) await step("the coach sees the slip and confirms, and the event turns firm", async () => {
    const list = (await ask("GET", "/admin/api/bookings", staff)).data;
    assert.equal(list.calendar, true);
    assert.ok(!JSON.stringify(list).includes("key_hash"));
    assert.equal((await ask("GET", `/admin/api/bookings/${a.id}/slip`, staff)).data.byteLength, picture.length);
    const done = await ask("POST", `/admin/api/bookings/${a.id}`, { ...staff, body: { status: "confirmed" } });
    assert.deepEqual(done.data, { ok: true, calendar: true });
    assert.equal(eventOf(a.id).status, "confirmed");
  });
  await step("a change made while Google is down reaches the calendar later", async () => {
    google.down = true;
    assert.equal((await ask("POST", `/admin/api/bookings/${a.id}`, { ...staff, body: { status: "cancelled" } })).data.calendar, false);
    google.down = false;
    assert.ok(eventOf(a.id));
    await fetch(base + "/cdn-cgi/handler/scheduled?cron=0+20+*+*+*");
    await until(() => !eventOf(a.id), "the event is still there");
    assert.ok((await days()).some((d) => d.day === slot.day && d.times.includes(slot.time)), "the time is free again");
  });
  await step("visits are counted without names, shown to the coach, and erased when someone says no", async () => {
    const [me, other_, one, two, three] = Array.from({ length: 5 }, () => crypto.randomUUID());
    const send = (data, method = "POST") => ask(method, "/api/visits", { body: { visitor: me, visit: one, wording: 1, device: "phone", lang: "th", marks: [], ...data } });
    const see = async (days = 30) => (await ask("GET", "/admin/api/visits?days=" + days, staff)).data;
    assert.equal((await send({ from: "facebook", campaign: "new-year", marks: ["see:start", "see:anger", "step:details", "first name", "see:start"] })).status, 200);
    await send({ from: "line", marks: ["booked"] }); // the same visit keeps the source it started with
    await send({ visit: two, site: "google.com" }); // the same person again
    await send({ visitor: other_, visit: three, site: "google.com", device: "computer", marks: ["see:coach"] });
    await send({ visitor: other_, visit: one, marks: ["click:line"] }); // not their visit
    for (const bad of [{ visitor: "me" }, { visit: "' OR 1=1" }, { marks: "booked" }]) assert.equal((await send(bad)).status, 400);
    let page = await see();
    assert.deepEqual([page.people, page.steps, page.daily.map((d) => d.visits)], [2, [2, 1, 1, 1, 1, 1], [3]]);
    assert.deepEqual(page.sources, [{ source: "facebook", people: 1, started: 1, booked: 1 }, { source: "search", people: 1, started: 0, booked: 0 }].sort((a, b) => page.sources.findIndex((s) => s.source === a.source) - page.sources.findIndex((s) => s.source === b.source)));
    assert.deepEqual(page.campaigns, [{ campaign: "new-year", source: "facebook", people: 1, started: 1, booked: 1 }]);
    assert.deepEqual(page.marks.map((m) => m.what).sort(), ["booked", "see:coach", "see:start", "step:details"], "nothing outside the list is kept");
    assert.ok(!JSON.stringify(page).includes(me));
    if (byStripe) assert.ok(page.real.bookings > 0 && page.real.money > 0, "paid bookings come from the booking list");
    assert.equal((await ask("GET", "/admin/api/visits?days=30")).status, 403);
    assert.equal((await ask("GET", "/admin/api/visits?days=9999", staff)).status, 400);
    assert.equal((await send({ marks: undefined, visit: undefined }, "DELETE")).status, 200);
    page = await see();
    assert.deepEqual([page.people, page.marks.map((m) => m.what)], [1, ["see:coach"]]);
    sql(`UPDATE visits SET day='2020-01-01'`);
    await fetch(base + "/cdn-cgi/handler/scheduled?cron=0+20+*+*+*");
    await until(() => sql("SELECT COUNT(*) AS n FROM visits UNION ALL SELECT COUNT(*) FROM marks").every((r) => r.n === 0), "old visits are still there");
  });
  // ---- One page per client, money, emails and website editing ----
  await step("a client's practical note, file and erasing follow the phone number", async () => {
    const who = { first: "โน้ต", last: "ทดสอบ", phone: "+66 81 555 0001" };
    const ids = [];
    for (const [email, phone] of [["one@example.com", who.phone], ["two@example.com", "081-555-0001"]]) {
      const { data } = await byHand({ ...who, phone, email, ...(await soonest()) });
      ids.push(data.id);
    }
    assert.equal((await api(staff, "PUT", "clients", { phone: "0815550001", note: "x".repeat(201) })).data.error, "note");
    assert.equal((await api(staff, "PUT", "clients", { phone: "0800000009", note: "ไม่มีคนนี้" })).status, 404);
    assert.equal((await api(staff, "PUT", "clients", { phone: "+66815550001", note: " จอดรถหน้าตึก " })).status, 200);
    assert.deepEqual((await api(staff, "GET", "clients")).data.notes, [{ phone: "0815550001", note: "จอดรถหน้าตึก" }]);
    const file = async (tail) => new TextDecoder().decode((await api(staff, "GET", `bookings/${ids[0]}/copy${tail}`)).data);
    const [whole, one] = [await file("?all=1"), await file("")];
    assert.ok(whole.includes("จอดรถหน้าตึก") && whole.includes("one@example.com") && whole.includes("two@example.com"));
    assert.ok(!one.includes("two@example.com"), "another email may be another person");
    assert.ok(!JSON.stringify((await api(staff, "GET", "security")).data.activity).includes("จอดรถ"), "the record never repeats the note");
    const month = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 7);
    const total = async () => (await api(staff, "GET", "money?month=" + month)).data.months.find((m) => m.month === month);
    const before = await total();
    assert.equal((await api(staff, "DELETE", "clients", { phone: "0815550001" })).status, 200);
    for (const id of ids) assert.ok(!(await listed(id)) && !eventOf(id));
    assert.deepEqual((await api(staff, "GET", "clients")).data.notes, [], "the note goes with the person");
    assert.deepEqual(await total(), before, "the month's sums stay right");
    const kept = sql("SELECT * FROM kept_money");
    assert.ok(kept.length && !/โน้ต|0815550001|example\.com/.test(JSON.stringify(kept)), "only sums are kept");
  });
  await step("money by month adds up, and the accountant's file is safe to open", async () => {
    const month = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 7);
    const { data } = await byHand({ ...(await soonest()), first: "=HYPERLINK(1)", last: 'A "B", C', phone: "0815550002" });
    await api(staff, "POST", `bookings/${data.id}/refund`, { amount: 100000, attempt: crypto.randomUUID() });
    const { rows, kept, months } = (await api(staff, "GET", "money?month=" + month)).data;
    const sum = (kind) => [...rows, ...kept].filter((r) => r.kind === kind).reduce((n, r) => n + r.amount, 0);
    const now = months.find((m) => m.month === month);
    assert.deepEqual([now.received, now.returned], [sum("in"), sum("back")]);
    const mine = rows.filter((r) => r.booking === data.id).map((r) => [r.kind, r.amount, r.method]);
    assert.deepEqual(mine, [["in", site.price * 100, "transfer"], ["back", 100000, "transfer"]]);
    if (!byStripe) assert.ok(rows.some((r) => r.method === "slip") || !(await everyone()).some((b) => b.slip && b.status === "confirmed"));
    const file = await api(staff, "GET", `money/file?from=${month}&to=${month}`);
    const text = new TextDecoder("utf-8", { ignoreBOM: true }).decode(file.data);
    assert.ok(text.startsWith("\ufeff") && text.includes(`"'=HYPERLINK(1) A ""B"", C"`) && text.includes("-1000,"));
    const lines = text.trim().split("\r\n").length - 1;
    assert.equal(lines, rows.length + kept.length);
    assert.equal((await api(staff, "GET", "money/file?from=2026-13&to=2026-14")).data.error, "month");
    assert.equal((await ask("GET", "/admin/api/money")).status, 403);
    assert.ok((await api(staff, "GET", "security")).data.activity.some((x) => x.what === "money-file"));
  });
  await step("the day before, one email goes out, once for each appointment, and it can be turned off", async () => {
    const morning = () => fetch(base + "/cdn-cgi/handler/scheduled?cron=0+2+*+*+*");
    const mails = () => (output.match(/"message":"reminded"[^\n]*/g) ?? []).length;
    const day = (n) => new Date(Date.now() + 7 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
    const { data } = await byHand({ ...(await soonest()), first: "พรุ่งนี้", phone: "0815550003", email: "tomorrow@example.com", paid: byStripe ? 500000 : site.price * 100 });
    const { data: none } = await byHand({ ...(await soonest()), phone: "0815550004", ...(byStripe && { email: "none@example.com" }) });
    sql(`UPDATE bookings SET day='${day(9)}', time=substr(id,1,5) WHERE day='${day(1)}'`);
    sql(`UPDATE bookings SET day='${day(1)}', time='23:30' WHERE id='${data.id}'`);
    sql(`UPDATE bookings SET day='${day(1)}', time='19:00', email='' WHERE id='${none.id}'`);
    const seen = async (id) => sql(`SELECT nudged, reminded FROM bookings WHERE id='${id}'`)[0];
    assert.equal((await api(staff, "PUT", "emails", { soon: false, balance: false })).status, 200);
    await morning();
    assert.equal((await seen(data.id)).nudged, null, "turned off");
    assert.equal((await api(staff, "PUT", "emails", { soon: true, balance: true })).status, 200);
    const start = mails();
    await morning();
    assert.equal((await seen(data.id)).nudged, `${day(1)} 23:30`, output.slice(-1500));
    assert.equal((await seen(none.id)).nudged, null, "nobody without an email");
    const after = mails();
    assert.ok(after > start);
    await morning();
    assert.equal(mails(), after, "never twice");
    if (byStripe) assert.ok((await seen(data.id)).reminded > 0, "one email for both the day and the money");
    sql(`UPDATE bookings SET time='22:00' WHERE id='${data.id}'`);
    await morning();
    assert.equal((await seen(data.id)).nudged, `${day(1)} 22:00`, "a new time gets a new email");
    const { data: about } = await api(staff, "GET", "emails");
    assert.equal(about.ready, true);
    assert.ok(about.samples.th.soon.text.includes("พรุ่งนี้") && about.samples.en.balance.text.includes("10,900 THB"));
    assert.equal((await api(staff, "POST", "emails/sample", { kind: "soon", lang: "en" })).status, 200);
    assert.equal((await api(staff, "PUT", "emails", { soon: "yes", balance: true })).data.error, "emails");
    for (const id of [data.id, none.id]) await api(staff, "DELETE", "bookings/" + id);
  });
  await step("website editing: a new price reaches every page, and bookings already made keep theirs", async () => {
    const page = async (path) => new TextDecoder().decode((await ask("GET", path)).data);
    const original = await page("/");
    const { data: before } = await api(staff, "GET", "site");
    assert.equal(before.version, 0);
    assert.ok(before.form.faq.length >= 10);
    const [old] = await enrol();
    const evil = `<img src=x onerror="alert(1)">{{price}}</script>$&`;
    const form = structuredClone(before.form);
    Object.assign(form, { price: 17500, deposit: { on: true, amount: 6000 } });
    Object.assign(form.contact, { line: "@gentleaura", phone: "081 234 5678", instagram: "instagram.com/gentle.aura/", address: { th: "กรุงเทพฯ <b>", en: "Bangkok" } });
    form.faq = [{ q: { th: "ราคาเท่าไร " + evil, en: "How much " + evil }, a: { th: "ราคา {price}", en: "It is {price}" } }, ...form.faq.slice(1)];
    const put = (base, f) => api(staff, "PUT", "site", { base, form: f });
    for (const [change, code] of [[{ price: 0 }, "price-number"], [{ deposit: { on: true, amount: 17500 } }, "deposit-number"], [{ contact: { ...form.contact, facebook: "javascript:alert(1)" } }, "contact-facebook"], [{ contact: { ...form.contact, line: '@a"b' } }, "contact-line"], [{ faq: [] }, "faq"], [{ certificates: [{ short: "x", picture: "../secret" }] }, "certificates"]])
      assert.equal((await put(0, { ...form, ...change })).data.error, code);
    assert.equal((await put(0, form)).status, 200);
    assert.equal((await put(0, form)).data.error, "newer", "two people never undo each other");
    for (const path of ["/", "/en/", "/terms", "/en/terms", "/privacy", ...(byStripe ? ["/bill"] : [])]) {
      const reply = await ask("GET", path, { headers: { "If-None-Match": '"old"' } });
      const html = new TextDecoder().decode(reply.data);
      assert.equal(reply.status, 200);
      assert.match(reply.headers.get("Content-Security-Policy") ?? "", /default-src 'none'/, path);
      assert.ok(!/\{\{|data-en=/.test(html), "all filled in: " + path);
      assert.ok(!html.includes("15,900"), "no old price: " + path);
      assert.ok(!html.includes("<img src=x") && !html.includes("กรุงเทพฯ <b>"), "typed text stays text: " + path);
    }
    const [th, en] = [await page("/"), await page("/en/")];
    assert.ok(th.includes("17,500 บาท") && th.includes("ราคา 17,500 บาท") && en.includes("It is 17,500 THB") && th.includes('data-offer="17500/' + (byStripe ? 6000 : 0)) && th.includes("https://www.instagram.com/gentle.aura/".replace("www.", "")));
    // The copy of the facts for search engines, which only a site with an address has.
    const { graph } = pieces({ ...site, url: "https://aura.example", ...(await api(staff, "GET", "site")).data.form, coach: { certificates: [] }, reviews: [] }, "en", { icons: ["", "", "", ""], pictures: {} });
    const inside = graph.slice(graph.indexOf(">") + 1, graph.lastIndexOf("</script>"));
    assert.ok(!inside.includes("<"), "nothing typed can end the script");
    const facts = JSON.parse(inside)["@graph"];
    assert.equal(facts.find((x) => x["@type"] === "Service").offers.price, "17500");
    assert.ok(facts.find((x) => x["@type"] === "FAQPage").mainEntity[0].name.startsWith('How much <img src=x onerror="alert(1)">'));
    assert.ok((await page("/terms")).includes("17,500"));
    // The server charges the new price, and someone who saw the old one is told first.
    assert.equal((await ask("POST", "/api/bookings", { body: { ...other(), ...(await soonest()), offer: "15900/5000" } })).data.error, "price");
    const [fresh] = await enrol({ ...other(), offer: "17500/" + (byStripe ? 6000 : 0) });
    assert.equal((await listed(fresh.id)).total, 1750000);
    assert.equal((await listed(old.id)).total, site.price * 100);
    if (byStripe) {
      assert.equal(pageOf((await pay(old, "deposit")).data.url).amount_total, 500000, "the deposit they were offered");
      assert.equal(pageOf((await pay(fresh, "deposit")).data.url).amount_total, 600000);
    }
    // Earlier versions.
    assert.equal((await api(staff, "POST", "site/restore", { base: 1, id: 0 })).status, 200);
    assert.equal(await page("/"), original, "the starting page is back exactly");
    const { data: now } = await api(staff, "GET", "site");
    assert.deepEqual([now.version, now.form.price, now.versions.map((v) => [v.id, v.restored, v.form.price])], [2, site.price, [[2, 0, site.price], [1, null, 17500]]]);
    assert.equal((await ask("GET", "/live/start.json")).status, 404, "the server's own copies are not public");
    assert.ok(!(await api(staff, "GET", "security")).data.activity.some((x) => JSON.stringify(x).includes("onerror")));
    for (const b of [old, fresh]) await api(staff, "DELETE", "bookings/" + b.id);
  });
  await step("a review shows only with the client's permission, and is gone at once when taken back", async () => {
    const photo = new Uint8Array(await sharp({ create: { width: 40, height: 60, channels: 3, background: "#abc" } }).jpeg().toBuffer());
    const page = async () => new TextDecoder().decode((await ask("GET", "/")).data);
    const post = (kind, body) => ask("POST", "/admin/api/site/pictures/" + kind, { ...staff, body });
    assert.equal((await post("review", picture)).data.error, "picture-type", "not a real picture");
    const { data } = await post("review", photo);
    const open = () => ask("GET", "/pictures/" + data.id);
    const set = (body) => api(staff, "POST", "site/reviews/" + data.id, body);
    assert.equal((await open()).status, 404);
    assert.equal((await set({ shown: true })).data.error, "permission");
    assert.equal((await set({ allowed: "2999-01-01", how: "line", shown: true })).data.error, "permission");
    assert.equal((await set({ allowed: "2026-12-01", how: "line", shown: true })).status, 200);
    assert.ok((await page()).includes("/pictures/" + data.id));
    const shown = await open();
    assert.deepEqual([shown.status, shown.headers.get("Content-Type"), shown.data.byteLength], [200, "image/jpeg", photo.byteLength]);
    assert.equal((await set({ shown: false })).status, 200);
    assert.ok(!(await page()).includes(data.id));
    assert.equal((await open()).status, 404);
    assert.equal((await api(staff, "DELETE", "site/reviews/" + data.id)).status, 200);
    assert.equal((await ask("GET", "/admin/api/site/pictures/" + data.id, staff)).status, 404);
    // Certificates belong to a version of the site.
    const { data: paper } = await post("certificate", photo);
    const { version, form } = (await api(staff, "GET", "site")).data;
    const more = { ...form, certificates: [...form.certificates, { title: "New Paper", by: "An Academy", year: 2026, picture: paper.id }] };
    assert.equal((await api(staff, "PUT", "site", { base: version, form: more })).status, 200);
    assert.ok((await page()).includes("/pictures/" + paper.id));
    assert.equal((await api(staff, "POST", "site/restore", { base: version + 1, id: 0 })).status, 200);
  });
  await step("deleting a person removes the record, the slip and the event", async () => {
    const { data } = await ask("GET", "/admin/api/bookings", staff);
    const row = data.bookings.find((b) => b.day && b.status === (byStripe ? "confirmed" : "booked"));
    assert.ok(eventOf(row.id));
    assert.equal((await ask("DELETE", `/admin/api/bookings/${row.id}`, staff)).status, 200);
    assert.ok(!eventOf(row.id));
    assert.equal((await ask("GET", `/admin/api/bookings/${row.id}/slip`, staff)).status, 404);
  });
  await step("old records are erased at night", async () => {
    const p = await ready();
    const ago = (n) => new Date(Date.now() - n * 864e5).toISOString();
    sql(`UPDATE bookings SET created_at='${ago(site.keep.unfinishedDays + 5)}'`);
    const [unpaid] = await enrol();
    sql(`UPDATE bookings SET created_at='${ago(site.keep.unfinishedDays + 5)}' WHERE id='${unpaid.id}'`);
    await night();
    assert.ok(await listed(p.id), "someone who has paid is not forgotten after a month");
    assert.ok(!(await listed(unpaid.id)));
    sql(`UPDATE bookings SET created_at='2020-01-01T00:00:00Z', day=CASE WHEN day IS NULL THEN NULL ELSE '2020-01-01' END, time=id, synced=status`);
    await night();
    assert.equal((await ask("GET", "/admin/api/bookings", staff)).data.bookings.length, 0);
  });
  await step("too many tries in a minute are stopped", async () => {
    const answers = [];
    for (let i = 0; i < 25; i++) answers.push((await ask("POST", "/api/bookings", { body: {} })).status);
    assert.ok(answers.includes(429));
  });
} finally {
  if (process.env.KEEP) {
    console.log("server kept at " + base);
    await new Promise(() => {});
  }
  process.kill(-server.pid);
  mock.close();
  await rm(work, { recursive: true, force: true });
}
if (failed) console.log("\n" + output.slice(-3000));
console.log(byStripe ? "(paying through Stripe)" : "(paying by slip)");
console.log(failed ? `\n${failed} failed` : "\nAll passed");
process.exit(failed ? 1 : 0);
