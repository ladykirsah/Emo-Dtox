// Runs the real server on this machine with a pretend Google and a pretend sign-in, then books sessions.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import http from "node:http";
import { tmpdir } from "node:os";
import { exportJWK, exportPKCS8, generateKeyPair, SignJWT } from "jose";
import { openTimes } from "../worker/times.js";
import { outsideBusy, roomy } from "../worker/calendar.js";

const site = JSON.parse(await readFile("site.json", "utf8"));
const { booking } = site;
const PORT = 8799;
const base = `http://127.0.0.1:${PORT}`;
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
}

// ---- Pretend Google and pretend Cloudflare Access ----
const access = await generateKeyPair("RS256", { extractable: true });
const google = { busy: [], events: new Map(), down: false, blind: false };
const mock = http.createServer(async (request, reply) => {
  let text = "";
  for await (const part of request) text += part;
  const send = (data, status = 200) => reply.writeHead(status, { "Content-Type": "application/json" }).end(status === 204 ? undefined : JSON.stringify(data));
  if (request.url === "/cdn-cgi/access/certs") return send({ keys: [{ ...(await exportJWK(access.publicKey)), alg: "RS256", kid: "1" }] });
  if (google.down) return send({}, 503);
  if (request.url === "/token") return send(text.includes("assertion=ey") ? { access_token: "t", expires_in: 3600 } : {}, text.includes("assertion=ey") ? 200 : 400);
  if (request.headers.authorization !== "Bearer t") return send({}, 401);
  if (request.url === "/freeBusy") {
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
const { privateKey } = await generateKeyPair("RS256", { extractable: true });
const vars = {
  GOOGLE_ACCOUNT: JSON.stringify({ client_email: "site@example.com", private_key: await exportPKCS8(privateKey) }),
  CALENDAR_ID: "coach@example.com",
  GOOGLE_TOKEN_URL: mockUrl + "/token",
  GOOGLE_CALENDAR_URL: mockUrl,
  TEAM_DOMAIN: mockUrl,
  POLICY_AUD: "test",
};
await writeFile(work + "/vars", Object.entries(vars).map(([k, v]) => `${k}='${v}'`).join("\n"));
const options = { env: { ...process.env, WRANGLER_SEND_METRICS: "false", CI: "1" } };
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

const ask = async (method, path, { body, key, headers = {}, origin = base } = {}) => {
  const file = body instanceof Uint8Array;
  const reply = await fetch(base + path, {
    method,
    redirect: "manual",
    headers: { ...(origin && { Origin: origin }), ...(key && { "X-Booking-Key": key }), ...(body && !file && { "Content-Type": "application/json" }), ...headers },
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
const eventOf = (id) => google.events.get(id.replaceAll("-", ""));
let failed = 0;
const step = async (name, run) => {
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
  const pass = await new SignJWT({ email: "coach@example.com" }).setProtectedHeader({ alg: "RS256", kid: "1" }).setIssuer(mockUrl).setAudience("test").setExpirationTime("1h").sign(access.privateKey);
  const staff = { headers: { "Cf-Access-Jwt-Assertion": pass } };
  const ready = async () => {
    const { data } = await ask("POST", "/api/bookings", { body: person });
    assert.ok(data.id, "register: " + JSON.stringify(data));
    assert.equal((await ask("PUT", `/api/bookings/${data.id}/slip`, { body: picture, key: data.key })).status, 200);
    return data;
  };
  const days = async () => (await ask("GET", "/api/times")).data.days;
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
  await step("register, slip, time: saved, and in the calendar as not yet confirmed", async () => {
    a = (await ask("POST", "/api/bookings", { body: person })).data;
    [slot] = (await days()).map((d) => ({ day: d.day, time: d.times[0] }));
    assert.equal((await ask("POST", `/api/bookings/${a.id}/time`, { body: slot, key: a.key })).data.error, "no-slip");
    assert.equal((await ask("PUT", `/api/bookings/${a.id}/slip`, { body: new TextEncoder().encode("<svg onload=alert(1)>"), key: a.key })).data.error, "slip-type");
    assert.equal((await ask("PUT", `/api/bookings/${a.id}/slip`, { body: picture, key: "wrong" })).status, 404);
    assert.equal((await ask("PUT", `/api/bookings/${a.id}/slip`, { body: picture, key: a.key })).status, 200);
    assert.equal((await ask("POST", `/api/bookings/${a.id}/time`, { body: slot, key: a.key })).status, 200);
    await until(() => eventOf(a.id), "no event was made");
    assert.equal(eventOf(a.id).status, "tentative");
    assert.equal(Date.parse(eventOf(a.id).end.dateTime) - Date.parse(eventOf(a.id).start.dateTime), booking.length * 60e3);
    assert.equal(eventOf(a.id).start.dateTime, new Date(`${slot.day}T${slot.time}:00+07:00`).toISOString());
    assert.ok(!JSON.stringify(eventOf(a.id)).includes("081"), "no phone number in the calendar");
  });
  await step("two people cannot take the same time", async () => {
    const [b, c] = [await ready(), await ready()];
    const [day] = await days();
    const want = { day: day.day, time: day.times[0] };
    assert.notDeepEqual(want, slot);
    const answers = await Promise.all([b, c].map(({ id, key }) => ask("POST", `/api/bookings/${id}/time`, { body: want, key })));
    assert.deepEqual(answers.map((r) => r.status).sort(), [200, 409]);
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
  await step("the booking list is closed without a sign-in", async () => {
    for (const path of ["/admin", "/admin/", "/admin/index.html", "/admin/api/bookings", `/admin/api/bookings/${a.id}/slip`]) assert.equal((await ask("GET", path)).status, 403, path);
    const wrong = await new SignJWT({}).setProtectedHeader({ alg: "RS256", kid: "1" }).setIssuer(mockUrl).setAudience("other").setExpirationTime("1h").sign(access.privateKey);
    assert.equal((await ask("GET", "/admin/api/bookings", { headers: { "Cf-Access-Jwt-Assertion": wrong } })).status, 403);
  });
  await step("the coach sees the slip and confirms, and the event turns firm", async () => {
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
  await step("deleting a person removes the record, the slip and the event", async () => {
    const { data } = await ask("GET", "/admin/api/bookings", staff);
    const row = data.bookings.find((b) => b.status === "booked");
    assert.ok(eventOf(row.id));
    assert.equal((await ask("DELETE", `/admin/api/bookings/${row.id}`, staff)).status, 200);
    assert.ok(!eventOf(row.id));
    assert.equal((await ask("GET", `/admin/api/bookings/${row.id}/slip`, staff)).status, 404);
  });
  await step("old records are erased at night", async () => {
    sql(`UPDATE bookings SET created_at='2020-01-01T00:00:00Z' WHERE status='paid'; UPDATE bookings SET day='2020-01-01', synced=status WHERE id='${a.id}'`);
    await fetch(base + "/cdn-cgi/handler/scheduled?cron=0+20+*+*+*");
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
console.log(failed ? `\n${failed} failed` : "\nAll passed");
process.exit(failed ? 1 : 0);
