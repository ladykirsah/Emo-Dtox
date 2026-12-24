import { createRemoteJWKSet, jwtVerify } from "jose";
import { hash, note, Refused } from "../bookings.js";
import { write } from "./record.js";

// Two doors. Cloudflare Access asks for the email code and the second step. Behind it, this file keeps the
// back office's own sessions, which end by themselves and can be ended from any other device.
export const IDLE = 30 * 60e3; // signed out after this long without use
const LONGEST = 12 * 3600e3; // and always after this long
const COOKIE = "__Host-desk";
const DEVICE = "__Host-desk-device";

const cookie = (request, name) => request.headers.get("Cookie")?.match(new RegExp(`(?:^|;\\s*)${name}=([\\w-]{36,80})(?:;|$)`))?.[1];
const baked = (name, value, seconds) => `${name}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${seconds}`;
export const forgetMe = baked(COOKIE, "", 0);
// Access signs the person out and asks for a new sign-in on the way back.
export const outside = (origin) => "/cdn-cgi/access/logout?returnTo=" + encodeURIComponent(origin + "/admin/");
export const owners = (env) => (env.OWNERS ?? "").toLowerCase().split(",").map((e) => e.trim()).filter(Boolean);

let keys;
async function identity(request, env) {
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!env.TEAM_DOMAIN || !env.POLICY_AUD || !token) throw new Refused(403, "sign-in");
  keys ??= createRemoteJWKSet(new URL(env.TEAM_DOMAIN + "/cdn-cgi/access/certs"));
  try {
    const { payload } = await jwtVerify(token, keys, { issuer: env.TEAM_DOMAIN, audience: env.POLICY_AUD, algorithms: ["RS256"], requiredClaims: ["iat", "exp"] });
    if (typeof payload.email === "string" && payload.email) return { email: payload.email.toLowerCase(), at: payload.iat * 1000, signIn: await hash(token) };
  } catch {}
  throw new Refused(403, "sign-in");
}

function nameOf(agent = "") {
  const has = (word) => agent.includes(word);
  const device = has("iPhone") ? "iPhone" : has("iPad") ? "iPad" : has("Android") ? "Android" : has("Windows") ? "Windows" : has("Macintosh") ? "Mac" : has("Linux") ? "Linux" : "?";
  const browser = has("Line/") ? "LINE" : has("Edg") ? "Edge" : has("Firefox") || has("FxiOS") ? "Firefox" : has("Chrome") || has("CriOS") ? "Chrome" : has("Safari") ? "Safari" : "?";
  return `${device}, ${browser}`;
}

// Says who is asking. Opening a page may start a session; anything else needs one that is still alive.
// `quiet` looks without counting as use, so that a page left open does not keep itself signed in.
export async function enter(request, env, ctx, { page = false, quiet = false } = {}) {
  const { email, at, signIn } = await identity(request, env);
  const now = Date.now();
  const known = await env.DB.prepare("SELECT role, out_at FROM people WHERE email=?").bind(email).first();
  const role = owners(env).includes(email) ? "owner" : known?.role;
  if (!role || role === "none") {
    if (page) await write(env, email, "refused");
    throw new Refused(403, "not-invited");
  }
  const key = cookie(request, COOKIE);
  const mine = key && (await env.DB.prepare("SELECT * FROM sessions WHERE key_hash=? AND email=?").bind(await hash(key), email).first());
  if (mine && !mine.ended && mine.ends > now && mine.seen + IDLE > now) {
    if (!quiet && now - mine.seen > 15e3) {
      await env.DB.prepare("UPDATE sessions SET seen=? WHERE id=? AND ended IS NULL").bind(now, mine.id).run();
      mine.seen = now;
    }
    return { email, role, session: mine };
  }
  if (!page) throw new Refused(401, "ended");

  // One Access sign-in starts one session. When that has ended, only signing in again opens the door.
  const [id, fresh] = [crypto.randomUUID(), crypto.randomUUID() + crypto.randomUUID()];
  const device = cookie(request, DEVICE) ?? crypto.randomUUID();
  const session = { id, email, device: await hash(device), name: nameOf(request.headers.get("User-Agent") ?? ""), place: [request.cf?.city, request.cf?.country].filter(Boolean).join(", ") || null, created: now, seen: now, ends: now + LONGEST };
  const familiar = await env.DB.prepare("SELECT 1 FROM sessions WHERE email=? AND device=?").bind(email, session.device).first();
  const made =
    at > (known?.out_at ?? 0) &&
    (await env.DB.prepare("INSERT INTO sessions (id, key_hash, sign_in, email, device, name, place, created, seen, ends) VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING").bind(id, await hash(fresh), signIn, email, session.device, session.name, session.place, now, now, session.ends).run()).meta.changes;
  if (!made) throw new Refused(401, "ended");
  await write(env, email, familiar ? "in" : "in-new", null, [session.name, session.place].filter(Boolean).join(", "));
  if (!familiar) ctx.waitUntil(note(env, "มีการเข้าหลังบ้านจากเครื่องใหม่", `${email} เข้าหลังบ้าน Gentle Aura จากเครื่องใหม่: ${session.name}${session.place ? ` (${session.place})` : ""}\n\nถ้าไม่ใช่คุณหรือคนที่คุณรู้จัก เปิดหน้า "ความปลอดภัย" แล้วกดออกจากระบบทุกเครื่อง: ${new URL(request.url).origin}/admin/#settings`));
  return { email, role, session, cookies: [baked(COOKIE, fresh, LONGEST / 1000), baked(DEVICE, device, 400 * 86400)] };
}

export const leave = (env, { session }) => env.DB.prepare("UPDATE sessions SET ended=? WHERE id=? AND ended IS NULL").bind(Date.now(), session.id).run();

// Ends every session of one person, and every Access sign-in from before now.
export function leaveAll(env, email) {
  const now = Date.now();
  return env.DB.batch([
    env.DB.prepare("UPDATE sessions SET ended=? WHERE email=? AND ended IS NULL").bind(now, email),
    env.DB.prepare("INSERT INTO people (email, role, added_at, out_at) VALUES (?,'none',?,?) ON CONFLICT (email) DO UPDATE SET out_at=excluded.out_at").bind(email, new Date(now).toISOString(), now),
  ]);
}
