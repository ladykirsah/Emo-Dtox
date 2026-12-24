// Counts visits for people who said yes to it. A visit holds a day, where it came from and which parts were seen.
// It never holds a name, an address, anything typed, an emotion that was tapped, or a booking number.
import { bangkokDay } from "./times.js";

export const STEPS = ["see:start", "step:details", "step:pay", "step:paypage", "booked"]; // in the order people go through them
const SECTIONS = ["about", "release", "process", "who", "outcome", "coach", "reviews", "price", "faq", "start"];
const MARKS = new Set([...SECTIONS.map((s) => "see:" + s), ...STEPS, "click:register", "click:line", "click:phone", "click:email"]);

const SITES = [
  ["facebook", /(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/, /^(facebook|fb|messenger)$/],
  ["instagram", /(^|\.)instagram\.com$/, /^(instagram|ig)$/],
  ["line", /(^|\.)(line\.me|lin\.ee|line-apps\.com)$/, /^line(oa)?$/],
  ["tiktok", /(^|\.)tiktok\.com$/, /^tiktok$/],
  ["youtube", /(^|\.)(youtube\.com|youtu\.be)$/, /^youtube$/],
  ["search", /(^|\.)(google\.[a-z.]{2,6}|bing\.com|yahoo\.com|duckduckgo\.com|ecosia\.org)$/, /^(google|bing|yahoo)$/],
  ["ai", /(^|\.)(chatgpt\.com|openai\.com|claude\.ai|perplexity\.ai|gemini\.google\.com|copilot\.microsoft\.com)$/, /^(chatgpt(\.com)?|perplexity|claude|gemini|copilot)$/],
];
SITES.unshift(SITES.pop()); // gemini.google.com is not a search page

const tidy = (value) => {
  const text = typeof value === "string" ? value.trim().toLowerCase() : "";
  return /^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._-]{0,59}$/u.test(text) ? text : null;
};
// A link made for a campaign says where it was put. Otherwise the app or the site someone came from tells.
export function sourceOf({ site, app, from, medium, campaign }, own) {
  const tag = tidy(from);
  const host = tidy(site);
  const outside = host && host !== own && !/(^|\.)stripe\.com$/.test(host) ? host : null;
  const named = (test) => SITES.find(test)?.[0];
  const source = (tag && (named(([, , words]) => words.test(tag)) ?? "other")) || (outside && named(([, hosts]) => hosts.test(outside))) || (SITES.some(([name]) => name === app) && app) || (outside ? "other" : "direct");
  return { source, site: source === "other" ? (tag ?? outside) : null, medium: tag && tidy(medium), campaign: tag && tidy(campaign) };
}

const isId = (value) => typeof value === "string" && /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/.test(value);
export async function record(env, data, own) {
  if (!isId(data.visitor) || !isId(data.visit) || !Array.isArray(data.marks)) return false;
  const { source, site, medium, campaign } = sourceOf(data, own);
  const marks = [...new Set(data.marks)].filter((what) => MARKS.has(what));
  await env.DB.batch([
    env.DB.prepare("INSERT OR IGNORE INTO visits (id, visitor, day, source, site, medium, campaign, device, lang, wording) VALUES (?,?,?,?,?,?,?,?,?,?)").bind(
      data.visit, data.visitor, bangkokDay(Date.now()), source, site, medium, campaign, ["phone", "tablet", "computer"].includes(data.device) ? data.device : "computer", data.lang === "en" ? "en" : "th", Number.isInteger(data.wording) ? data.wording : 0,
    ),
    // Only the browser that made a visit can add to it.
    ...marks.map((what) => env.DB.prepare("INSERT OR IGNORE INTO marks (visit, what) SELECT id, ? FROM visits WHERE id=? AND visitor=?").bind(what, data.visit, data.visitor)),
  ]);
  return true;
}

// Saying no later also takes away what was counted before.
export async function forget(env, visitor) {
  if (!isId(visitor)) return false;
  await env.DB.batch([env.DB.prepare("DELETE FROM marks WHERE visit IN (SELECT id FROM visits WHERE visitor=?)").bind(visitor), env.DB.prepare("DELETE FROM visits WHERE visitor=?").bind(visitor)]);
  return true;
}
export const forgetOld = (env, day) => env.DB.batch([env.DB.prepare("DELETE FROM marks WHERE visit IN (SELECT id FROM visits WHERE day < ?)").bind(day), env.DB.prepare("DELETE FROM visits WHERE day < ?").bind(day)]);

// Everything the results page shows. People are browsers, counted once however often they return, and belong
// to the place they first came from.
export async function results(env, days) {
  const now = Date.now();
  const to = bangkokDay(now);
  const from = bangkokDay(now, 1 - days);
  const rank = `CASE m.what ${STEPS.map((what, i) => `WHEN '${what}' THEN ${i + 1}`).join(" ")} ELSE 0 END`;
  const people = `WITH people AS (
    SELECT v.visitor, MAX(${rank}) AS reached FROM visits v LEFT JOIN marks m ON m.visit = v.id WHERE v.day BETWEEN ?1 AND ?2 GROUP BY v.visitor
  ), first AS (
    SELECT visitor, source, site, campaign, MIN(rowid) FROM visits WHERE visitor IN (SELECT visitor FROM people) GROUP BY visitor
  )`;
  const all = STEPS.length;
  const queries = {
    daily: "SELECT day, COUNT(*) AS visits FROM visits WHERE day BETWEEN ?1 AND ?2 GROUP BY day ORDER BY day",
    reached: `${people} SELECT reached, COUNT(*) AS people FROM people GROUP BY reached`,
    sources: `${people} SELECT source, COUNT(*) AS people, SUM(reached > 0) AS started, SUM(reached = ${all}) AS booked FROM people JOIN first USING (visitor) GROUP BY source ORDER BY people DESC`,
    sites: `${people} SELECT site, COUNT(*) AS people FROM first WHERE site IS NOT NULL GROUP BY site ORDER BY people DESC LIMIT 10`,
    campaigns: `${people} SELECT campaign, source, COUNT(*) AS people, SUM(reached > 0) AS started, SUM(reached = ${all}) AS booked FROM people JOIN first USING (visitor) WHERE campaign IS NOT NULL GROUP BY campaign, source ORDER BY people DESC LIMIT 30`,
    marks: "SELECT m.what, COUNT(DISTINCT v.visitor) AS people FROM visits v JOIN marks m ON m.visit = v.id WHERE v.day BETWEEN ?1 AND ?2 GROUP BY m.what",
    devices: "SELECT device, COUNT(DISTINCT visitor) AS people FROM visits WHERE day BETWEEN ?1 AND ?2 GROUP BY device ORDER BY people DESC",
    langs: "SELECT lang, COUNT(DISTINCT visitor) AS people FROM visits WHERE day BETWEEN ?1 AND ?2 GROUP BY lang ORDER BY people DESC",
  };
  const answers = await env.DB.batch([
    ...Object.values(queries).map((q) => env.DB.prepare(q).bind(from, to)),
    env.DB.prepare("SELECT COUNT(DISTINCT visitor) AS people FROM visits WHERE day BETWEEN ? AND ?").bind(bangkokDay(now, 1 - 2 * days), bangkokDay(now, -days)),
    // From the booking list itself, so this is everyone, with or without a yes.
    env.DB.prepare("SELECT COUNT(DISTINCT booking) AS bookings, COALESCE(SUM(amount), 0) AS money FROM payments WHERE created_at >= ?").bind(new Date(`${from}T00:00:00+07:00`).toISOString()),
  ]);
  const out = Object.fromEntries(Object.keys(queries).map((name, i) => [name, answers[i].results]));
  const [before, real] = answers.slice(-2).map((a) => a.results[0]);
  const count = out.reached.reduce((sum, r) => sum + r.people, 0);
  const steps = [count, ...STEPS.map((_, i) => out.reached.filter((r) => r.reached > i).reduce((sum, r) => sum + r.people, 0))];
  delete out.reached;
  return { days, from, to, people: count, before: before.people, steps, real, ...out };
}
