// One page per person. A person is found by phone number, however it was written.
import { body, json, Refused } from "../bookings.js";
import { write } from "./record.js";

const NOTE = 200;
export const digits = (phone) => phone.replace(/[^\d+]/g, "").replace(/^\+?66/, "0");
const samePhone = "CASE WHEN phone LIKE '+66%' THEN '0' || substr(phone, 4) ELSE phone END";
export const bookingsOf = async (env, phone) => (await env.DB.prepare(`SELECT * FROM bookings WHERE ${samePhone}=? ORDER BY created_at`).bind(digits(phone)).all()).results;
export const noteOf = async (env, phone) => (await env.DB.prepare("SELECT note FROM client_notes WHERE phone=?").bind(digits(phone)).first())?.note ?? "";
// A note goes with the last booking of its person.
export const dropNotes = (env) => env.DB.prepare(`DELETE FROM client_notes WHERE phone NOT IN (SELECT ${samePhone} FROM bookings)`).run();

export async function clients(request, env, me, eraseAll) {
  const { method } = request;
  if (method === "GET") return json({ notes: (await env.DB.prepare("SELECT phone, note FROM client_notes").all()).results, most: NOTE });
  const { phone, note } = await body(request);
  const rows = typeof phone === "string" ? await bookingsOf(env, phone) : [];
  if (!rows.length) throw new Refused(404, "not-found");
  if (method === "PUT") {
    const text = typeof note === "string" ? note.trim() : "";
    if (text.length > NOTE) throw new Refused(400, "note");
    await (text
      ? env.DB.prepare("INSERT INTO client_notes (phone, note, updated_at) VALUES (?,?,?) ON CONFLICT (phone) DO UPDATE SET note=excluded.note, updated_at=excluded.updated_at").bind(digits(phone), text, new Date().toISOString())
      : env.DB.prepare("DELETE FROM client_notes WHERE phone=?").bind(digits(phone))
    ).run();
    await write(env, me.email, text ? "note" : "note-off", rows.at(-1).id);
    return json({ ok: true });
  }
  if (method === "DELETE") {
    await eraseAll(rows);
    return json({ ok: true });
  }
  throw new Refused(405, "method");
}
