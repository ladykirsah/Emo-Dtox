import { importPKCS8, SignJWT } from "jose";

// The coach's Google Calendar. A Google "service account" signs in for the site, and the coach
// shares one calendar with it. Nothing else in the coach's Google account can be reached.
const minutes = (time) => +time.slice(0, 2) * 60 + +time.slice(3);
export const span = (day, time, length) => {
  const start = Date.parse(`${day}T${time}:00+07:00`);
  return [start, start + length * 60e3];
};

// Keeps the times that leave the wanted gap on both sides of everything already in the calendar.
export function outsideBusy(days, busy, { length, gap }) {
  const blocks = busy.map(({ start, end }) => [Date.parse(start) - gap * 60e3, Date.parse(end) + gap * 60e3]);
  return days
    .map(({ day, times }) => ({
      day,
      times: times.filter((time) => {
        const [start, end] = span(day, time, length);
        return !blocks.some(([from, to]) => from < end && to > start);
      }),
    }))
    .filter(({ times }) => times.length);
}

// True when the fixed start times themselves leave room for a session and a gap.
export const roomy = ({ times, length, gap }) => times.every((t, i) => !i || minutes(t) - minutes(times[i - 1]) >= length + gap);

let pass = { until: 0 };
async function token(env) {
  if (Date.now() < pass.until) return pass.token;
  const account = JSON.parse(env.GOOGLE_ACCOUNT);
  const assertion = await new SignJWT({ scope: "https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.freebusy" })
    .setProtectedHeader({ alg: "RS256" })
    .setIssuer(account.client_email)
    .setAudience("https://oauth2.googleapis.com/token")
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(await importPKCS8(account.private_key, "RS256"));
  const reply = await fetch(env.GOOGLE_TOKEN_URL || "https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
    signal: AbortSignal.timeout(8000),
  });
  if (!reply.ok) throw new Error("google sign-in " + reply.status);
  const { access_token, expires_in } = await reply.json();
  pass = { token: access_token, until: Date.now() + (expires_in - 120) * 1000 };
  return access_token;
}

async function call(env, method, path, data) {
  const reply = await fetch((env.GOOGLE_CALENDAR_URL || "https://www.googleapis.com/calendar/v3") + path, {
    method,
    headers: { Authorization: "Bearer " + (await token(env)), "Content-Type": "application/json" },
    body: data && JSON.stringify(data),
    signal: AbortSignal.timeout(8000),
  });
  return reply;
}
const events = (env, id = "") => `/calendars/${encodeURIComponent(env.CALENDAR_ID)}/events${id && "/" + id}`;

export const connected = (env) => !!(env.GOOGLE_ACCOUNT && env.CALENDAR_ID);

// Google answers for a limited stretch of time, so a long one is asked in parts.
const PART = 45 * 864e5;
export async function busy(env, from, to) {
  await token(env); // once, before the parts go out together
  const parts = [];
  for (let at = from; at < to; at += PART) parts.push(busyPart(env, at, Math.min(at + PART, to)));
  return (await Promise.all(parts)).flat();
}
async function busyPart(env, from, to) {
  const reply = await call(env, "POST", "/freeBusy", { timeMin: new Date(from).toISOString(), timeMax: new Date(to).toISOString(), items: [{ id: env.CALENDAR_ID }] });
  if (!reply.ok) throw new Error("google busy times " + reply.status);
  const calendar = (await reply.json()).calendars?.[env.CALENDAR_ID];
  if (!calendar || calendar.errors?.length) throw new Error("google cannot see the calendar");
  return calendar.busy;
}

// One event per booking. Its id comes from the booking, so sending it twice never makes two.
export async function putEvent(env, row, length, origin) {
  const [start, end] = span(row.day, row.time, length);
  const id = row.id.replaceAll("-", "");
  const sure = row.status === "confirmed";
  const event = {
    summary: `${sure ? "Gentle Aura" : "รอตรวจสลิป: Gentle Aura"} (${row.first})`,
    description: `${sure ? "ยืนยันแล้ว" : "ยังไม่ยืนยัน"} ดูรายละเอียดที่ ${origin}/admin/`,
    start: { dateTime: new Date(start).toISOString(), timeZone: "Asia/Bangkok" },
    end: { dateTime: new Date(end).toISOString(), timeZone: "Asia/Bangkok" },
    status: sure ? "confirmed" : "tentative",
    transparency: "opaque",
    visibility: "private",
  };
  let reply = await call(env, "POST", events(env), { id, ...event });
  if (reply.status === 409) reply = await call(env, "PATCH", events(env, id), event);
  if (!reply.ok) throw new Error("google event " + reply.status);
}

export async function dropEvent(env, row) {
  const reply = await call(env, "DELETE", events(env, row.id.replaceAll("-", "")));
  if (!reply.ok && reply.status !== 404 && reply.status !== 410) throw new Error("google delete " + reply.status);
}
