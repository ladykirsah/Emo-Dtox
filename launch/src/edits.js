// Checks what the coach typed for the website before it is saved. Returns the first trouble as a short
// code, or the clean values. The page and the server use the same rules.
const text = (value, most) => {
  const clean = typeof value === "string" ? value.replace(/[\p{Cc}\s]+/gu, " ").trim() : "";
  return clean.length > most ? null : clean;
};

export function check(form, { live, pictures, year }) {
  const no = (trouble) => ({ trouble });
  if (!form || typeof form !== "object") return no("form");
  const { price, deposit, contact, faq, certificates } = form;
  const whole = (n, from, to) => Number.isInteger(n) && n >= from && n <= to;
  if (!whole(price, 100, 1_000_000)) return no("price-number");
  if (typeof deposit?.on !== "boolean" || !whole(deposit.amount, 100, 1_000_000)) return no("deposit-number");
  if (deposit.on && deposit.amount >= price) return no("deposit-number");

  const c = Object.fromEntries(["phone", "email", "line"].map((key) => [key, text(contact?.[key], 200) || null]));
  if (c.phone && !/^\+?\d[\d\s-]{7,18}\d$/.test(c.phone)) return no("contact-phone");
  if (c.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email)) return no("contact-email");
  if (c.line && !/^@?[\w.-]{2,40}$/.test(c.line)) return no("contact-line");
  for (const [key, host] of [["facebook", /^(www\.|m\.|web\.)?(facebook|fb)\.com$/], ["instagram", /^(www\.)?instagram\.com$/]]) {
    const typed = text(contact?.[key], 300);
    c[key] = null;
    if (!typed) continue;
    const url = URL.parse(/^https?:\/\//i.test(typed) ? typed : "https://" + typed);
    if (!url || !host.test(url.hostname) || url.pathname.length < 2 || url.username || url.port) return no("contact-" + key);
    c[key] = "https://" + url.host + url.pathname + (url.pathname === "/profile.php" ? url.search : "");
  }
  const address = { th: text(contact?.address?.th, 300), en: text(contact?.address?.en, 300) };
  if (address.th === null || address.en === null || !address.th !== !address.en) return no("contact-address");
  c.address = address.th ? address : null;
  if (live && !c.line) return no("contact-line");
  if (live && !c.address) return no("contact-address");

  if (!Array.isArray(faq) || !faq.length || faq.length > 40) return no("faq");
  const questions = faq.map((f) => ({ q: { th: text(f?.q?.th, 200), en: text(f?.q?.en, 200) }, a: { th: text(f?.a?.th, 1500), en: text(f?.a?.en, 1500) } }));
  if (questions.some(({ q, a }) => !q.th || !q.en || !a.th || !a.en)) return no("faq");

  if (!Array.isArray(certificates) || certificates.length > 40) return no("certificates");
  const papers = [];
  for (const x of certificates) {
    const paper = { short: text(x?.short, 120), title: text(x?.title, 200), by: text(x?.by, 120), year: x?.year ?? null, picture: x?.picture ?? null };
    if ([paper.short, paper.title, paper.by].includes(null) || !(paper.short || paper.title)) return no("certificates");
    if (paper.year !== null && !whole(paper.year, 1950, year + 1)) return no("certificates");
    if (paper.picture !== null && !(pictures.includes(paper.picture) && paper.title && paper.by && paper.year)) return no("certificates");
    papers.push(Object.fromEntries(Object.entries(paper).filter(([, v]) => v !== "" && v !== null)));
  }
  return { clean: { price, deposit: { on: deposit.on, amount: deposit.amount }, contact: c, faq: questions, certificates: papers } };
}
