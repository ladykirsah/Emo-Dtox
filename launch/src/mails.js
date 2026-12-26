// The emails that go to clients by themselves. They never mention feelings or what the client wrote.
// The back office shows the same words as a sample.
const bahtOf = (satang) => (satang / 100).toLocaleString("en-US");
const inLang = (lang) => (lang === "en" ? "en-GB" : "th-TH");
const dateOf = (ms, lang) => new Date(ms).toLocaleString(inLang(lang), { timeZone: "Asia/Bangkok", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
const dayOf = (day, lang) => new Date(day + "T00:00:00Z").toLocaleDateString(inLang(lang), { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });

const rest = ({ lang, owed, due, link }) =>
  lang === "en"
    ? `The balance for your session is ${bahtOf(owed)} THB, to be paid by ${dateOf(due, "en")} (Bangkok time).\n\nPay or open your bill here:\n${link}\n\nThis link is yours alone. Please do not pass it on.\nIf you have already paid, you can ignore this email.`
    : `ส่วนที่เหลือของเซสชันคือ ${bahtOf(owed)} บาท กรุณาชำระภายใน${dateOf(due, "th")}\n\nชำระเงินหรือเปิดบิลได้ที่\n${link}\n\nลิงก์นี้เป็นของคุณคนเดียว อย่าส่งต่อ\nถ้าชำระแล้ว ไม่ต้องทำอะไรเพิ่ม`;

// The rest of the price, for someone who paid a deposit.
export const balance = (m) =>
  m.lang === "en"
    ? { subject: "Your Gentle Aura session: balance to pay", text: `Hello ${m.first},\n\n${rest(m)}\n\nGentle Aura` }
    : { subject: "เซสชัน Gentle Aura ของคุณ: ชำระส่วนที่เหลือ", text: `สวัสดีคุณ${m.first}\n\n${rest(m)}\n\nGentle Aura` };

// The day before the session. When money is still owed it says so too, so that nobody gets two emails at once.
export function soon(m) {
  const en = m.lang === "en";
  const lines = en
    ? [`Hello ${m.first},`, `This is a reminder of your Gentle Aura session with Gaew tomorrow, ${dayOf(m.day, "en")} at ${m.time} (Bangkok time). It takes about 3 hours.`]
    : [`สวัสดีคุณ${m.first}`, `พรุ่งนี้คุณมีนัดเซสชัน Gentle Aura กับโค้ชแก้ว ${dayOf(m.day, "th")} เวลา ${m.time} น. ใช้เวลาประมาณ 3 ชั่วโมง`];
  if (m.place) lines.push((en ? "Place: " : "สถานที่: ") + m.place[en ? "en" : "th"]);
  if (m.owed) lines.push(rest(m));
  lines.push(m.line ? (en ? `If you need to change anything, message Gaew on LINE: ${m.line}` : `ถ้าต้องการเปลี่ยนอะไร ทักโค้ชแก้วทาง LINE ${m.line}`) : en ? "If you need to change anything, please contact Gaew today." : "ถ้าต้องการเปลี่ยนอะไร ติดต่อโค้ชแก้วภายในวันนี้");
  return { subject: en ? "Your Gentle Aura session is tomorrow" : "พรุ่งนี้มีนัดเซสชัน Gentle Aura", text: [...lines, "Gentle Aura"].join("\n\n") };
}

// Someone who has paid and left without choosing a date. The link opens the page where they choose it.
export const choose = (m) =>
  m.lang === "en"
    ? { subject: "Gentle Aura: choose the date of your session", text: `Hello ${m.first},\n\nThank you, we have your payment. You have not chosen a date yet. Choose one whenever you are ready:\n${m.link}\n\nThis link is yours alone. Please do not pass it on.\n\n${m.line ? `If you are not sure yet, or no date suits you, message Gaew on LINE: ${m.line}` : "If you are not sure yet, or no date suits you, please contact Gaew."}\n\nGentle Aura` }
    : { subject: "Gentle Aura: เลือกวันนัดของคุณ", text: `สวัสดีคุณ${m.first}\n\nได้รับการชำระเงินแล้ว ขอบคุณค่ะ คุณยังไม่ได้เลือกวันนัด เลือกได้เมื่อพร้อมที่\n${m.link}\n\nลิงก์นี้เป็นของคุณคนเดียว อย่าส่งต่อ\n\n${m.line ? `ถ้ายังไม่แน่ใจ หรือไม่มีวันที่สะดวก ทักโค้ชแก้วทาง LINE ${m.line}` : "ถ้ายังไม่แน่ใจ หรือไม่มีวันที่สะดวก ติดต่อโค้ชแก้วได้เลย"}\n\nGentle Aura` };

// Made-up details, to show what the emails look like.
export function samples({ price, deposit, place, line, link }) {
  const start = Date.now() + 864e5;
  const day = new Date(start + 7 * 3600e3).toISOString().slice(0, 10);
  const owed = (price - (deposit?.amount ?? 5000)) * 100;
  const of = (lang) => ({ lang, first: lang === "en" ? "Sam" : "มะลิ", day, time: "13:30", place, line, link });
  return Object.fromEntries(["th", "en"].map((lang) => [lang, { soon: soon(of(lang)), balance: balance({ ...of(lang), owed, due: start }), choose: choose(of(lang)) }]));
}
