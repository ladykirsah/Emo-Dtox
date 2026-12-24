import { Refused } from "./bookings.js";
import { bangkokDay } from "./times.js";

const TIMES = ["morning", "afternoon", "evening"];
const list = (value) => (Array.isArray(value) ? value : []);

// Most people type a phone number or an email. Whatever is neither is taken as a LINE ID.
export const kindOf = (contact) => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact) ? "email" : /^\+?[\d\s()-]{8,20}$/.test(contact) ? "phone" : "line");

// Someone whom no free time suits says what would. Returns what to keep, or refuses with the field to mend.
export function wishes(data, now) {
  const text = (key, most) => {
    const value = typeof data[key] === "string" ? data[key].trim() : "";
    if (value.length > most) throw new Refused(400, key);
    return value;
  };
  const days = [0, 1, 2, 3, 4, 5, 6].filter((day) => list(data.days).includes(day));
  const times = TIMES.filter((time) => list(data.times).includes(time));
  const w = { days, times, earliest: text("earliest", 10) || null, note: text("note", 500), name: text("name", 120), contact: text("contact", 200) };
  if (w.earliest && !(/^\d{4}-\d\d-\d\d$/.test(w.earliest) && !isNaN(Date.parse(w.earliest)) && w.earliest >= bangkokDay(now) && w.earliest <= bangkokDay(now, 366))) throw new Refused(400, "earliest");
  if (!days.length && !times.length && !w.earliest && !w.note) throw new Refused(400, "wish");
  if (!w.name) throw new Refused(400, "name");
  if (w.contact.length < 4) throw new Refused(400, "contact");
  if (data.consent !== true) throw new Refused(400, "consent");
  return w;
}

export function keepAsk(env, w, lang, booking) {
  const now = new Date().toISOString();
  return env.DB.prepare("INSERT INTO asks (id, booking, days, times, earliest, note, name, contact_kind, contact, lang, consent_at, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
    .bind(crypto.randomUUID(), booking, JSON.stringify(w.days), JSON.stringify(w.times), w.earliest, w.note, w.name, kindOf(w.contact), w.contact, lang === "en" ? "en" : "th", now, now)
    .run();
}

// Counted from the day they asked, or from the day they hoped for when that is later.
export const forgetAsks = (env, before) => env.DB.prepare("DELETE FROM asks WHERE MAX(substr(created_at, 1, 10), COALESCE(earliest, '')) < ?").bind(before).run();
