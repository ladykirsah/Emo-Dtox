// The public pages with the coach's own changes in them: price, deposit, contacts, questions,
// certificates and reviews. site.json and page.html hold the starting values.
import site from "../site.json";
import { fill, home, LANGS, pieces } from "../src/live.js";

export const byStripe = site.payment === "stripe";
// How long before a session the rest is due. It is in the terms a client agreed to, so it is not edited here.
export const HOURS = site.deposit?.balanceHoursBefore ?? 24;

const PAGES = Object.fromEntries(LANGS.flatMap((lang) => ["", "privacy", "terms", ...(byStripe ? ["bill"] : [])].map((name) => ["/" + home[lang] + name, { lang, file: `live/${home[lang]}${name || "index"}.html.txt` }])));
export const isPage = (path) => Object.hasOwn(PAGES, path);

export const newest = (env) => env.DB.prepare("SELECT id, data FROM site_versions ORDER BY id DESC LIMIT 1").first();

// site.json with the changes in it.
export function withChanges({ deposit, certificates, ...changes }) {
  return {
    ...site,
    ...changes,
    deposit: !byStripe ? null : !deposit ? site.deposit : deposit.on ? { amount: deposit.amount, balanceHoursBefore: HOURS } : null,
    coach: { ...site.coach, certificates: certificates ?? site.coach.certificates },
  };
}
// What a session costs today.
export async function offerNow(env) {
  const row = await newest(env);
  const { price, deposit } = withChanges(row ? JSON.parse(row.data) : {});
  return { price, deposit };
}
export const offerText = ({ price, deposit }) => `${price}/${deposit?.amount ?? 0}`;

const asset = (env, path) => env.ASSETS.fetch("https://assets.local/" + path);
// What the build knows: the starting questions, and the pictures that came with the site.
export const starting = async (env) => (await asset(env, "live/start.json")).json();

const tag = ({ id, kind, width, height }) => `<picture><img src="/pictures/${id}" srcset="/pictures/${id} ${width}w" sizes="${kind === "certificate" ? "17rem" : "(max-width:44rem) 90vw, 24rem"}" width="${width}" height="${height}" alt="{alt}" decoding="async" loading="lazy"></picture>`;

export async function livePage(request, env, path) {
  const { lang, file } = PAGES[path];
  try {
    const [versions, added] = await env.DB.batch([
      env.DB.prepare("SELECT data FROM site_versions ORDER BY id DESC LIMIT 1"),
      env.DB.prepare("SELECT id, kind, width, height FROM pictures WHERE kind='certificate' OR (shown=1 AND allowed_at IS NOT NULL) ORDER BY added_at"),
    ]);
    const changes = JSON.parse(versions.results[0]?.data ?? "{}");
    const reviews = added.results.filter((p) => p.kind === "review").map((p) => p.id);
    if (Object.keys(changes).length || reviews.length) {
      // Without the browser's own conditions, or it could be told that its old copy is still right.
      const [page, template, start] = await Promise.all([env.ASSETS.fetch(new URL(path, request.url)), asset(env, file).then((r) => (r.ok ? r.text() : Promise.reject(new Error("no template")))), starting(env)]);
      const now = withChanges(changes);
      const live = pieces({ ...now, faq: now.faq ?? start.faq, reviews: [...start.reviews, ...reviews] }, lang, { icons: start.icons, pictures: { ...start.pictures, ...Object.fromEntries(added.results.map((p) => [p.id, tag(p)])) } });
      const headers = new Headers(page.headers);
      for (const name of ["ETag", "Content-Length", "Last-Modified"]) headers.delete(name);
      headers.set("Content-Type", "text/html; charset=utf-8");
      headers.set("Cache-Control", "no-cache");
      return new Response(fill(template, live), { headers });
    }
  } catch (error) {
    console.error(JSON.stringify({ message: "page not filled in", path, error: String(error) }));
  }
  return env.ASSETS.fetch(request);
}

// A picture added in the back office. A review stops being served the moment it is taken off.
export async function livePicture(env, id) {
  const row = await env.DB.prepare("SELECT type, kind FROM pictures WHERE id=? AND (kind='certificate' OR (shown=1 AND allowed_at IS NOT NULL))").bind(id).first();
  const file = row && (await env.PICTURES.get(id));
  if (!file) return null;
  return new Response(file.body, { headers: { "Content-Type": row.type, "Cache-Control": row.kind === "review" ? "no-cache" : "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'" } });
}
