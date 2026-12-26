// The pieces of the public pages that the coach can change in the back office: price, deposit, contacts,
// questions, certificates and reviews. The build fills them in from site.json, and the server fills in the
// same pages again once something was changed there, so there is only one wording. Plain functions, no files.
import { legal } from "./legal.js";

export const LANGS = ["th", "en"];
export const home = { th: "", en: "en/" };
export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
export const plain = (s) => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
export const bi = (tag, th, en, attrs = "") => `<${tag}${attrs && " " + attrs} data-en="${esc(en)}">${esc(th)}</${tag}>`;
export const money = (baht) => ({ th: baht.toLocaleString("en-US") + " บาท", en: baht.toLocaleString("en-US") + " THB" });
// Puts one language into the page and leaves no trace of the other.
export const speak = (html, lang) =>
  html.replace(/<(\w+)([^>]*?) data-en="([^"]*)"([^>]*)>([^<]*)<\/\1>/g, (_, tag, a, en, b, th) => (lang === "en" && !en ? "" : `<${tag}${a}${b}>${lang === "en" ? en : th}</${tag}>`));
export const fill = (template, values) => template.replace(/\{\{([\w-]+)\}\}/g, (all, key) => (Object.hasOwn(values, key) ? values[key] : all));

// What is not decided yet is marked on a test site and left out of the live one.
export const tbc = (site, tag, th, en) => (site.live ? "" : bi(tag, th, en, 'class="tbc"'));
const link = (href, text) => `<a href="${esc(href)}">${esc(text)}</a>`;
const web = (url) => link(url, new URL(url).hostname.replace("www.", "") + new URL(url).pathname.replace(/\/$/, ""));

// The search engines' own copy of the page's facts.
const words = {
  th: { title: "ปล่อยวางอดีต คลายปมในใจ กับโค้ชส่วนตัว 1:1 | Gentle Aura", about: "เซสชัน emotional detox ส่วนตัวกับโค้ชแก้ว สำหรับคนที่ยังปล่อยวางอดีตไม่ได้ โกรธ เสียใจ หรือรู้สึกผิดกับเรื่องเดิม ประมาณ 3 ชั่วโมง {price}", session: "เซสชัน emotional detox ส่วนตัว 1:1", kind: "การโค้ชส่วนตัว", describes: "เซสชันโค้ชส่วนตัว 1:1 ประมาณ 3 ชั่วโมง ด้วยแนวทาง NLP และ Time Line Therapy® ไม่ใช่การรักษาโรค และไม่ทดแทนแพทย์หรือจิตแพทย์", job: "โค้ช" },
  en: { title: "Private Emotional Detox Coaching, Thailand | Gentle Aura", about: "A private one-to-one emotional detox session with coach Thanita Pitiwan, for feelings about the past that are hard to put down. About 3 hours, {price}.", session: "Private one-to-one emotional detox session", kind: "Private coaching", describes: "A private one-to-one coaching session of about 3 hours using NLP and Time Line Therapy®. It is not medical treatment and does not replace a doctor or psychiatrist.", job: "Coach" },
};
export const titleOf = (lang) => words[lang].title;

function graph(site, lang, faq, certificates) {
  const url = site.url.replace(/\/$/, "");
  const { contact } = site;
  const w = words[lang];
  const price = (s) => s.replaceAll("{price}", money(site.price)[lang]);
  const id = (name) => ({ "@id": `${url}/#${name}` });
  const here = `${url}/${home[lang]}`;
  const social = [contact.facebook, contact.instagram].filter(Boolean);
  const all = [
    { "@type": "WebSite", ...id("website"), url: `${url}/`, name: "Gentle Aura", inLanguage: LANGS },
    { "@type": "WebPage", "@id": here + "#page", url: here, name: w.title, description: price(w.about), inLanguage: lang, isPartOf: id("website"), mainEntity: id("session") },
    { "@type": "Person", ...id("coach"), name: lang === "th" ? "ธนิตา ปิติวรรณ" : "Thanita Pitiwan", alternateName: lang === "th" ? ["แก้ว", "Thanita Pitiwan"] : ["Gaew", "ธนิตา ปิติวรรณ"], jobTitle: w.job, ...(certificates.length && { hasCredential: certificates.map((c) => ({ "@type": "EducationalOccupationalCredential", name: c.title, recognizedBy: { "@type": "Organization", name: c.by } })) }), ...(social.length && { sameAs: social }) },
    { "@type": "Service", ...id("session"), name: w.session, serviceType: w.kind, description: w.describes, provider: id("coach"), areaServed: { "@type": "Country", name: "Thailand" }, offers: { "@type": "Offer", price: String(site.price), priceCurrency: "THB", url: here + "#start" } },
    { "@type": "FAQPage", "@id": here + "#faqpage", inLanguage: lang, mainEntity: faq.map((f) => ({ "@type": "Question", name: price(f.q[lang]), acceptedAnswer: { "@type": "Answer", text: price(f.a[lang]) } })) },
  ];
  return `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": all }).replace(/</g, "\\u003c")}</script>`;
}

// The body of the privacy policy or the terms, which quote the price, the deposit and the contacts.
function paper(site, name, lang) {
  const { title, intro, parts } = legal(site)[name][lang];
  const say = (s) => esc(s).replace(/\[\[(.*?)\]\]/g, '<span class="tbc">$1</span>');
  return `<h1>${title}</h1>
${site.legalApproved ? "" : `<p class="draft">${lang === "th" ? "ฉบับร่าง: รอโค้ชและนักกฎหมายตรวจก่อนใช้จริง" : "Draft: to be checked by the coach and a lawyer before use"}</p>`}
<p>${say(intro)}</p>
${parts.map(([h, items]) => `<h2${["คุกกี้", "Cookies"].includes(h) ? ' id="cookies-used"' : ""}>${esc(h)}</h2>\n<ul>${items.map((i) => `<li>${say(i)}</li>`).join("")}</ul>`).join("\n")}`;
}

// `site` is site.json with the coach's changes in it. `start` is what the build knows and the server does not:
//   icons     the drawings beside the contacts
//   pictures  name -> the <picture> of each certificate or review, with {alt} left open
//   away      where the home page is, for links from the other pages
// `site.faq` is a list of {q: {th, en}, a: {th, en}}; {price} in it stands for the price of the day.
// `site.reviews` is a list of picture names whose clients have agreed.
export function pieces(site, lang, { icons, pictures, away = "/" + home[lang] }) {
  const { contact, coach, deposit, faq } = site;
  const price = money(site.price);
  const rest = deposit && money(site.price - deposit.amount);
  const mark = (tag, th, en) => tbc(site, tag, th, en);
  const wait = (th, en) => bi("span", th, en);
  const has = (name) => !!name && Object.hasOwn(pictures, name);
  const slot = (name, alt) => `<figure class="slot">${pictures[name].replace("{alt}", () => esc(alt[lang]))}</figure>`;

  const address = typeof contact.address === "string" ? { th: contact.address, en: contact.address } : contact.address;
  const lineUrl = "https://line.me/R/ti/p/" + encodeURIComponent(contact.line ?? "");
  const ways = [
    ["โทรศัพท์", "Phone", contact.phone && link("tel:" + contact.phone.replace(/[^\d+]/g, ""), contact.phone), "รอระบุเบอร์โทร", "Number to be set"],
    ["อีเมล", "Email", contact.email && link("mailto:" + contact.email, contact.email), "รอระบุอีเมล", "Email to be set"],
    ["สถานที่", "Address", address && bi("span", address.th, address.en), "รอระบุสถานที่", "Address to be set"],
    ["LINE", "LINE", contact.line && link(lineUrl, contact.line), "รอระบุ LINE ID", "LINE ID to be set"],
  ];
  const social = [contact.facebook, contact.instagram].filter(Boolean).map(web);

  const titles = coach.certificates.filter((c) => c.short);
  const named = coach.certificates.filter((c) => c.title && c.by && c.year);
  const shown = coach.certificates.filter((c) => has(c.picture));
  const reviews = site.reviews.filter(has);
  const reviewsShown = reviews.length > 0 || !site.live;

  const both = {
    price: price[lang],
    deposit: deposit ? money(deposit.amount)[lang] : "",
    offer: `${site.price}/${deposit?.amount ?? 0}`, // sent along with a registration, so nobody books at a price they did not see
    depositLine: deposit
      ? bi("p", `จ่ายเต็มจำนวน หรือมัดจำ ${money(deposit.amount).th} แล้วจ่ายอีก ${rest.th} ก่อนนัด ${deposit.balanceHoursBefore} ชั่วโมง`, `Pay in full, or a ${money(deposit.amount).en} deposit and the other ${rest.en} at least ${deposit.balanceHoursBefore} hours before`, 'class="split"')
      : "",
    // The short list beside the portrait. One without a picture is marked until the certificate arrives.
    certificates: `<ul class="ticks">${titles.map((c) => `<li><span lang="en">${esc(c.short)}</span>${has(c.picture) ? "" : " " + bi("small", "(รอใบรับรอง)", "(certificate to come)", 'class="tbc"')}</li>`).join("")}</ul>${
      named.length > titles.length
        ? `<details class="all">${bi("summary", `ดูใบรับรองทั้งหมด ${named.length} ใบ`, `See all ${named.length} certificates`)}<ul lang="en">${named.map((c) => `<li>${esc(c.title)} <small>${esc(c.by)}, ${esc(c.year)}</small></li>`).join("")}</ul></details>`
        : ""
    }`,
    wall: !shown.length
      ? ""
      : `<div class="wall wrap" id="certificates"><div><h3>${bi("span", "ใบรับรองของโค้ช", "Gaew's certificates")}</h3>${bi("p", "แตะที่ใบเพื่อดูขนาดใหญ่", "Tap one to see it larger.")}<div class="arrows" hidden><button type="button" aria-label="${lang === "th" ? "ใบก่อนหน้า" : "Earlier certificates"}"></button><button type="button" aria-label="${lang === "th" ? "ใบถัดไป" : "More certificates"}"></button></div></div><ul>${shown
          .map((c) => `<li><button type="button" class="certificate" aria-haspopup="dialog">${slot(c.picture, { th: `ใบรับรอง ${c.title} จาก ${c.by}`, en: `Certificate: ${c.title}, ${c.by}` })}<span lang="en">${esc(c.title)}</span><small lang="en">${esc(c.by)}, ${esc(c.year)}</small></button></li>`)
          .join("")}</ul></div>`,
    reviewsLink: reviewsShown ? bi("a", "รีวิว", "Reviews", 'href="#reviews"') : "",
    reviewsAway: reviewsShown ? bi("a", "รีวิว", "Reviews", `href="${away}#reviews"`) : "",
    reviews: !reviewsShown
      ? ""
      : `<section class="reviews wrap" id="reviews" data-see="reviews"><h2>${bi("span", "ข้อความจากลูกค้า", "Messages from clients")}</h2>` +
        (reviews.length
          ? bi("p", "ข้อความที่ส่งถึงโค้ชแก้วหลังเซสชัน แตะเพื่ออ่านขนาดใหญ่ ความรู้สึกของแต่ละคนไม่เหมือนกัน", "Sent to Gaew after a session, in Thai. Tap one to read it larger. Every person's experience is different.") +
            `<ul>${reviews.map((n, i) => `<li><button type="button" class="chat" aria-haspopup="dialog">${slot(n, { th: `ข้อความจากลูกค้าคนที่ ${i + 1} ถึงโค้ชแก้ว`, en: `Message from client ${i + 1} to Gaew, in Thai` })}</button></li>`).join("")}</ul></section>`
          : mark("p", "ข้อความของลูกค้าจะแสดงตรงนี้ เมื่อลูกค้าแต่ละคนอนุญาตแล้ว", "Client messages will appear here once each client has agreed.") + "</section>"),
    contactList: `<ul class="contact">${ways.map(([th, en, value, a, b], i) => (value || !site.live ? `<li>${icons[i]}<div>${bi("strong", th, en)}<span>${value || wait(a, b)}</span></div></li>` : "")).join("")}</ul>`,
    contactFoot: [...ways.map(([, , value, a, b]) => value || (site.live ? "" : wait(a, b))), ...(social.length ? social : [site.live ? "" : wait("รอระบุ Facebook และ Instagram", "Facebook and Instagram to be set")])].filter(Boolean).map((v) => `<p>${v}</p>`).join("\n      "),
    lineOA: contact.line ? `<a href="${esc(lineUrl)}" target="_blank" rel="noopener">LINE OA</a>` : "LINE OA",
  };
  const done = Object.fromEntries(Object.entries(both).map(([key, html]) => [key, speak(html, lang)]));
  const text = (s) => esc(s.replaceAll("{price}", price[lang]));
  return {
    ...done,
    about: text(words[lang].about),
    faq: faq.map((f) => `<details><summary>${text(f.q[lang])}</summary><p>${text(f.a[lang])}</p></details>`).join("\n      "),
    get graph() { return site.url ? graph(site, lang, faq, shown) : ""; },
    get privacy() { return paper(site, "privacy", lang); },
    get terms() { return paper(site, "terms", lang); },
  };
}
