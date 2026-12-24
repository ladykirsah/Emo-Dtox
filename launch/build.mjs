// Builds the site into dist/. No page needs a server except the booking form and /admin.
//   node build.mjs          the real site
//   node build.mjs --check  only list what is still missing
//   node build.mjs --demo   a preview in demo/ whose booking form sends nothing
//   node build.mjs --share  the same preview in share/ for the coach: all emotions designs, no back office
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { Script } from "node:vm";
import sharp from "sharp";
import { legal } from "./src/legal.js";
import { roomy } from "./worker/calendar.js";

const forCoach = process.argv.includes("--share");
const demo = forCoach || process.argv.includes("--demo");
const out = forCoach ? "share" : demo ? "demo" : "dist";
const site = JSON.parse(await readFile("site.json", "utf8"));
const media = await readdir("media");
// Pictures in media/mock stand in until the real ones arrive. They are never used on the live site.
const mock = existsSync("media/mock") ? await readdir("media/mock") : [];
const pick = (list, name, kinds) => list.find((f) => f.replace(/\.\w+$/, "") === name && kinds.test(f));
const file = (name, kinds = /\.(jpe?g|png|webp|avif)$/i) => pick(media, name, kinds);
const pictureFile = (name) => (file(name) ? "media/" + file(name) : !site.live && pick(mock, name, /\.(jpe?g|png)$/i) ? "media/mock/" + pick(mock, name, /\.(jpe?g|png)$/i) : null);
const film = (name) => file(name, /\.(mp4|mov|webm)$/i);
const LANGS = ["th", "en"];

// ---- Outside counting, off unless site.json has a number ----
const { googleAnalytics: ga, metaPixel: meta } = site.tracking ?? {};
if (ga && !/^G-[A-Z0-9]{4,20}$/.test(ga)) throw new Error('tracking.googleAnalytics: must look like "G-XXXXXXX"');
if (meta && !/^\d{6,20}$/.test(meta)) throw new Error("tracking.metaPixel: must be the Pixel's number, in quotes");

// ---- What is missing ----
const { contact, session, coach, booking } = site;
const flowers = ["anger", "sadness", "fear", "guilt", "hurt"];
const chats = ["review-1", "review-2", "review-3"].filter((n) => file(n));
const pair = (v) => v?.th && v?.en;
const byStripe = site.payment === "stripe";
if (!byStripe && site.payment !== "slip") throw new Error('payment: must be "stripe" or "slip"');
if (site.deposit && !(site.deposit.amount > 0 && site.deposit.amount < site.price && site.deposit.balanceHoursBefore >= 0)) throw new Error("deposit: needs an amount below the price, and balanceHoursBefore");
const needs = [
  [site.url?.startsWith("https://"), "url: the site's address, such as https://example.com"],
  [contact.line, "contact.line: the LINE OA ID, which the choose-a-time step sends people to"],
  [contact.address, "contact.address: an address for the privacy policy"],
  ...(byStripe
    ? []
    : [
        [site.payee, "payee: the account name behind the QR code"],
        [file("qr"), "media/qr: the PromptPay QR picture"],
      ]),
  [pair(session.place), "session.place: where sessions happen, in th and en"],
  [pair(session.changes), "session.changes: rescheduling rules, in th and en. Refunds are decided case by case and are in the terms"],
  [pair(session.followUp), "session.followUp: what happens after a session, in th and en"],
  [pair(coach.story), "coach.story: the coach's own words, in th and en"],
  ...coach.certificates.map((c) => [c.title && c.by && c.year && file(c.picture), `coach.certificates: "${c.short ?? c.title}" needs its title, by, year and picture, or take it out`]),
  [site.textApproved, "textApproved: true once the coach has read the page"],
  [site.legalApproved, "legalApproved: true once the privacy policy and terms have been checked"],
  [file("coach"), "media/coach: a real photo of the coach"],
  ...["hero", "door", "bouquet", "window", "share", ...flowers].map((n) => [file(n), `media/${n}: picture`]),
  [!site.reviewsAllowed || chats.length, "media/review-1 to review-3: the client messages, since reviewsAllowed is true"],
];
const nice = [
  ...["hero", "door", "window", "coach"].map((n) => [film(n), `media/${n}.mp4: film`]),
  [site.reviewsAllowed, "reviewsAllowed: client messages stay off the page until every client has agreed"],
];
const missing = needs.filter(([ok]) => !ok).map(([, text]) => text);
if (!roomy(booking)) throw new Error("booking.times: start times are closer together than one session plus the gap");
if (missing.length) console.log(`Needed before going live (${missing.length}):\n` + missing.map((m) => "  - " + m).join("\n"));
const extra = nice.filter(([ok]) => !ok).map(([, text]) => text);
if (extra.length) console.log("Optional:\n" + extra.map((m) => "  - " + m).join("\n"));
if (site.live && missing.length) {
  console.error('\nStopped: "live" is true, but the list above is not finished.');
  process.exit(1);
}
if (process.argv.includes("--check")) process.exit(0);

// ---- Small helpers ----
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const bi = (tag, th, en, attrs = "") => `<${tag}${attrs && " " + attrs} data-en="${esc(en)}">${esc(th)}</${tag}>`;
const money = (baht) => ({ th: baht.toLocaleString("en-US") + " บาท", en: baht.toLocaleString("en-US") + " THB" });
const price = money(site.price);
const deposit = byStripe ? site.deposit : null; // a slip is for the whole price
const rest = deposit && money(site.price - deposit.amount);
const files = new Map(); // path in the site -> content
const stamp = (name, content) => {
  const path = name.replace(/(\.\w+)$/, `-${createHash("sha256").update(content).digest("hex").slice(0, 8)}$1`);
  files.set(path, content);
  return path;
};
const home = { th: "", en: "en/" };
const index = demo ? "index.html" : "";

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await mkdir(".cache", { recursive: true });

// ---- Pictures and films ----
const shown = {
  hero: "(max-width:44rem) 100vw, 64vw",
  door: "(max-width:44rem) 90vw, 28rem",
  bouquet: "(max-width:44rem) 90vw, 32rem",
  window: "(max-width:44rem) 90vw, 25rem",
  coach: "(max-width:44rem) 90vw, 28rem",
  qr: "11rem",
};
async function cached(source, tail, make) {
  const { size, mtimeMs } = await stat(source);
  const path = `.cache/${createHash("sha256").update([source, size, mtimeMs, tail].join()).digest("hex").slice(0, 20)}${tail.match(/\.\w+$/)[0]}`;
  if (!existsSync(path)) await make(path);
  return readFile(path);
}
const pictures = new Map();
async function picture(name) {
  const source = pictureFile(name);
  if (!source) return null;
  if (pictures.has(name)) return pictures.get(name);
  const work = (async () => {
    const { width, height, orientation } = await sharp(source).metadata();
    const [w, h] = orientation >= 5 ? [height, width] : [width, height];
    const small = flowers.includes(name);
    const steps = small ? [160, 320] : name === "qr" ? [Math.min(w, 800)] : [480, 800, 1200, 1600, 2048];
    const widths = [...new Set(steps.map((s) => Math.min(s, w)))];
    const set = async (kind, options) =>
      Promise.all(widths.map(async (size) => [stamp(`images/${name}-${size}.${kind}`, await cached(source, `${size}.${kind}`, (to) => sharp(source).rotate().resize(size).toFormat(kind, options).toFile(to))), size]));
    // A QR code must stay sharp, so it is only ever a PNG.
    if (name === "qr") return { w, h, plain: await set("png", {}), sets: [] };
    if (demo) return { w, h, plain: (await set("webp", { quality: 78 })).slice(name.startsWith("certificate") ? -1 : -2).slice(0, 1), sets: [] }; // one size keeps the preview small
    const [avif, webp, old] = await Promise.all([set("avif", { quality: small ? 60 : 55 }), set("webp", { quality: 78 }), small ? set("png", { palette: true }) : set("jpeg", { quality: 80, mozjpeg: true })]);
    return { w, h, plain: old, sets: [["image/avif", avif], ["image/webp", webp]] };
  })();
  pictures.set(name, work);
  return work;
}
async function filmFile(name, sound) {
  const source = film(name) && "media/" + film(name);
  if (!source) return null;
  const content = await cached(source, sound ? "sound.mp4" : "silent.mp4", async (to) => {
    const scale = "scale='min(1280,iw)':-2";
    try {
      execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", source, "-vf", scale, "-c:v", "libx264", "-crf", sound ? "25" : "28", "-preset", "slow", "-pix_fmt", "yuv420p", ...(sound ? ["-c:a", "aac", "-b:a", "96k"] : ["-an"]), "-movflags", "+faststart", to]);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      console.log(`  ! ${source} was copied as it is. Install ffmpeg to make it smaller.`);
      await cp(source, to);
    }
  });
  if (content.length > 4e6) console.log(`  ! ${name}.mp4 is ${(content.length / 1e6).toFixed(1)} MB, which is slow on a phone. Under 4 MB is better.`);
  return stamp(`films/${name}.mp4`, content);
}
async function fillSlots(html, lang, root) {
  const slots = [...html.matchAll(/<figure class="slot([^"]*)"([^>]*?) data-img="images\/([\w-]+)\.\w+" data-alt-th="([^"]*)" data-alt-en="([^"]*)">.*?<\/figure>/gs)];
  for (const [whole, kinds, attrs, name, altTh, altEn] of slots) {
    const p = await picture(name);
    let inner = `<figcaption>${name}</figcaption>`;
    let moving = "";
    if (p) {
      const list = (items) => items.map(([path, size]) => `${root}${path} ${size}w`).join(", ");
      const sizes = shown[name] ?? (name.startsWith("certificate") ? "17rem" : "8rem");
      const fast = name === "hero" ? ' fetchpriority="high"' : ' loading="lazy"';
      const [middle] = p.plain[Math.floor((p.plain.length - 1) / 2)];
      inner = `<picture>${p.sets.map(([type, items]) => `<source type="${type}" srcset="${list(items)}" sizes="${sizes}">`).join("")}<img src="${root}${middle}" srcset="${list(p.plain)}" sizes="${sizes}" width="${p.w}" height="${p.h}" alt="${lang === "en" ? altEn : altTh}" decoding="async"${fast}></picture>`;
      if (["hero", "door", "window"].includes(name)) {
        const path = await filmFile(name);
        if (path) moving = ` data-video="${root}${path}"`;
      }
    }
    html = html.replace(whole, () => `<figure class="slot${kinds.trimEnd()}"${attrs}${moving}>${inner}</figure>`);
  }
  return html;
}

// ---- Styles, scripts and fonts ----
for (const f of await readdir("src/fonts")) files.set("fonts/" + f, await readFile("src/fonts/" + f));
const tidy = (css) => css.replace(/\/\*[^]*?\*\//g, "").replace(/\n\s*/g, "\n").trim();
const css = stamp("styles.css", tidy((await readFile("src/styles.css", "utf8")) + (forCoach ? await readFile("src/options.css", "utf8") : "")));
const read = (f) => readFile("src/" + f, "utf8");
const js = stamp("site.js", (await Promise.all([read(demo ? "api-demo.js" : "api.js"), read("emotions.js"), read("app.js"), ...(forCoach ? [read("options.js")] : [])])).join("\n"));
const visitsJs = stamp("visits.js", (demo ? "globalThis.demoVisits = async () => {}; // the preview counts nothing\n" : "") + (await read("visits.js")));
// Hides what will arrive with a movement, and shows it all if the movement has not started in three seconds.
const mark = '{const h=document.documentElement;h.classList.add("js");setTimeout(()=>"moving"in h.dataset||h.classList.remove("js"),3000)}';
const markHash = `'sha256-${createHash("sha256").update(mark).digest("base64")}'`;

// ---- Pieces of the page that depend on site.json ----
const tbc = (tag, th, en) => (site.live ? "" : bi(tag, th, en, 'class="tbc"'));
const icons = (await read("icons.html")).trim().split("\n");
const address = typeof contact.address === "string" ? { th: contact.address, en: contact.address } : contact.address;
const link = (href, text) => `<a href="${esc(href)}">${esc(text)}</a>`;
const web = (url) => link(url, new URL(url).hostname.replace("www.", "") + new URL(url).pathname.replace(/\/$/, ""));
const lineUrl = "https://line.me/R/ti/p/" + encodeURIComponent(contact.line ?? "");
const ways = [
  ["โทรศัพท์", "Phone", contact.phone && link("tel:" + contact.phone.replace(/[^\d+]/g, ""), contact.phone), "รอระบุเบอร์โทร", "Number to be set"],
  ["อีเมล", "Email", contact.email && link("mailto:" + contact.email, contact.email), "รอระบุอีเมล", "Email to be set"],
  ["สถานที่", "Address", address && bi("span", address.th, address.en), "รอระบุสถานที่", "Address to be set"],
  ["LINE", "LINE", contact.line && link(lineUrl, contact.line), "รอระบุ LINE ID", "LINE ID to be set"],
];
const social = [contact.facebook, contact.instagram].filter(Boolean).map(web);
const wait = (th, en) => bi("span", th, en);
const row = (th, en, value, askTh, askEn) => {
  const dd = value ? bi("dd", value.th, value.en) : tbc("dd", askTh, askEn);
  return dd && `<div>${bi("dt", th, en)}${dd}</div>`;
};
const showChats = demo ? false : site.reviewsAllowed && chats.length > 0;
const reviewsShown = showChats || !site.live;
const shownCertificates = coach.certificates.filter((c) => file(c.picture));
const titles = coach.certificates.filter((c) => c.short);
const waiting = coach.certificates.length > shownCertificates.length;
const storyFilm = await filmFile("coach", true);
const qr = !byStripe && (await picture("qr"));

const values = (lang, root) => ({
  emotions: site.emotions,
  language: `<a class="lang" href="${root}${home[lang === "th" ? "en" : "th"]}${index}" lang="${lang === "th" ? "en" : "th"}" hreflang="${lang === "th" ? "en" : "th"}" aria-label="${lang === "th" ? "EN, switch to English" : "เปลี่ยนเป็นภาษาไทย"}">${lang === "th" ? "EN" : "ไทย"}</a>`,
  reviewsLink: reviewsShown ? bi("a", "รีวิว", "Reviews", 'href="#reviews"') : "",
  // The short list beside the portrait. One without a picture is marked until the certificate arrives.
  certificates: `<ul class="ticks">${titles.map((c) => `<li><span lang="en">${esc(c.short)}</span>${file(c.picture) ? "" : " " + bi("small", "(รอใบรับรอง)", "(certificate to come)", 'class="tbc"')}</li>`).join("")}</ul>`,
  wall: !shownCertificates.length
    ? ""
    : `<div class="wall wrap" id="certificates"><div><h3>${bi("span", "ใบรับรองของโค้ช", "Kaew's certificates")}</h3>${bi("p", "แตะที่ใบเพื่อดูขนาดใหญ่", "Tap one to see it larger.")}${site.live || !waiting ? "" : bi("p", "ใบอื่น ๆ จะเพิ่มตรงนี้เมื่อได้รับรูป", "The others will be added here as their pictures arrive.", 'class="tbc"')}<div class="arrows" hidden><button type="button" aria-label="${lang === "th" ? "ใบก่อนหน้า" : "Earlier certificates"}"></button><button type="button" aria-label="${lang === "th" ? "ใบถัดไป" : "More certificates"}"></button></div></div><ul>${shownCertificates
        .map((c) => `<li><button type="button" class="certificate" aria-haspopup="dialog"><figure class="slot" data-img="images/${c.picture}.jpg" data-alt-th="ใบรับรอง ${esc(c.title)} จาก ${esc(c.by)}" data-alt-en="Certificate: ${esc(c.title)}, ${esc(c.by)}"></figure><span lang="en">${esc(c.title)}</span><small lang="en">${esc(c.by)}, ${c.year}</small></button></li>`)
        .join("")}</ul></div>`,
  reader: `<dialog class="reader" id="reader"><div class="page" tabindex="0" role="group" aria-labelledby="readerText"><img id="readerImage" alt=""></div><p id="readerText" lang="en"></p><div class="bar">${bi("button", "ถัดไป", "Next", 'type="button" class="quiet" id="readerNext"')}${bi("button", "ปิด", "Close", 'type="button" class="btn small" id="readerClose"')}</div></dialog>`,
  story:
    (coach.story ? bi("p", coach.story.th, coach.story.en, 'class="more"') : tbc("p", "ประวัติและประสบการณ์ของโค้ช: รอข้อมูล", "The coach's story and experience: to be added")) +
    (storyFilm ? `<video class="film" controls playsinline preload="none" src="${root}${storyFilm}" aria-label="${lang === "th" ? "โค้ชแก้วทักทาย" : "A hello from Kaew, in Thai"}"></video>` : ""),
  reviews: !reviewsShown
    ? ""
    : `<section class="reviews wrap" id="reviews" data-see="reviews"><h2>${bi("span", "ข้อความจากลูกค้า", "Messages from clients")}</h2>` +
      (showChats
        ? bi("p", "ข้อความที่ส่งถึงโค้ชแก้วหลังเซสชัน แตะเพื่ออ่านขนาดใหญ่ ความรู้สึกของแต่ละคนไม่เหมือนกัน", "Sent to Kaew after a session, in Thai. Tap one to read it larger. Every person's experience is different.") +
          `<ul>${chats.map((n, i) => `<li><button type="button" class="chat" aria-haspopup="dialog"><figure class="slot" data-img="images/${n}.jpg" data-alt-th="ข้อความจากลูกค้าคนที่ ${i + 1} ถึงโค้ชแก้ว" data-alt-en="Message from client ${i + 1} to Kaew, in Thai"></figure></button></li>`).join("")}</ul></section>`
        : tbc("p", "ข้อความของลูกค้าจะแสดงตรงนี้ เมื่อลูกค้าแต่ละคนอนุญาตแล้ว", "Client messages will appear here once each client has agreed.") + "</section>"),
  terms:
    row("สถานที่", "Place", session.place, "รอยืนยัน: พบกันที่ไหน หรือทำออนไลน์ได้ไหม", "To be confirmed: where we meet, or whether it can be online") +
    row("เลื่อนหรือยกเลิก", "Changes", session.changes, "รอยืนยัน: เงื่อนไขการเลื่อนนัด", "To be confirmed: rescheduling terms") +
    row("หลังเซสชัน", "Follow-up", session.followUp, "รอยืนยัน: มีการติดตามผลหรือไม่ และทางช่องทางไหน", "To be confirmed: whether there is a follow-up, and how"),
  contactList: `<ul class="contact">${ways.map(([th, en, value, a, b], i) => (value || !site.live ? `<li>${icons[i]}<div>${bi("strong", th, en)}<span>${value || wait(a, b)}</span></div></li>` : "")).join("")}</ul>`,
  contactFoot: [...ways.map(([, , value, a, b]) => value || (site.live ? "" : wait(a, b))), ...(social.length ? social : [site.live ? "" : wait("รอระบุ Facebook และ Instagram", "Facebook and Instagram to be set")])].filter(Boolean).map((v) => `<p>${v}</p>`).join("\n      "),
  policyLink: `<a href="${root}${home[lang]}privacy${demo ? ".html" : ""}" target="_blank">${lang === "th" ? "นโยบายความเป็นส่วนตัว" : "Privacy policy"}</a> · <a href="${root}${home[lang]}terms${demo ? ".html" : ""}" target="_blank">${lang === "th" ? "เงื่อนไขการจองและยกเลิก" : "Booking terms"}</a>`,
  legalLinks: `<a href="${root}${home[lang]}privacy${demo ? ".html" : ""}">${lang === "th" ? "นโยบายความเป็นส่วนตัว" : "Privacy policy"}</a>\n    <a href="${root}${home[lang]}terms${demo ? ".html" : ""}">${lang === "th" ? "เงื่อนไขการจองและยกเลิก" : "Booking and cancellation terms"}</a>${demo && !forCoach ? `\n    <a href="${root}admin/index.html">${lang === "th" ? "ดูหน้าของโค้ช (ตัวอย่าง)" : "See the coach's pages (preview)"}</a>` : ""}`,
  payee: site.payee ? `${lang === "th" ? "ชื่อบัญชี" : "Account name"}: ${esc(site.payee)}` : lang === "th" ? "ชื่อบัญชี: รอระบุ" : "Account name: to be set",
  payNote: site.live
    ? ""
    : byStripe
      ? bi("p", demo ? "หน้าตัวอย่าง: ยังไม่ได้เชื่อม Stripe กดแล้วจะข้ามไปขั้นต่อไปเหมือนจ่ายเงินแล้ว ไม่มีการเก็บเงิน" : "หน้าทดสอบ: ใช้บัตรทดสอบของ Stripe เท่านั้น ไม่มีการเก็บเงินจริง", demo ? "Preview: Stripe is not connected yet. The button goes on as if you had paid. No money is taken." : "Test site: use Stripe's test cards only. No real money is taken.", 'class="draft"')
    : bi("p", demo ? "หน้าตัวอย่าง: ยังไม่มี QR จริง กรุณาอย่าโอนเงิน แนบรูปใดก็ได้เพื่อลองขั้นต่อไป ไม่มีอะไรถูกส่งออกไป" : "หน้าทดสอบ: กรุณาอย่าโอนเงินจริง", demo ? "Preview: there is no real QR code yet, so please do not transfer money. Attach any picture to try the next step. Nothing is sent." : "Test site: please do not transfer real money.", 'class="draft"'),
  paidBy: byStripe ? bi("dd", "Stripe", "Stripe") : bi("dd", "QR พร้อมเพย์", "PromptPay QR"),
  billPage: demo ? "bill.html" : "bill",
  depositLine: deposit
    ? bi("p", `จ่ายเต็มจำนวน หรือมัดจำ ${money(deposit.amount).th} แล้วจ่ายอีก ${rest.th} ก่อนนัด ${deposit.balanceHoursBefore} ชั่วโมง`, `Pay in full, or a ${money(deposit.amount).en} deposit and the other ${rest.en} at least ${deposit.balanceHoursBefore} hours before`, 'class="split"')
    : "",
  "billNote-th": byStripe ? "หน้านี้เป็นสรุปการจอง บิลตัวจริงจาก Stripe เปิดได้จากปุ่มด้านบน ไม่ใช่ใบกำกับภาษี" : "หน้านี้เป็นสรุปการจอง ไม่ใช่ใบเสร็จรับเงินหรือใบกำกับภาษี",
  "billNote-en": byStripe ? "This is a summary of your booking. The bill itself comes from Stripe and opens with the button above. It is not a tax invoice." : "This is a summary of your booking, not a receipt or tax invoice.",
  howToBook: byStripe ? bi("dd", "เลือกวันเวลา กรอกข้อมูล แล้วชำระเงิน นัดยืนยันทันที", "Choose a time, fill in your details, then pay. Your session is confirmed at once") : bi("dd", "เลือกวันเวลา กรอกข้อมูล ชำระเงินผ่าน QR แล้วรอการยืนยัน", "Choose a time, fill in your details, pay by QR code, then wait for us to confirm"),
  afterRegister: byStripe
    ? bi("p", "เรากันเวลาที่คุณเลือกไว้ 30 นาทีระหว่างชำระเงินด้วยพร้อมเพย์หรือบัตร เมื่อจ่ายแล้วนัดของคุณยืนยันทันที และได้รับใบเสร็จทางอีเมล", "We hold the time you chose for 30 minutes while you pay by PromptPay or card. Once you have paid, your session is confirmed at once and a receipt is emailed to you.")
    : bi("p", "เรากันเวลาที่คุณเลือกไว้ 30 นาทีระหว่างชำระเงินผ่าน QR ส่งสลิปแล้วรอการยืนยันนัดทางโทรศัพท์หรืออีเมล", "We hold the time you chose for 30 minutes while you pay by QR code. Send your slip, then wait for us to confirm by phone or email."),
  lineOA: contact.line ? `<a href="${esc(lineUrl)}" target="_blank" rel="noopener">LINE OA</a>` : "LINE OA",
  doneNote: demo ? bi("p", "หน้าตัวอย่าง: การจองนี้ยังไม่ถูกบันทึกหรือส่งไปที่ใด", "Preview: this booking was not saved or sent.", 'class="draft"') : "",
  // On a phone the code cannot be scanned from its own screen, so it can be saved and opened in the banking app.
  saveQr: qr ? bi("a", "บันทึกรูป QR", "Save the QR picture", `class="save" href="${root}${qr.plain[0][0]}" download="gentle-aura-qr.png"`) : "",
  price: price[lang],
  deposit: deposit ? money(deposit.amount)[lang] : "",
  planData: deposit ? ` data-deposit="${deposit.amount * 100}" data-hours="${deposit.balanceHoursBefore}" data-price="${site.price * 100}"` : "",
  "price-th": price.th,
  "price-en": price.en,
  scripts: `<script src="${root}${visitsJs}"></script>\n<script src="${root}${js}"></script>`,
  cookies: cookies(lang, root),
});

// The question before anything is counted. Saying no is as easy as saying yes, and each outside company is asked about on its own.
function cookies(lang, root) {
  const t = (th, en) => (lang === "th" ? th : en);
  const others = [ga && ["google", t("ให้ Google Analytics นับการเข้าชมด้วย ข้อมูลไปที่ Google", "Let Google Analytics count visits too. Google receives the data")], meta && ["meta", t("ให้ Meta วัดผลโฆษณาบน Facebook และ Instagram ข้อมูลไปที่ Meta", "Let Meta measure ads on Facebook and Instagram. Meta receives the data")]].filter(Boolean);
  const ticks = others.length ? `<fieldset><legend>${t("เลือกได้ทีละข้อ", "Choose one by one")}</legend>${[["visits", t("ให้ Gentle Aura นับการเข้าชม", "Let Gentle Aura count visits")], ...others].map(([value, text]) => `<label><input type="checkbox" value="${value}"> ${text}</label>`).join("")}</fieldset>` : "";
  return `<section class="cookies" id="cookies" tabindex="-1" aria-labelledby="cookiesTitle" data-days="${site.keep.visitDays}"${ga ? ` data-google="${ga}"` : ""}${meta ? ` data-meta="${meta}"` : ""} hidden>
  <div><h2 id="cookiesTitle">${t("ขอนับการเข้าชมได้ไหม", "May we count your visit?")}</h2>
  <p>${t("เราอยากรู้ว่าคนเจอเว็บนี้จากไหนและอ่านส่วนไหน เพื่อทำให้ดีขึ้น เราไม่เก็บสิ่งที่คุณพิมพ์หรืออารมณ์ที่คุณแตะ", "We would like to know how people find this site and which parts they read, to make it better. We do not keep what you type or which emotions you tap.")} <a href="${root}${home[lang]}privacy${demo ? ".html" : ""}#cookies-used">${t("อ่านเพิ่ม", "Read more")}</a></p>${ticks}</div>
  <div class="two"><button type="button" id="cookiesNo">${t("ไม่ยินยอม", "Decline")}</button>${ticks ? `<button type="button" id="cookiesSome">${t("ตามที่เลือก", "Only my choices")}</button>` : ""}<button type="button" id="cookiesYes">${ticks ? t("ยินยอมทั้งหมด", "Accept all") : t("ยินยอม", "Accept")}</button></div>
</section>`;
}

const words = {
  th: { title: "ปล่อยวางอดีต คลายปมในใจ กับโค้ชส่วนตัว 1:1 | Gentle Aura", about: `เซสชัน emotional detox ส่วนตัวกับโค้ชแก้ว สำหรับคนที่ยังปล่อยวางอดีตไม่ได้ โกรธ เสียใจ หรือรู้สึกผิดกับเรื่องเดิม ประมาณ 3 ชั่วโมง ${price.th}`, session: "เซสชัน emotional detox ส่วนตัว 1:1", kind: "การโค้ชส่วนตัว", describes: "เซสชันโค้ชส่วนตัว 1:1 ประมาณ 3 ชั่วโมง ด้วยแนวทาง NLP และ Time Line Therapy® ไม่ใช่การรักษาโรค และไม่ทดแทนแพทย์หรือจิตแพทย์", job: "โค้ช" },
  en: { title: "Private Emotional Detox Coaching, Thailand | Gentle Aura", about: `A private one-to-one emotional detox session with coach Thanita Pitiwan, for feelings about the past that are hard to put down. About 3 hours, ${price.en}.`, session: "Private one-to-one emotional detox session", kind: "Private coaching", describes: "A private one-to-one coaching session of about 3 hours using NLP and Time Line Therapy®. It is not medical treatment and does not replace a doctor or psychiatrist.", job: "Coach" },
};
const url = site.url?.replace(/\/$/, "");

function head(lang, root, { title, about, path = "", graph }) {
  const at = (l) => `${url}/${home[l]}${path}`;
  const share = files.has("images/share.jpg") && url;
  return [
    `<title>${esc(title)}</title>`,
    about && `<meta name="description" content="${esc(about)}">`,
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    '<meta name="theme-color" content="#33142a">',
    demo && '<meta name="claude:search" content="Gentle Aura launch preview: the site as it will go live, with working steps for register, payment and booking, an English page, a privacy policy and booking terms. Nothing is sent from the preview.">',
    (!site.live || demo) && '<meta name="robots" content="noindex">',
    url && !demo && `<link rel="canonical" href="${at(lang)}">\n<link rel="alternate" hreflang="th" href="${at("th")}">\n<link rel="alternate" hreflang="en" href="${at("en")}">\n<link rel="alternate" hreflang="x-default" href="${at("th")}">`,
    graph && `<meta property="og:type" content="website">\n<meta property="og:site_name" content="Gentle Aura">\n<meta property="og:locale" content="${lang === "th" ? "th_TH" : "en_US"}">\n<meta property="og:title" content="${esc(title)}">\n<meta property="og:description" content="${esc(about)}">`,
    graph && url && `<meta property="og:url" content="${at(lang)}">`,
    graph && share && `<meta property="og:image" content="${url}/images/share.jpg">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n<meta name="twitter:card" content="summary_large_image">`,
    `<link rel="icon" href="${root}icon.svg" type="image/svg+xml">`,
    `<link rel="preload" href="${root}fonts/noto-serif-thai-thai-400-normal.woff2" as="font" type="font/woff2" crossorigin>`,
    `<link rel="stylesheet" href="${root}${css}">`,
    `<script>${mark}</script>`,
    graph && url && !demo && `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c")}</script>`,
  ]
    .filter(Boolean)
    .join("\n");
}

// Puts one language into the page and leaves no trace of the other.
const speak = (html, lang) =>
  html.replace(/<(\w+)([^>]*?) data-en="([^"]*)"([^>]*)>([^<]*)<\/\1>/g, (_, tag, a, en, b, th) => (lang === "en" && !en ? "" : `<${tag}${a}${b}>${lang === "en" ? en : th}</${tag}>`));
const plain = (s) => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

const template = await read("page.html");
// Only the chosen emotions design goes into the page, except where the coach is choosing.
const page = template
  .replace(/ *<!-- by (\w+) -->\n([^]*?) *<!-- end -->\n/g, (_, way, part) => (way === site.payment ? part : ""))
  .replace(/\n\s*<!-- Design (\d)[^]*?(?=\n\s*<!-- Design|\n\s*<div class="after")/g, (part, n) => (forCoach || +n === site.emotions ? part.replace(/<!--.*?-->/, "") : ""));

for (const lang of LANGS) {
  const root = lang === "en" ? "../" : demo ? "" : "/";
  const base = demo ? root : "/";
  const fill = { ...values(lang, base) };
  let html = page.replace(/\{\{([\w-]+)\}\}/g, (all, key) => (key === "head" ? all : (fill[key] ?? all)));
  html = speak(html, lang).replace('<html lang="th">', `<html lang="${lang}">`);
  if (lang === "en") html = html.replace('aria-label="เมนูหลัก"', 'aria-label="Main menu"').replace('aria-label="เมนู"', 'aria-label="Menu"').replace('aria-label="เดือนก่อนหน้า"', 'aria-label="Previous month"').replace('aria-label="เดือนถัดไป"', 'aria-label="Next month"');
  html = await fillSlots(html, lang, base);
  const w = words[lang];
  const id = (name) => ({ "@id": `${url}/#${name}` });
  const questions = [...html.matchAll(/<summary>(.*?)<\/summary><p>(.*?)<\/p>/g)].map(([, q, a]) => ({ "@type": "Question", name: plain(q), acceptedAnswer: { "@type": "Answer", text: plain(a) } }));
  const here = `${url}/${home[lang]}`;
  const graph = [
    { "@type": "WebSite", ...id("website"), url: `${url}/`, name: "Gentle Aura", inLanguage: LANGS },
    { "@type": "WebPage", "@id": here + "#page", url: here, name: w.title, description: w.about, inLanguage: lang, isPartOf: id("website"), mainEntity: id("session") },
    { "@type": "Person", ...id("coach"), name: lang === "th" ? "ธนิตา ปิติวรรณ" : "Thanita Pitiwan", alternateName: lang === "th" ? ["แก้ว", "Thanita Pitiwan"] : ["Kaew", "ธนิตา ปิติวรรณ"], jobTitle: w.job, ...(shownCertificates.length && { hasCredential: shownCertificates.map((c) => ({ "@type": "EducationalOccupationalCredential", name: c.title, recognizedBy: { "@type": "Organization", name: c.by } })) }), ...(social.length && { sameAs: [contact.facebook, contact.instagram].filter(Boolean) }) },
    { "@type": "Service", ...id("session"), name: w.session, serviceType: w.kind, description: w.describes, provider: id("coach"), areaServed: { "@type": "Country", name: "Thailand" }, offers: { "@type": "Offer", price: String(site.price), priceCurrency: "THB", url: here + "#start" } },
    { "@type": "FAQPage", "@id": here + "#faqpage", inLanguage: lang, mainEntity: questions },
  ];
  if (questions.length < 10) throw new Error("the questions were not found in the page");
  if (lang === "th" && file("share")) {
    const share = await cached("media/" + file("share"), "share.jpg", (to) => sharp("media/" + file("share")).rotate().resize(1200, 630, { fit: "cover" }).jpeg({ quality: 82, mozjpeg: true }).toFile(to));
    files.set("images/share.jpg", share);
  }
  html = html.replace("{{head}}", () => head(lang, base, { ...w, graph }));
  const left = html.match(/\{\{.*?\}\}|data-en=/);
  if (left) throw new Error("not filled in: " + left[0]);
  files.set(home[lang] + "index.html", html);

  // Privacy policy and terms share the page's own top and bottom.
  const top = html.slice(html.indexOf("<header>"), html.indexOf("</header>") + 9);
  const bottom = html.slice(html.indexOf("<footer>"), html.indexOf("</footer>") + 9);
  const homeLinks = (part) => part.replace(/href="#/g, `href="${base}${home[lang]}${index}#`);
  for (const [name, doc] of Object.entries(legal(site))) {
    const { title, intro, parts } = doc[lang];
    const say = (s) => esc(s).replace(/\[\[(.*?)\]\]/g, '<span class="tbc">$1</span>');
    const other = lang === "th" ? "en" : "th";
    files.set(
      `${home[lang]}${name}.html`,
      `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
${head(lang, base, { title: title + " | Gentle Aura", path: name })}
</head>
<body>
${name === "privacy" || name === "terms" ? cookies(lang, base) : ""}
${homeLinks(top).replace(/(<a class="lang" href=")[^"]*/, `$1${base}${home[other]}${name}${demo ? ".html" : ""}`)}
<main id="main" class="wrap paper-page">
<h1>${title}</h1>
${site.legalApproved ? "" : `<p class="draft">${lang === "th" ? "ฉบับร่าง: รอโค้ชและนักกฎหมายตรวจก่อนใช้จริง" : "Draft: to be checked by the coach and a lawyer before use"}</p>`}
<p>${say(intro)}</p>
${parts.map(([h, items]) => `<h2${["คุกกี้", "Cookies"].includes(h) ? ' id="cookies-used"' : ""}>${esc(h)}</h2>\n<ul>${items.map((i) => `<li>${say(i)}</li>`).join("")}</ul>`).join("\n")}
</main>
${homeLinks(bottom)}
<script src="${base}${visitsJs}"></script>
</body>
</html>
`,
    );
  }
}

// ---- The private bill page ----
if (byStripe) {
  const billJs = stamp("bill.js", (demo ? await read("api-demo.js") : await read("api.js")) + (await read("bill.js")));
  for (const lang of LANGS) {
    const home_ = files.get(home[lang] + "index.html");
    const base = demo ? (lang === "en" ? "../" : "") : "/";
    const paper = (name, title, body, script = "") => {
      const links = (part) => part.replace(/href="#/g, `href="${base}${home[lang]}${index}#`).replace(/<a class="lang".*?<\/a>/s, "");
      const top = home_.slice(home_.indexOf("<header>"), home_.indexOf("</header>") + 9);
      const page = `<!DOCTYPE html>\n<html lang="${lang}">\n<head>\n<meta charset="utf-8">\n${head(lang, base, { title: title + " | Gentle Aura", path: name })}\n${site.live && !demo ? '<meta name="robots" content="noindex">\n' : ""}</head>\n<body>\n${links(top)}\n<main id="main" class="wrap paper-page">\n${body}\n</main>\n${script}\n</body>\n</html>\n`;
      files.set(`${home[lang]}${name}.html`, page);
    };
    const [th, en] = [(s) => (lang === "th" ? s : ""), (s) => (lang === "en" ? s : "")];
    paper(
      "bill",
      th("การจองและบิลของคุณ") + en("Your booking and bills"),
      `<h1>${th("การจองและบิลของคุณ")}${en("Your booking and bills")}</h1>
<p id="billSay" role="status">${th("กำลังเปิดบิล")}${en("Opening your bills")}</p>
<section class="bill" id="billBox" hidden>
  <dl id="billRows"></dl>
  <ul class="paid" id="billList"></ul>
  <div class="chosen" id="billRest" hidden><span>${th("ส่วนที่เหลือ")}${en("Still to pay")}</span> <b id="billOwes"></b><small id="billDue"></small><button class="btn" id="billPay" type="button">${th("จ่ายส่วนที่เหลือ")}${en("Pay the rest")}</button></div>
</section>`,
      `<script src="${base}${billJs}"></script>`,
    );
    // The preview has no Stripe, so it opens a sample.
    if (demo) {
      const sample = (name, what, sum) => {
        const rows = [
          [th("เลขที่การจอง") + en("Booking no."), "GA-DEMO"],
          [th("ชำระด้วย") + en("Paid with"), th("พร้อมเพย์") + en("PromptPay")],
          [th(`Gentle Aura ${what[0]}เซสชันส่วนตัวกับโค้ชแก้ว ประมาณ 3 ชั่วโมง`) + en(`Gentle Aura: ${what[1]}private session with Coach Kaew, about 3 hours`), sum[lang]],
          [th("ยอดที่ชำระแล้ว") + en("Amount paid"), sum[lang]],
        ];
        paper(
          name,
          th("ตัวอย่างบิล") + en("Sample bill"),
          `<p class="draft">${th("ตัวอย่างเท่านั้น หน้าจริงเป็นของ Stripe แสดงโลโก้และสีของ Gentle Aura และมีปุ่มดาวน์โหลด PDF")}${en("A sample only. The real page is Stripe's, with Gentle Aura's logo and colours, and a button to download a PDF.")}</p>\n<section class="bill stripe-sample"><div><svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 36c-10 0-15-6-16-16 6 0 10 2 12 6M24 36c10 0 15-6 16-16-6 0-10 2-12 6M24 36c-9 3-16 1-21-6 3-2 5-2 7-2M24 36c9 3 16 1 21-6-3-2-5-2-7-2"/><path fill="#33142a" d="M24 8c6 6 8 14 0 28-8-14-6-22 0-28z"/></svg><p>${th("ใบเสร็จจาก Gentle Aura")}${en("Receipt from Gentle Aura")}</p></div><dl>${rows.map(([k, v], i) => `<div${i === 3 ? ' class="total"' : ""}><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl></section>`,
        );
      };
      sample("bill-sample", ["", "your "], price);
      if (deposit) {
        sample("bill-sample-deposit", ["มัดจำ", "deposit for your "], money(deposit.amount));
        sample("bill-sample-balance", ["ส่วนที่เหลือของ", "balance for your "], money(site.price - deposit.amount));
      }
    }
  }
}

files.set("icon.svg", await read("icon.svg"));
files.set("404.html", `<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><title>ไม่พบหน้านี้ | Gentle Aura</title><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><link rel="stylesheet" href="/${css}"></head><body><main class="wrap paper-page"><h1>ไม่พบหน้านี้</h1><p>ลิงก์อาจเก่าหรือพิมพ์ไม่ครบ</p><p lang="en">We could not find this page.</p><p><a class="btn" href="/">กลับหน้าแรก</a></p></main></body></html>`);

// ---- The coach's booking list ----
const shell = async () => (demo ? await read("admin/demo.js") : "") + (await read("admin/shell.js"));
const adminJs = stamp("admin/desk.js", (await shell()) + (await read("admin/desk.js")));
const resultsJs = stamp("admin/results.js", (await shell()) + (demo ? await read("admin/demo-visits.js") : "") + (await read("admin/visits.js")));
const deskCss = stamp("admin/desk.css", await read("admin/desk.css"));
const staffPage = async (name, script) => {
  const at = demo ? "../" : "/";
  const words = { css: at + css, deskcss: at + deskCss, js: at + script, desk: demo ? "index.html" : "/admin/", visits: demo ? "visits.html" : "/admin/visits" };
  return (await read(`admin/${name}.html`)).replace("{{shell}}", await read("admin/shell.html")).replace(/{{(\w+)}}/g, (_, word) => words[word]);
};
if (forCoach) for (const file of [adminJs, resultsJs, deskCss]) files.delete(file);
else {
  files.set("admin/visits.html", await staffPage("visits", resultsJs));
  files.set("admin/index.html", await staffPage("index", adminJs));
}

if (!demo) {
  files.set("robots.txt", site.live ? `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api\n\nSitemap: ${url}/sitemap.xml\n` : "User-agent: *\nDisallow: /\n");
  if (site.live) {
    const pages = ["", "privacy", "terms"].flatMap((p) => LANGS.map((l) => `  <url><loc>${url}/${home[l]}${p}</loc></url>`));
    files.set("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.join("\n")}\n</urlset>\n`);
  }
  const outside = (...hosts) => hosts.map((h) => " " + h).join("");
  const [scripts, places] = [outside(...(ga ? ["https://www.googletagmanager.com"] : []), ...(meta ? ["https://connect.facebook.net"] : [])), outside(...(ga ? ["https://www.googletagmanager.com", "https://*.google-analytics.com", "https://*.analytics.google.com"] : []), ...(meta ? ["https://www.facebook.com"] : []))];
  const csp = `default-src 'none'; script-src 'self' ${markHash}${scripts}; style-src 'self' 'unsafe-inline'; img-src 'self' blob:${places}; media-src 'self'; font-src 'self'; connect-src 'self'${places}; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`;
  files.set("_headers", `/*\n  Content-Security-Policy: ${csp}\n  Strict-Transport-Security: max-age=31536000\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n  Permissions-Policy: camera=(), microphone=(), geolocation=()\n${["/images/*", "/films/*", "/fonts/*", "/styles-*", "/site-*", "/bill-*", "/visits-*"].map((p) => `${p}\n  Cache-Control: public, max-age=31536000, immutable`).join("\n")}\n/images/share.jpg\n  ! Cache-Control\n  Cache-Control: public, max-age=86400\n`);
}

for (const [path, content] of files) {
  if (path.endsWith(".js")) new Script(content, { filename: path }); // stops the build on a typing mistake
  await mkdir(`${out}/${path}`.replace(/\/[^/]*$/, ""), { recursive: true });
  await writeFile(`${out}/${path}`, content);
}
console.log(`\nBuilt ${files.size} files into ${out}/${site.live && !demo ? ", ready for " + url : demo ? "" : " (test site, hidden from search engines)"}`);
