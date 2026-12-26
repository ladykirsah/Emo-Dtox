// Changes to the public site: price, deposit, contacts, questions, certificates and reviews.
import site from "../../site.json";
import { check } from "../../src/edits.js";
import { samples } from "../../src/mails.js";
import { body, json, Refused } from "../bookings.js";
import { byStripe, HOURS, starting, withChanges } from "../live.js";
import { canMail, switches } from "../reminders.js";
import { bangkokDay } from "../times.js";
import { write } from "./record.js";

const PICTURE_LIMIT = 4 * 1024 * 1024;
const HOWS = ["line", "email", "paper"];
const isId = (id) => typeof id === "string" && /^[\w-]{36}$/.test(id);
const latest = (env) => env.DB.prepare("SELECT id, data FROM site_versions ORDER BY id DESC LIMIT 1").first();

// Everything that can be edited, as it is on the site now.
function form(data, start) {
  const now = withChanges(data);
  const { contact, price } = now;
  const address = typeof contact.address === "string" ? { th: contact.address, en: contact.address } : contact.address;
  return { price, deposit: { on: !!now.deposit, amount: data.deposit?.amount ?? site.deposit?.amount ?? 5000 }, contact: { ...contact, address }, faq: now.faq ?? start.faq, certificates: now.coach.certificates };
}

export async function website(request, env, me, path) {
  const { method } = request;
  const now = new Date().toISOString();
  if (method === "GET" && !path) {
    const [row, start, versions, pictures] = await Promise.all([
      latest(env),
      starting(env),
      env.DB.prepare("SELECT id, at, who, restored, data FROM site_versions ORDER BY id DESC LIMIT 60").all(),
      env.DB.prepare("SELECT id, kind, width, height, added_at, allowed_at, allowed_how, shown FROM pictures ORDER BY added_at").all(),
    ]);
    return json({
      version: row?.id ?? 0,
      form: form(JSON.parse(row?.data ?? "{}"), start),
      start: form({}, start),
      versions: versions.results.map(({ data, ...v }) => ({ ...v, form: form(JSON.parse(data), start) })),
      reviews: pictures.results.filter((p) => p.kind === "review"),
      withSite: Object.fromEntries(Object.entries(start.pictures).map(([name, html]) => [name, html.match(/<img src="([^"]+)"/)?.[1]])), // pictures that came with the site
      hours: HOURS,
      stripe: byStripe,
      live: site.live,
    });
  }
  // The whole form is saved as one version. `base` is the version it was opened from, so two people never undo each other.
  if (method === "PUT" && !path) {
    const { base, form: wanted } = await body(request, 200_000);
    const start = await starting(env);
    const { results } = await env.DB.prepare("SELECT id FROM pictures WHERE kind='certificate'").all();
    const { trouble, clean } = check(wanted, { live: site.live, pictures: [...Object.keys(start.pictures), ...site.coach.certificates.map((c) => c.picture).filter(Boolean), ...results.map((p) => p.id)], year: +now.slice(0, 4) });
    if (trouble) throw new Refused(400, trouble);
    await save(env, me, base, clean, null);
    return json({ ok: true });
  }
  if (method === "POST" && path === "restore") {
    const { base, id } = await body(request);
    if (!Number.isInteger(id)) throw new Refused(400, "version");
    const old = id === 0 ? { data: "{}" } : await env.DB.prepare("SELECT data FROM site_versions WHERE id=?").bind(id).first();
    if (!old) throw new Refused(404, "not-found");
    await save(env, me, base, JSON.parse(old.data), id);
    return json({ ok: true });
  }

  // ---- Pictures ----
  if (method === "POST" && ["pictures/certificate", "pictures/review"].includes(path)) {
    const kind = path.split("/")[1];
    const size = +(request.headers.get("Content-Length") ?? 0);
    if (!size) throw new Refused(411, "no-file");
    if (size > PICTURE_LIMIT) throw new Refused(413, "picture-size");
    const file = await request.arrayBuffer();
    const b = new Uint8Array(file);
    if (file.byteLength > PICTURE_LIMIT) throw new Refused(413, "picture-size");
    const found = jpeg(b);
    if (!found) throw new Refused(415, "picture-type"); // the page turns every picture into a JPEG before sending it
    const id = crypto.randomUUID();
    await env.PICTURES.put(id, file, { httpMetadata: { contentType: "image/jpeg" } });
    await env.DB.prepare("INSERT INTO pictures (id, kind, type, width, height, added_at) VALUES (?,?,'image/jpeg',?,?,?)").bind(id, kind, found.width, found.height, now).run();
    await write(env, me.email, kind === "review" ? "review-add" : "certificate-add");
    return json({ id }, 201);
  }
  const [, pictureId] = path.match(/^pictures\/([\w-]{36})$/) ?? [];
  if (method === "GET" && pictureId) {
    const file = await env.PICTURES.get(pictureId);
    if (!file) throw new Refused(404, "not-found");
    return new Response(file.body, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  }

  // ---- Reviews. None can show before the client's permission is saved. ----
  const [, reviewId] = path.match(/^reviews\/([\w-]{36})$/) ?? [];
  if (reviewId) {
    const row = await env.DB.prepare("SELECT * FROM pictures WHERE id=? AND kind='review'").bind(reviewId).first();
    if (!row) throw new Refused(404, "not-found");
    if (method === "POST") {
      const { allowed, how, shown } = await body(request);
      if (allowed !== undefined) {
        const good = typeof allowed === "string" && /^\d{4}-\d\d-\d\d$/.test(allowed) && !Number.isNaN(Date.parse(allowed)) && allowed <= bangkokDay(Date.now());
        if (!good || !HOWS.includes(how)) throw new Refused(400, "permission");
        await env.DB.prepare("UPDATE pictures SET allowed_at=?, allowed_how=? WHERE id=?").bind(allowed, how, reviewId).run();
        await write(env, me.email, "review-allowed");
      }
      if (typeof shown === "boolean") {
        const { meta } = await env.DB.prepare("UPDATE pictures SET shown=? WHERE id=? AND (? = 0 OR allowed_at IS NOT NULL)").bind(+shown, reviewId, +shown).run();
        if (!meta.changes) throw new Refused(409, "permission");
        await write(env, me.email, shown ? "review-on" : "review-off");
      }
      return json({ ok: true });
    }
    if (method === "DELETE") {
      await env.DB.prepare("DELETE FROM pictures WHERE id=?").bind(reviewId).run();
      await env.PICTURES.delete(reviewId);
      await write(env, me.email, "review-erase");
      return json({ ok: true });
    }
  }
  throw new Refused(path && !reviewId && !pictureId ? 404 : 405, "method");
}

async function save(env, me, base, data, restored) {
  const { meta } = await env.DB.prepare("INSERT INTO site_versions (at, who, restored, data) SELECT ?,?,?,? WHERE COALESCE((SELECT MAX(id) FROM site_versions), 0)=?").bind(new Date().toISOString(), me.email, restored, JSON.stringify(data), Number.isInteger(base) ? base : -1).run();
  if (!meta.changes) throw new Refused(409, "newer");
  await write(env, me.email, restored === null ? "site" : "site-back");
}

// The size of a JPEG, read from the file itself. Anything else gives nothing.
export function jpeg(b) {
  if (b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) return null;
  for (let i = 2; i + 9 < b.length && b[i] === 0xff; i += 2 + b[i + 2] * 256 + b[i + 3]) {
    const kind = b[i + 1];
    if (kind >= 0xc0 && kind <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(kind)) {
      const [height, width] = [b[i + 5] * 256 + b[i + 6], b[i + 7] * 256 + b[i + 8]];
      return width && height ? { width, height } : null;
    }
  }
  return null;
}

// ---- Emails that go by themselves ----
export async function emails(request, env, me, path) {
  const { method } = request;
  const row = await latest(env);
  const now = withChanges(JSON.parse(row?.data ?? "{}"));
  const words = () => samples({ price: now.price, deposit: now.deposit, place: site.session.place, line: now.contact.line, link: (site.url ?? "https://example.com").replace(/\/$/, "") + "/bill" });
  if (method === "GET" && !path) return json({ ready: canMail(env), on: await switches(env), samples: words() });
  if (method === "PUT" && !path) {
    const { soon, balance } = await body(request);
    if (typeof soon !== "boolean" || typeof balance !== "boolean") throw new Refused(400, "emails");
    await env.DB.prepare("INSERT INTO settings (name, value) VALUES ('emails', ?) ON CONFLICT (name) DO UPDATE SET value=excluded.value").bind(JSON.stringify({ soon, balance })).run();
    await write(env, me.email, "emails", null, { soon, balance });
    return json({ ok: true });
  }
  // A sample goes only to the person who asks for it.
  if (method === "POST" && path === "sample") {
    const { kind, lang } = await body(request);
    const mail = ["th", "en"].includes(lang) && ["soon", "balance", "choose"].includes(kind) && words()[lang][kind];
    if (!mail) throw new Refused(400, "emails");
    if (!canMail(env)) throw new Refused(409, "mail-off");
    await env.EMAIL.send({ from: env.NOTIFY_FROM, to: me.email, ...mail });
    return json({ ok: true });
  }
  throw new Refused(405, "method");
}
