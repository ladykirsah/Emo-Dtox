import site from "../../site.json";
import { AHEAD, body, json, Refused } from "../bookings.js";
import { busy, connected, outsideBusy, roomy } from "../calendar.js";
import { workingTimes } from "../hours.js";
import { bangkokDay, clash, openTimes, plannedTimes } from "../times.js";
import { write } from "./record.js";

const SHOWN = AHEAD.daysAhead;
const isDay = (d) => typeof d === "string" && /^\d{4}-\d\d-\d\d$/.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d);
const isTime = (t) => typeof t === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);

const appointments = async (env, first, last) =>
  (await env.DB.prepare("SELECT id, day, time, first, last, status FROM bookings WHERE day BETWEEN ? AND ? AND status<>'cancelled' AND (status<>'started' OR hold>=?)").bind(first, last, Date.now()).all()).results;

// Every day with every start time, and why each one is open or not.
async function look(env) {
  const now = Date.now();
  const rules = { ...(await workingTimes(env)), noticeDays: 0, daysAhead: SHOWN };
  const [from, to] = [bangkokDay(now), bangkokDay(now, SHOWN)];
  const booked = await appointments(env, from, to);
  let open = openTimes(rules, now, booked);
  let google = null; // null when it is not used, false when it cannot be read
  if (site.booking.googleCalendar) {
    try {
      if (!connected(env)) throw new Error("calendar is not connected");
      open = outsideBusy(open, await busy(env, now, now + (SHOWN + 2) * 864e5), site.booking);
      google = true;
    } catch (error) {
      console.error(JSON.stringify({ message: "calendar not read", error: String(error) }));
      google = false;
    }
  }
  const days = [];
  for (let i = 0; i <= SHOWN; i++) {
    const day = bangkokDay(now, i);
    const planned = plannedTimes(rules, day);
    const here = booked.filter((b) => b.day === day);
    const free = open.find((d) => d.day === day)?.times ?? [];
    const closed = rules.slots.filter((s) => s.day === day && !s.open).map((s) => s.time);
    const times = [...new Set([...rules.times, ...planned, ...closed, ...here.map((b) => b.time)])].sort().map((time) => {
      const who = here.find((b) => b.time === time);
      if (who) return { time, state: who.status === "started" ? "held" : "booked", booking: who.id, first: who.first, last: who.last };
      if (Date.parse(`${day}T${time}:00+07:00`) <= now) return { time, state: "past" };
      if (free.includes(time)) return { time, state: "open" };
      return { time, state: planned.includes(time) ? "busy" : "closed" };
    });
    days.push({ day, off: rules.off.find((o) => o.first <= day && day <= o.last)?.id ?? null, times });
  }
  const { openDays, times, off, length, gap } = rules;
  return { openDays, times, off, length, gap, clients: { notice: site.booking.noticeDays, ahead: site.booking.daysAhead }, google, days };
}

export async function calendar(request, env, me, path) {
  const { method } = request;
  if (method === "GET" && !path) return json(await look(env));
  if (method === "POST" && path === "hours") {
    const data = await body(request);
    const openDays = Array.isArray(data.openDays) ? [...new Set(data.openDays)].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort() : [];
    const times = Array.isArray(data.times) ? [...new Set(data.times)].sort() : [];
    if (!times.length || times.length > 8 || !times.every(isTime)) throw new Refused(400, "times");
    if (!roomy({ ...site.booking, times })) throw new Refused(400, "too-close");
    await env.DB.prepare("INSERT INTO settings (name, value) VALUES ('hours', ?) ON CONFLICT (name) DO UPDATE SET value=excluded.value").bind(JSON.stringify({ openDays, times })).run();
    await write(env, me.email, "hours", null, { openDays, times });
    return json({ ok: true });
  }
  if (method === "POST" && path === "slot") {
    const { day, time, open } = await body(request);
    if (!isDay(day) || !isTime(time) || typeof open !== "boolean" || day < bangkokDay(Date.now())) throw new Refused(400, "slot");
    const rules = await workingTimes(env);
    const booked = await appointments(env, day, day);
    if (open && [...plannedTimes(rules, day).filter((t) => t !== time), ...booked.map((b) => b.time)].some((t) => clash(t, time, rules))) throw new Refused(400, "too-close");
    if (!open && booked.some((b) => b.time === time)) throw new Refused(409, "taken");
    // Back to what the usual hours say anyway: then nothing needs to be remembered.
    const usual = plannedTimes({ ...rules, slots: [] }, day).includes(time);
    await (usual === open ? env.DB.prepare("DELETE FROM slots WHERE day=? AND time=?").bind(day, time) : env.DB.prepare("INSERT INTO slots (day, time, open) VALUES (?,?,?) ON CONFLICT (day, time) DO UPDATE SET open=excluded.open").bind(day, time, +open)).run();
    await write(env, me.email, open ? "slot-open" : "slot-close", null, `${day} ${time}`);
    return json({ ok: true });
  }
  if (method === "POST" && path === "off") {
    const { first, last, note = "" } = await body(request);
    if (!isDay(first) || !isDay(last) || last < first || last < bangkokDay(Date.now()) || Date.parse(last) - Date.parse(first) > 366 * 864e5) throw new Refused(400, "days");
    if (typeof note !== "string" || note.length > 80) throw new Refused(400, "note");
    await env.DB.prepare("INSERT INTO days_off (id, first, last, note) VALUES (?,?,?,?)").bind(crypto.randomUUID(), first, last, note.trim()).run();
    await write(env, me.email, "off", null, `${first} ${last}`);
    // Appointments already made are never cancelled by this, so say how many there are.
    return json({ ok: true, booked: (await appointments(env, first, last)).length });
  }
  const [, id] = path?.match(/^off\/([\w-]{36})$/) ?? [];
  if (method === "DELETE" && id) {
    const row = await env.DB.prepare("DELETE FROM days_off WHERE id=? RETURNING first, last").bind(id).first();
    if (!row) throw new Refused(404, "not-found");
    await write(env, me.email, "off-end", null, `${row.first} ${row.last}`);
    return json({ ok: true });
  }
  throw new Refused(405, "method");
}
