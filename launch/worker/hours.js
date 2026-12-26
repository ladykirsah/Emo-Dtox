import site from "../site.json";
import { bangkokDay } from "./times.js";

// The coach's working times. site.json holds the starting values, and the back office keeps every change after that.
export async function workingTimes(env) {
  const today = bangkokDay(Date.now());
  const [hours, off, slots] = await env.DB.batch([
    env.DB.prepare("SELECT value FROM settings WHERE name='hours'"),
    env.DB.prepare("SELECT id, first, last, note FROM days_off WHERE last >= ? ORDER BY first").bind(today),
    env.DB.prepare("SELECT day, time, open FROM slots WHERE day >= ?").bind(today),
  ]);
  return { ...site.booking, ...(hours.results[0] && JSON.parse(hours.results[0].value)), off: off.results, slots: slots.results };
}
