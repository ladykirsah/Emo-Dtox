// The back office itself: today, calendar, bookings and security.
{
  const { $, el, t, call, why, tell, sheet, field, tick } = desk;
  const today = (plus = 0) => new Date(Date.now() + 7 * 3600e3 + plus * 864e5).toISOString().slice(0, 10);
  const inLang = (lang) => (lang === "en" ? "en-GB" : "th-TH");
  const say = (day, lang = desk.lang, more = {}) => new Date(day + "T00:00:00Z").toLocaleDateString(inLang(lang), { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", ...(day.slice(0, 4) !== today().slice(0, 4) && { year: "numeric" }), ...more });
  const when = (b, lang = desk.lang) => say(b.day, lang) + (lang === "en" ? " at " : " เวลา ") + b.time;
  const clock = (ms, lang = desk.lang) => new Date(ms).toLocaleString(inLang(lang), { timeZone: "Asia/Bangkok", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  const baht = (satang) => (satang / 100).toLocaleString("en-US") + t(" บาท", " THB");
  const name = (b) => `${b.first} ${b.last}`;
  const starts = (b) => Date.parse(`${b.day}T${b.time}:00+07:00`);
  // Thai joins words, but a name in other letters needs a space before it.
  const called = (b, before) => before + (/^[ก-๙]/.test(b.first) ? "" : " ") + b.first;
  // The rest is due some time before the session. A booking made later than that was never late.
  const due = (b) => (b.due && b.due > Date.parse(b.created_at) ? (b.due > Date.now() ? t("ต้องจ่ายภายใน", "due ") : t("เลยกำหนดแล้ว ", "overdue since ")) + clock(b.due) : t("ต้องจ่ายก่อนนัด", "due before the session"));
  const button = (text, kind, run) => {
    const node = el("button", { type: "button", className: kind, textContent: text });
    node.onclick = () => run(node);
    return node;
  };
  const p = (textContent, className = "") => el("p", { className, textContent });
  const pick = (options, value) => {
    const node = el("select", {}, options.map(([v, text]) => el("option", { value: v, textContent: text })));
    if (value !== undefined) node.value = value;
    return node;
  };
  let me;
  let data; // the booking list
  let plan; // the calendar

  const late = (done) => (done?.calendar === false && data.calendar ? t(" แต่ปฏิทิน Google ยังไม่อัปเดต ระบบจะลองใหม่คืนนี้", " Google Calendar is not updated yet. The site tries again tonight.") : "");
  const fetchBookings = async () => (data = await call("GET", "bookings"));
  const isNext = (b) => b.status === "confirmed" && b.day && starts(b) + 3 * 3600e3 > Date.now();

  // ---- Messages the coach copies into LINE. They never mention feelings or what the client wrote. ----
  const words = {
    sure: [["ยืนยันนัด", "Appointment confirmed"], (b) => b.day, (b) => (b.lang === "en" ? `Hello ${b.first}, your Gentle Aura session with Kaew is confirmed for ${when(b, "en")} (Bangkok time). We look forward to seeing you.` : `${called(b, "สวัสดีค่ะคุณ")} แก้วยืนยันนัดเซสชัน Gentle Aura วัน${when(b, "th").replace(/^วัน/, "")} แล้ว แล้วพบกันนะคะ`) + (b.owed ? "\n\n" + rest(b) : "")],
    soon: [["เตือนก่อนถึงวันนัด", "Reminder before the session"], (b) => b.day, (b) => (b.lang === "en" ? `Hello ${b.first}, a reminder of your Gentle Aura session with Kaew on ${when(b, "en")} (Bangkok time). If you need to change anything, just reply here.` : `${called(b, "สวัสดีค่ะคุณ")} แก้วขอเตือนนัดเซสชัน Gentle Aura วัน${when(b, "th").replace(/^วัน/, "")} ถ้าต้องการเปลี่ยนอะไร ตอบกลับที่นี่ได้เลยนะคะ`)],
    pay: [["แจ้งยอดที่ต้องจ่าย", "Payment to make"], (b) => b.owed > 0 && b.link, (b) => (b.lang === "en" ? `Hello ${b.first}. ` : `${called(b, "สวัสดีค่ะคุณ")} `) + rest(b)],
    bill: [["ส่งลิงก์บิล", "Link to the bill"], (b) => b.paid > 0 && b.link, (b) => (b.lang === "en" ? `Hello ${b.first}, here is your private page with your bill: ${b.link}\nPlease do not pass the link on.` : `${called(b, "สวัสดีค่ะคุณ")} หน้าบิลส่วนตัวของคุณอยู่ที่ ${b.link}\nลิงก์นี้เป็นของคุณคนเดียว อย่าส่งต่อนะคะ`)],
    pick: [["ขอให้เลือกเวลาใหม่", "Ask for a new time"], (b) => b.status === "paid", (b) => (b.lang === "en" ? `Hello ${b.first}, your payment has arrived, but the time you chose was already taken. Which day and time would suit you?` : `${called(b, "สวัสดีค่ะคุณ")} ได้รับเงินแล้วนะคะ แต่เวลาที่เลือกไว้มีคนจองก่อน สะดวกวันและเวลาไหนบอกแก้วได้เลยค่ะ`)],
  };
  function rest(b) {
    const sum = (b.owed / 100).toLocaleString("en-US");
    const by = b.due > Date.now() ? b.due : null;
    return b.lang === "en"
      ? `${b.paid ? "The balance" : "Your payment"} of ${sum} THB is due${by ? " by " + clock(by, "en") : " now"}. Pay or open your bill here: ${b.link}`
      : `${b.paid ? "ส่วนที่เหลือ" : "ค่าเซสชัน"} ${sum} บาท ${by ? "กรุณาจ่ายภายใน" + clock(by, "th") : "จ่ายได้เลย"}ค่ะ ลิงก์จ่ายเงินและดูบิล: ${b.link}`;
  }
  function message(b, first) {
    const kinds = Object.entries(words).filter(([, [, fits]]) => fits(b));
    const kind = pick(kinds.map(([key, [label]]) => [key, t(...label)]), kinds.some(([key]) => key === first) ? first : kinds[0][0]);
    const text = el("textarea", { rows: 7 });
    (kind.onchange = () => (text.value = words[kind.value][2](b)))();
    sheet({
      title: t(called(b, "ข้อความถึง"), `Message to ${b.first}`),
      body: [field(t("เรื่อง", "About"), kind), field(t("ข้อความ แก้ได้ก่อนคัดลอก", "Message, which you can change"), text), b.email && p("", "mail")],
      act: t("คัดลอก", "Copy"),
      go: async () => {
        await navigator.clipboard.writeText(text.value).catch(() => (text.select(), document.execCommand("copy")));
        tell(t("คัดลอกแล้ว วางใน LINE ได้เลย", "Copied. Paste it into LINE."));
      },
    });
    if (b.email) $("sheet").querySelector(".mail").append(button(t("ส่งทางอีเมลแทน", "Send by email instead"), "quiet", () => location.assign(`mailto:${b.email}?subject=${encodeURIComponent("Gentle Aura")}&body=${encodeURIComponent(text.value)}`)));
  }

  // ---- What can be done with a booking ----
  const after = async (text, done) => {
    await show(true);
    tell(text + late(done));
  };
  // Day and time, from what is really free. Clients see less: not today, and not as far ahead.
  async function timePicker(ask) {
    const { days } = await call("GET", "times");
    if (!days.length) return null;
    const [best] = ask ? fitting(ask, days) : [];
    const day = pick(days.map((d) => [d.day, say(d.day)]), best?.day);
    const time = pick([]);
    (day.onchange = () => time.replaceChildren(...days.find((d) => d.day === day.value).times.map((x) => el("option", { value: x, textContent: x }))))();
    if (best) time.value = best.time;
    return { fields: el("div", { className: "pair" }, field(t("วัน", "Day"), day), field(t("เวลาเริ่ม", "Start time"), time)), value: () => ({ day: day.value, time: time.value }) };
  }
  const noTimes = () => tell(t("ไม่มีเวลาว่าง เปิดเวลาเพิ่มในปฏิทินก่อน", "There are no open times. Open one in the calendar first."));
  async function move(b, ask) {
    const times = await timePicker(ask);
    if (!times) return noTimes();
    sheet({
      title: t("เปลี่ยนเวลา", "Change time"),
      body: [p(name(b) + (b.day ? t(" เดิม ", ", now ") + when(b) : "")), times.fields],
      act: t("บันทึกเวลาใหม่", "Save new time"),
      go: async () => {
        const done = await call("POST", `bookings/${b.id}/time`, times.value());
        await after(t("เปลี่ยนเวลาแล้ว อย่าลืมบอกลูกค้า", "Time changed. Remember to tell the client."), done);
        const now = data.bookings.find((x) => x.id === b.id);
        if (now?.day) message(now, "sure");
        return "stay";
      },
    });
  }
  const payName = (b, i) => (i ? t("ส่วนที่เหลือ", "Balance") : b.payments[0].amount < b.total ? t("มัดจำ", "Deposit") : t("เต็มจำนวน", "Full price"));
  const money = (value) => el("input", { type: "number", inputMode: "decimal", min: "1", step: "0.01", value: value / 100 });
  function refund(b) {
    const attempt = crypto.randomUUID(); // pressing twice still refunds once
    const sum = money(b.left);
    const off = el("input", { type: "checkbox", checked: b.status !== "cancelled" });
    const by = (method) => b.payments.some((x) => x.method === method);
    sheet({
      title: t("คืนเงิน", "Refund"),
      body: [
        p(t(`${name(b)} คืนได้อีก ${baht(b.left)}`, `${name(b)}: up to ${baht(b.left)} can go back`)),
        field(t("จำนวนเงินที่คืน (บาท)", "Amount to refund (THB)"), sum, t("คุณเป็นคนตัดสินใจ ใส่จำนวนเท่าไรก็ได้ ลูกค้าจ่ายมา: ", "It is your decision, for any amount. They paid: ") + b.payments.map((x, i) => `${payName(b, i)} ${baht(x.amount)}`).join(", ")),
        by("transfer") && p(t("ส่วนที่ลูกค้าโอนเข้าบัญชีคุณ คุณต้องโอนคืนเอง ระบบแค่จดไว้ให้", "You need to send back the bank transfer part yourself. The site only writes it down."), "tbc"),
        by("promptpay") && p(t(`Stripe จะส่งอีเมลไปที่ ${b.email} เพื่อขอบัญชีธนาคารของลูกค้า แล้วจึงโอนคืน`, `Stripe emails ${b.email} to ask for a bank account, then sends the money.`)),
        by("card") && p(t("เงินจากบัตรจะกลับไปที่บัตรเดิม", "Card payments go back to the same card.")),
        (by("card") || by("promptpay")) && p(t("ค่าธรรมเนียม Stripe ของยอดเดิมไม่ได้คืนให้คุณ", "Stripe does not return its original fee to you.")),
        b.status !== "cancelled" && tick(t("ยกเลิกนัดนี้ด้วย และเปิดเวลาให้คนอื่นจอง", "Also cancel this appointment and open the time"), off),
      ],
      act: t("คืนเงิน", "Refund"),
      danger: true,
      go: async () => {
        const done = await call("POST", `bookings/${b.id}/refund`, { amount: Math.round(sum.value * 100), attempt, cancel: b.status !== "cancelled" && off.checked });
        await after(t("ส่งคำขอคืนเงินแล้ว", "Refund sent."), done);
      },
    });
  }
  function gotTransfer(b) {
    const attempt = crypto.randomUUID();
    const sum = money(b.total - b.paid);
    sheet({
      title: t("ลูกค้าโอนเงินให้แล้ว", "Paid by bank transfer"),
      body: [p(t(`${name(b)} ยังต้องจ่าย ${baht(b.total - b.paid)}`, `${name(b)} still has ${baht(b.total - b.paid)} to pay`)), field(t("เงินที่เข้าบัญชีคุณแล้ว (บาท)", "Money in your account (THB)"), sum, t("ดูยอดในแอปธนาคารก่อน อย่าดูแค่สลิป", "Check your banking app first, not only the slip."))],
      act: t("บันทึกว่าได้รับแล้ว", "Save as received"),
      go: async () => {
        const done = await call("POST", `bookings/${b.id}/paid`, { amount: Math.round(sum.value * 100), attempt });
        await after(t("บันทึกแล้ว", "Saved."), done);
      },
    });
  }
  const cancel = (b) =>
    sheet({
      title: t("ยกเลิกการจองนี้ไหม", "Cancel this booking?"),
      body: [p(`${name(b)}${b.day ? ", " + when(b) : ""}`), p(t("เวลานี้จะเปิดให้คนอื่นจอง", "The time opens for others.")), b.left > 0 && p(t("การยกเลิกไม่ได้คืนเงิน ถ้าจะคืน ใช้ปุ่มคืนเงินแทน", "This does not return any money. To do that, use Refund instead."), "tbc")],
      act: t("ยกเลิกการจอง", "Cancel booking"),
      close: t("ไม่ยกเลิก", "Keep it"),
      danger: true,
      go: async () => after(t("ยกเลิกแล้ว", "Cancelled."), await call("POST", "bookings/" + b.id, { status: "cancelled" })),
    });
  const eraseClient = (b) =>
    sheet({
      title: t("ลบข้อมูลของคนนี้ถาวรไหม", "Erase this client for good?"),
      body: [p(name(b)), p(t("ชื่อ เบอร์ อีเมล ข้อความ นัด และรายการจ่ายเงินของการจองนี้จะหายไป กู้คืนไม่ได้", "The name, phone, email, message, appointment and payments of this booking go. They cannot be brought back.")), b.payments.some((x) => x.method === "transfer") && p(t("รายการโอนเงินมีเก็บไว้ที่นี่ที่เดียว ดาวน์โหลดข้อมูลไว้ก่อนถ้าต้องใช้ทำบัญชี", "Bank transfers are written down only here. Download a copy first if you need it for your accounts."), "tbc"), b.left > 0 && p(t("หลังลบแล้ว จะคืนเงินได้ใน Stripe เท่านั้น", "After this, refunds can only be made in Stripe."), "tbc")],
      act: t("ลบถาวร", "Erase for good"),
      close: t("ไม่ลบ", "Keep it"),
      danger: true,
      go: async () => after(t("ลบแล้ว", "Erased."), await call("DELETE", "bookings/" + b.id)),
    });
  const read = async (b) => {
    const { message } = await call("GET", `bookings/${b.id}/message`);
    sheet({ title: t(`${b.first}เขียนไว้ว่า`, `${b.first} wrote`), body: [p(message || t("ลบไปแล้ว", "Already erased"), "said"), p(t(`คุณเห็นคนเดียว การเปิดอ่านถูกจดไว้ และข้อความจะลบเองหลังวันนัด ${data.keep} วัน`, `Only you can see this. Opening it is written down, and it is erased ${data.keep} days after the session.`), "small")] });
  };
  async function copyOf(b) {
    const file = await call("GET", `bookings/${b.id}/copy`);
    if (desk.demo) return tell(t("ของจริงจะได้ไฟล์ข้อมูลของลูกค้าคนนี้", "The real one gives you a file with this client's data."));
    const link = el("a", { href: URL.createObjectURL(file), download: `gentle-aura-${b.id.slice(0, 8)}.txt` });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60e3);
    tell(t("ดาวน์โหลดแล้ว ส่งให้ลูกค้าคนนี้เท่านั้น แล้วลบไฟล์ออกจากเครื่อง", "Downloaded. Send it only to this client, then delete the file from your device."));
  }
  async function add(ask) {
    const times = await timePicker(ask);
    if (!times) return noTimes();
    const attempt = crypto.randomUUID();
    const input = (type, autocomplete = "off") => el("input", { type, autocomplete, maxLength: type === "tel" ? 20 : 120 });
    const [first, last, phone, email] = [input("text"), input("text"), input("tel"), input("email")];
    const lang = pick([["th", "ไทย"], ["en", "English"]]);
    const paid = pick([["0", data.payment === "stripe" ? t("ยังไม่จ่าย จะส่งลิงก์จ่ายเงินให้", "Not yet, I will send a payment link") : t("ยังไม่จ่าย", "Not yet")], ["all", t(`โอนแล้ว ครบ ${baht(data.price)}`, `By transfer, all ${baht(data.price)}`)], ["part", t("โอนแล้ว บางส่วน", "By transfer, part of it")]]);
    const sum = money(500000);
    const part = field(t("เงินที่เข้าบัญชีแล้ว (บาท)", "Money in your account (THB)"), sum);
    (paid.onchange = () => (part.hidden = paid.value !== "part"))();
    const consent = el("input", { type: "checkbox" });
    if (ask) {
      const [one, ...more] = ask.name.trim().split(/\s+/);
      [first.value, last.value, lang.value] = [one, more.join(" "), ask.lang];
      if (ask.contact_kind !== "line") (ask.contact_kind === "phone" ? phone : email).value = ask.contact;
    }
    sheet({
      title: t("เพิ่มการจอง", "Add a booking"),
      body: [
        ask && p(t("ขอไว้: ", "Asked for: ") + wishes(ask)),
        ask?.contact_kind === "line" && p("LINE: " + ask.contact),
        times.fields,
        el("div", { className: "pair" }, field(t("ชื่อ", "First name"), first), field(t("นามสกุล", "Last name"), last)),
        field(t("เบอร์โทร", "Phone"), phone),
        field(t("อีเมล", "Email"), email, data.payment === "stripe" ? t("ต้องมีถ้าจะจ่ายผ่านลิงก์ บิลจะส่งไปที่นี่", "Needed to pay by link. The bill goes there.") : t("ไม่มีก็ได้", "Optional")),
        field(t("ภาษาของลูกค้า", "Client's language"), lang),
        field(t("จ่ายเงินแล้วหรือยัง", "Paid?"), paid),
        part,
        tick(t("ลูกค้ารู้แล้วว่าเราเก็บข้อมูลเหล่านี้ และอ่านนโยบายความเป็นส่วนตัวได้ที่เว็บ", "The client knows that we keep these details and where to read the privacy policy"), consent),
      ],
      act: t("เพิ่มการจอง", "Add booking"),
      go: async () => {
        const satang = paid.value === "all" ? data.price : paid.value === "part" ? Math.round(sum.value * 100) : 0;
        if (paid.value === "part" && !satang) throw new Error("amount");
        const done = await call("POST", "bookings", { ...times.value(), first: first.value, last: last.value, phone: phone.value, email: email.value.trim(), lang: lang.value, paid: satang, consent: consent.checked, attempt, ...(ask && { ask: ask.id }) });
        await after(t("เพิ่มแล้ว", "Added."), done);
        const made = data.bookings.find((b) => b.id === done.id);
        if (made) message(made, made.owed ? "pay" : "sure");
        return "stay";
      },
    });
  }

  // ---- Clients whom no free time suits, and what they asked for ----
  const parts = { morning: ["เช้า", "morning"], afternoon: ["บ่าย", "afternoon"], evening: ["เย็น", "evening"] };
  const partOf = (time) => (time < "12:00" ? "morning" : time < "17:00" ? "afternoon" : "evening");
  const weekday = (d, style = "long") => new Date(Date.UTC(2026, 1, 1 + d)).toLocaleDateString(inLang(desk.lang), { timeZone: "UTC", weekday: style });
  const wishes = (a) =>
    [
      a.days.length ? a.days.map((d) => weekday(d)).join(", ") : t("วันไหนก็ได้", "any day"),
      a.times.length ? a.times.map((x) => t(...(parts[x] ?? [x, x]))).join(", ") : t("เวลาไหนก็ได้", "any time"),
      a.earliest && t("ตั้งแต่ ", "from ") + say(a.earliest, desk.lang, { weekday: undefined, year: "numeric" }),
    ].filter(Boolean).join(t(" / ", " / "));
  // Free times that match, the soonest of each day first.
  const fitting = (a, days) =>
    days
      .filter((d) => (!a.earliest || d.day >= a.earliest) && (!a.days.length || a.days.includes(new Date(d.day + "T00:00:00Z").getUTCDay())))
      .flatMap((d) => d.times.filter((x) => !a.times.length || a.times.includes(partOf(x))).slice(0, 1).map((time) => ({ day: d.day, time })));
  async function answer(a) {
    const found = fitting(a, (await call("GET", "times")).days).slice(0, 3);
    const list = found.map((x) => "- " + when(x, a.lang)).join("\n");
    const hello = a.lang === "en" ? `Hello ${a.name}, thank you for asking Gentle Aura for another time.` : `สวัสดีค่ะ${called({ first: a.name }, "คุณ")} ขอบคุณที่แจ้งวันเวลาที่สะดวกไว้กับ Gentle Aura นะคะ`;
    const text = el("textarea", { rows: 9, value: hello + "\n\n" + (found.length ? (a.lang === "en" ? `Kaew can see you at one of these times (Bangkok time):\n${list}\n\nWhich one suits you?` : `แก้วว่างตามเวลานี้ค่ะ\n${list}\n\nสะดวกเวลาไหนบอกได้เลยนะคะ`) : a.lang === "en" ? "Which day and time would suit you best?" : "สะดวกวันและเวลาไหนที่สุดคะ") });
    sheet({
      title: t(called({ first: a.name }, "ตอบ"), `Reply to ${a.name}`),
      body: [
        p((a.contact_kind === "line" ? "LINE: " : "") + a.contact),
        found.length ? null : p(t("ยังไม่มีเวลาว่างที่ตรงกับที่ขอ เปิดเวลาเพิ่มได้ในปฏิทิน", "No free time matches yet. You can open one in the calendar."), "tbc"),
        field(t("ข้อความ แก้ได้ก่อนคัดลอก", "Message, which you can change"), text, found.length ? t("เวลาเหล่านี้ยังไม่ได้กันไว้ให้ จนกว่าจะเพิ่มการจอง", "These times are not held until you add the booking.") : ""),
      ],
      act: t("คัดลอก", "Copy"),
      go: async () => {
        await navigator.clipboard.writeText(text.value).catch(() => (text.select(), document.execCommand("copy")));
        tell(t("คัดลอกแล้ว", "Copied."));
      },
    });
  }
  const book = (a) => {
    const b = data.bookings.find((x) => x.id === a.booking && x.status !== "cancelled");
    return b ? move(b, a) : add(a);
  };
  const readAsk = async (a) => {
    const { message } = await call("GET", `asks/${a.id}/note`);
    sheet({ title: t(called({ first: a.name }, "ข้อความจาก"), `${a.name} wrote`), body: [p(message, "said"), p(t("คุณเห็นคนเดียว และการเปิดอ่านถูกจดไว้", "Only you can see this. Opening it is written down."), "small")] });
  };
  function askCard(a) {
    const b = data.bookings.find((x) => x.id === a.booking);
    return el(
      "li",
      { id: safeName(a.id) },
      el("div", { className: "head" }, el("h3", { textContent: a.name }), el("span", { className: "state", textContent: a.done_at ? t("จัดการแล้ว", "Done") : t("รอคำตอบ", "Waiting for an answer") })),
      p(wishes(a), "at"),
      el("p", {}, a.contact_kind === "line" ? "LINE: " + a.contact : el("a", { href: (a.contact_kind === "phone" ? "tel:" : "mailto:") + a.contact, textContent: a.contact })),
      p(t("ส่งมาเมื่อ", "Sent ") + clock(Date.parse(a.created_at)) + (b?.paid ? t(" จ่ายเงินแล้ว ", ", has paid ") + baht(b.paid) : "")),
      el(
        "div",
        { className: "acts" },
        !a.done_at && act(b && b.status !== "cancelled" ? t("เลือกเวลาให้", "Choose a time") : t("เพิ่มการจอง", "Add the booking"), "btn small", () => book(a)),
        !a.done_at && act(t("ข้อความตอบ", "Reply"), "quiet", () => answer(a)),
        a.said ? act(t("อ่านข้อความจากลูกค้า", "Read their message"), "quiet", () => readAsk(a)) : null,
        act(a.done_at ? t("เปิดคำขออีกครั้ง", "Open it again") : t("จัดการแล้ว", "Mark as done"), "quiet", async () => {
          await call("POST", `asks/${a.id}/done`, { done: !a.done_at });
          await after(t("บันทึกแล้ว", "Saved."));
        }),
        act(t("ลบข้อมูล", "Erase"), "quiet", () =>
          sheet({ title: t("ลบคำขอนี้ถาวรไหม", "Erase this request for good?"), body: [p(a.name), p(t("ชื่อ ช่องทางติดต่อ และข้อความจะหายไป กู้คืนไม่ได้", "The name, contact and message go. They cannot be brought back."))], act: t("ลบถาวร", "Erase for good"), close: t("ไม่ลบ", "Keep it"), danger: true, go: async () => after(t("ลบแล้ว", "Erased."), await call("DELETE", "asks/" + a.id)) })),
      ),
    );
  }

  // ---- One booking ----
  const states = () => ({
    started: t("ลงทะเบียนแล้ว ยังไม่ชำระเงิน", "Registered, not paid"),
    paid: t("จ่ายแล้ว รอเลือกเวลาใหม่ เพราะเวลาเดิมมีคนจองไปก่อน", "Paid, needs a new time because the first one was taken"),
    booked: t("รอตรวจสลิป", "Slip to check"),
    confirmed: t("ยืนยันแล้ว", "Confirmed"),
    cancelled: t("ยกเลิกแล้ว", "Cancelled"),
  });
  const refundState = ({ state, reason, answer_by }) =>
    ({
      requires_action: t("รอลูกค้ากรอกบัญชีธนาคารในอีเมลจาก Stripe", "waiting for the client's bank account, in Stripe's email") + (answer_by ? t(" ภายใน", " by ") + say(answer_by.slice(0, 10), desk.lang, { weekday: undefined }) : ""),
      pending: t("กำลังโอนคืน", "on its way"),
      succeeded: t("คืนแล้ว", "done"),
      failed: t("ไม่สำเร็จ เงินยังอยู่ใน Stripe ลองคืนใหม่หรือโอนให้ลูกค้าเอง", "failed, the money is still in Stripe. Try again or send it yourself") + (reason === "insufficient_funds" ? t(" สาเหตุคือยอดใน Stripe ไม่พอ", " (not enough money in Stripe)") : ""),
      canceled: t("ยกเลิกคำขอแล้ว", "request cancelled"),
    })[state] ?? state;
  const act = (text, kind, run) => button(text, kind, (node) => {
    node.disabled = true;
    Promise.resolve(run()).catch((error) => tell(why(error))).finally(() => (node.disabled = false));
  });
  const safeName = (id) => "b-" + id;
  function card(b) {
    const alive = ["paid", "booked", "confirmed"].includes(b.status);
    const how = { transfer: t("โอนเงิน", "bank transfer"), promptpay: "PromptPay", card: t("บัตร", "card") };
    return el(
      "li",
      { id: safeName(b.id) },
      el("div", { className: "head" }, el("h3", { textContent: name(b) }), el("span", { className: "state " + b.status, textContent: states()[b.status] })),
      b.day && p(when(b), "at"),
      b.wants && p(when(b.wants) + (b.held ? t(" กันเวลาไว้ให้ระหว่างชำระเงิน", ", held while they pay") : t(" หมดเวลาที่กันไว้แล้ว คนอื่นจองได้", ", no longer held"))),
      alive && data.calendar && !b.in_calendar && p(t("ยังไม่ขึ้นในปฏิทิน Google ระบบจะลองใหม่คืนนี้", "Not in Google Calendar yet. The site tries again tonight."), "tbc"),
      el("p", {}, el("a", { href: "tel:" + b.phone, textContent: b.phone }), b.email && [" ", el("a", { href: "mailto:" + b.email, textContent: b.email })]),
      b.payments.map((x, i) => el("p", {}, t("จ่าย", "Paid: ") + `${payName(b, i)} ${baht(x.amount)}` + (how[x.method] ? ` (${how[x.method]})` : "") + " ", x.method !== "transfer" && el("a", { href: globalThis.demoReceipt?.(b, i) ?? `/admin/api/bookings/${b.id}/receipt?payment=${x.id}`, target: desk.demo ? "" : "_blank", rel: "noopener", textContent: t("เปิดบิล", "Open bill") }))),
      b.owed > 0 && p(t(`ค้าง ${baht(b.owed)}`, `Owes ${baht(b.owed)}`) + t(" ", ", ") + due(b), "tbc"),
      b.status === "cancelled" && b.paid > 0 && !b.refunds.length && p(t("ยังไม่ได้คืนเงิน", "Not refunded")),
      b.refunds.map((r) => p(t(`คืนเงิน ${baht(r.amount)}: `, `Refund ${baht(r.amount)}: `) + refundState(r), r.state === "failed" ? "tbc" : "")),
      el(
        "div",
        { className: "acts" },
        b.status === "booked" && act(t("ได้รับเงินแล้ว ยืนยันนัด", "Money received, confirm"), "btn small", async () => after(t("ยืนยันแล้ว อย่าลืมบอกลูกค้า", "Confirmed. Remember to tell the client."), await call("POST", "bookings/" + b.id, { status: "confirmed" }))),
        alive && Object.values(words).some(([, fits]) => fits(b)) && act(t("ข้อความ LINE", "LINE message"), "btn small", () => message(b, b.status === "paid" ? "pick" : b.owed && !b.paid ? "pay" : "sure")),
        alive && act(b.day ? t("เปลี่ยนเวลา", "Change time") : t("เลือกเวลาให้", "Choose a time"), "quiet", () => move(b)),
        b.said ? act(t("อ่านข้อความจากลูกค้า", "Read their message"), "quiet", () => read(b)) : null,
        b.slip ? act(t("ดูสลิป", "See slip"), "quiet", () => sheet({ title: t("สลิป", "Slip"), body: [el("img", { className: "slip", alt: t("สลิปโอนเงิน", "Transfer slip"), src: globalThis.demoSlip?.(b.id) ?? `/admin/api/bookings/${b.id}/slip` })] })) : null,
      ),
      el(
        "details",
        {},
        el("summary", { textContent: t("เพิ่มเติม", "More") }),
        el(
          "div",
          { className: "acts" },
          (b.owed > 0 || (b.status === "started" && data.payment === "stripe")) && act(t("ลูกค้าโอนเงินให้แล้ว", "Paid by transfer"), "quiet", () => gotTransfer(b)),
          b.left > 0 && act(t("คืนเงิน", "Refund"), "quiet", () => refund(b)),
          b.status !== "cancelled" && act(t("ยกเลิกการจอง", "Cancel booking"), "quiet", () => cancel(b)),
          act(t("ดาวน์โหลดข้อมูลให้ลูกค้า", "Download their data"), "quiet", () => copyOf(b)),
          act(t("ลบข้อมูล", "Erase"), "quiet", () => eraseClient(b)),
        ),
      ),
    );
  }

  // ---- Bookings ----
  const groups = [
    ["check", ["รอตรวจสลิป", "Slips to check"], (b) => b.status === "booked", () => data.payment === "slip"],
    ["next", ["นัดที่จะถึง", "Coming up"], isNext, () => true],
    ["owing", ["ค้างจ่าย", "Owes money"], (b) => b.status === "confirmed" && b.owed > 0, () => true],
    ["wait", ["ต้องเลือกเวลาใหม่", "Needs a time"], (b) => b.status === "paid"],
    ["half", ["ยังไม่ชำระ", "Not paid"], (b) => b.status === "started", () => true],
    ["back", ["คืนเงิน", "Refunds"], (b) => b.refunds.length || (b.status === "cancelled" && b.left > 0)],
    ["past", ["ผ่านไปแล้ว", "Past"], (b) => b.status === "confirmed" && b.day && !isNext(b), () => true],
    ["off", ["ยกเลิก", "Cancelled"], (b) => b.status === "cancelled", () => true],
  ];
  let open = "next";
  let search = "";
  function bookingsPage() {
    const waiting = data.asks.filter((a) => !a.done_at).length;
    const asked = ["asks", ["ขอเวลาอื่น", "Asked for a time"], null, () => true];
    const shown = [asked, ...groups].filter(([, , has, always]) => always?.() || data.bookings.some(has));
    shown.splice(1, 0, ...shown.splice(0, 1));
    if (!shown.some(([key]) => key === open)) open = "next";
    const list = el("ul", { className: "cards" });
    const tabs = el("div", { className: "tabs", role: "group", ariaLabel: t("เลือกรายการที่จะดู", "Choose what to see") });
    const fill = () => {
      if (open === "asks" && !search.trim()) {
        tabs.hidden = false;
        const asks = data.asks.toSorted((a, b) => !!a.done_at - !!b.done_at || a.created_at.localeCompare(b.created_at));
        return list.replaceChildren(...(asks.length ? asks.map(askCard) : [el("li", {}, p(t("ยังไม่มีใครขอเวลาอื่น", "Nobody has asked for another time.")))]));
      }
      const word = search.trim().toLowerCase();
      const digits = word.replace(/\D/g, "");
      const has = word ? (b) => name(b).toLowerCase().includes(word) || b.email.toLowerCase().includes(word) || (digits.length > 2 && b.phone.includes(digits)) : shown.find(([key]) => key === open)[2];
      const back = !word && ["past", "off", "half"].includes(open) ? -1 : 1;
      const found = data.bookings.filter(has).sort((a, b) => back * ((a.day ?? "") + a.time).localeCompare((b.day ?? "") + b.time));
      tabs.hidden = !!word;
      const asks = word ? data.asks.filter((a) => a.name.toLowerCase().includes(word) || a.contact.toLowerCase().includes(word)) : [];
      list.replaceChildren(...(found.length + asks.length ? [...asks.map(askCard), ...found.map(card)] : [el("li", {}, p(word ? t("ไม่พบ", "Nothing found") : t("ไม่มีรายการ", "Nothing here")))]));
    };
    tabs.append(...shown.map(([key, label, has]) => {
      const node = button(`${t(...label)} ${has ? data.bookings.filter(has).length : waiting}`, "", () => {
        open = key;
        for (const other of tabs.children) other.ariaPressed = String(other === node);
        fill();
      });
      node.ariaPressed = String(key === open);
      return node;
    }));
    const find = el("input", { type: "search", id: "find", value: search, placeholder: t("ค้นหาชื่อ เบอร์ หรืออีเมล", "Find a name, phone or email"), ariaLabel: t("ค้นหา", "Find") });
    find.oninput = () => {
      search = find.value;
      fill();
    };
    fill();
    return [top(t("การจอง", "Bookings"), act(t("เพิ่มการจอง", "Add a booking"), "btn small", () => add())), find, tabs, list];
  }
  const top = (title, ...more) => el("div", { className: "top" }, el("h1", { textContent: title }), more);
  const goTo = (b) => {
    search = "";
    open = b.contact_kind ? "asks" : groups.find(([key, , has]) => key !== "owing" && has(b))?.[0] ?? "next";
    location.hash === "#bookings" ? show() : (location.hash = "bookings");
    goTo.id = b.id;
  };

  // ---- Today ----
  function todayPage() {
    const next = data.bookings.filter(isNext).sort((a, b) => starts(a) - starts(b));
    const [first, ...others] = next;
    const away = first && Math.round((starts(first) - Date.now()) / 60e3);
    const soon = !first ? "" : away <= 0 ? t("กำลังอยู่ในเซสชัน", "Session under way") : first.day === today() ? t(`วันนี้ อีก ${away < 60 ? away + " นาที" : Math.round(away / 60) + " ชั่วโมง"}`, `Today, in ${away < 60 ? away + " minutes" : Math.round(away / 60) + " hours"}`) : first.day === today(1) ? t("พรุ่งนี้", "Tomorrow") : t("นัดถัดไป", "Next session");
    const jobs = data.bookings.flatMap((b) => {
      const row = (text, more, kind, label, run) => [{ sort: b.due ?? 0, node: el("li", {}, el("div", {}, el("b", { textContent: text }), el("small", { textContent: more })), act(label, kind, run)) }];
      if (b.status === "booked") return row(t(`ตรวจสลิปของ${b.first}`, `Check ${b.first}'s slip`), when(b), "btn small", t("เปิดดู", "Open"), () => goTo(b));
      if (b.status === "paid" && data.asks.some((x) => x.booking === b.id && !x.done_at)) return []; // their request is in the list already
      if (b.status === "paid") return row(t(`${b.first}จ่ายแล้ว แต่ยังไม่มีเวลานัด`, `${b.first} has paid but has no time`), t("เวลาเดิมมีคนจองไปก่อน", "The first time was taken"), "btn small", t("เลือกเวลาให้", "Choose a time"), () => move(b));
      if (b.refunds.at(-1)?.state === "failed") return row(t(`คืนเงินให้${b.first}ไม่สำเร็จ`, `The refund to ${b.first} failed`), baht(b.refunds.at(-1).amount), "btn small", t("เปิดดู", "Open"), () => goTo(b));
      if (isNext(b) && b.owed > 0 && (b.by_hand && !b.paid ? true : !b.due || b.due - Date.now() < 4 * 864e5)) return row(t(`${b.first}ยังค้าง ${baht(b.owed)}`, `${b.first} still owes ${baht(b.owed)}`), due(b), "btn small", t("ข้อความเตือน", "Reminder"), () => message(b, "pay"));
      return [];
    }).sort((a, b) => a.sort - b.sort).map((x) => x.node);
    for (const a of data.asks) if (!a.done_at) jobs.push(el("li", {}, el("div", {}, el("b", { textContent: t(`${a.name}ขอเวลาอื่น`, `${a.name} asked for another time`) }), el("small", { textContent: wishes(a) })), act(t("เปิดดู", "Open"), "btn small", () => goTo(a))));
    return [
      top(say(today()), act(t("เพิ่มการจอง", "Add a booking"), "btn small", () => add())),
      el(
        "div",
        { className: "halves" },
        first
          ? el("section", { className: "next" }, p(soon), el("h2", { textContent: `${first.time} ${name(first)}` }), p(first.day === today() ? "" : say(first.day)), p(first.owed ? t(`ค้าง ${baht(first.owed)}`, `Owes ${baht(first.owed)}`) : t("จ่ายครบแล้ว", "Paid in full")), el("div", { className: "acts" }, act(t("เปิดการจอง", "Open booking"), "btn small", () => goTo(first)), act(t("ข้อความ LINE", "LINE message"), "quiet", () => message(first, "soon"))))
          : el("section", { className: "next" }, el("h2", { textContent: t("ยังไม่มีนัด", "No sessions yet") }), p(t("เมื่อมีคนจอง นัดจะขึ้นที่นี่", "When someone books, it appears here."))),
        el("section", {}, el("h2", { textContent: t("รอคุณจัดการ", "Needs you") }), jobs.length ? el("ul", { className: "rows" }, jobs) : p(t("ไม่มีอะไรค้าง", "Nothing is waiting."))),
      ),
      others.length > 0 && el("section", {}, el("h2", { textContent: t("นัดต่อไป", "After that") }), el("ul", { className: "rows" }, others.slice(0, 6).map((b) => el("li", {}, el("div", {}, el("b", { textContent: name(b) }), el("small", { textContent: when(b) + (b.owed ? t(`, ค้าง ${baht(b.owed)}`, `, owes ${baht(b.owed)}`) : "") })), act(t("เปิด", "Open"), "quiet", () => goTo(b)))))),
      !data.calendar && p(t("ยังไม่ได้เชื่อม Google Calendar", "Google Calendar is not connected."), "tbc"),
    ];
  }

  // ---- Calendar ----
  let from = 0;
  function calendarPage() {
    const names = { open: t("ว่าง", "Open"), closed: t("ปิด", "Closed"), busy: t("ไม่ว่างใน Google", "Busy in Google"), past: t("ผ่านไปแล้ว", "Past"), held: t("กำลังจ่ายเงิน", "Paying now") };
    const redraw = async (text, y = scrollY) => {
      await show(true);
      scrollTo(0, y);
      if (text) tell(text);
    };
    const slot = (day, x) => {
      const node = act("", "slot-" + x.state, async () => {
        if (x.state === "booked") return goTo(data.bookings.find((b) => b.id === x.booking) ?? {});
        const open = x.state === "closed";
        await call("POST", "calendar/slot", { day: day.day, time: x.time, open });
        await redraw(open ? t(`เปิด ${say(day.day)} ${x.time} แล้ว`, `Opened ${say(day.day)}, ${x.time}`) : t(`ปิด ${say(day.day)} ${x.time} แล้ว กดอีกครั้งเพื่อเปิด`, `Closed ${say(day.day)}, ${x.time}. Press again to open it.`));
      });
      node.append(el("b", { textContent: x.time }), " ", x.state === "booked" ? `${x.first} ${x.last}` : names[x.state]);
      if (["past", "held", "busy"].includes(x.state)) node.disabled = true;
      return node;
    };
    const oneMore = (day) => {
      const time = el("input", { type: "time", step: 300, value: "10:00" });
      sheet({ title: t("เปิดเวลาพิเศษ", "Open an extra time"), body: [p(say(day)), field(t("เวลาเริ่ม", "Start time"), time)], act: t("เปิดเวลานี้", "Open this time"), go: async () => {
        await call("POST", "calendar/slot", { day, time: time.value, open: true });
        await redraw(t("เปิดแล้ว", "Opened."));
      } });
    };
    const week = plan.days.slice(from, from + 7);
    const step = (n) => {
      from = Math.max(0, from + n);
      draw();
    };
    const nav = el("div", { className: "steps" }, button(t("ก่อนหน้า", "Earlier"), "quiet", () => step(-7)), el("span", { textContent: `${say(week[0].day, desk.lang, { weekday: undefined })} - ${say(week.at(-1).day, desk.lang, { weekday: undefined })}` }), button(t("ถัดไป", "Later"), "quiet", () => step(7)));
    nav.firstChild.disabled = from === 0;
    nav.children[2].disabled = from + 7 >= plan.days.length;
    const jump = el("input", { type: "date", id: "jump", min: plan.days[0].day, max: plan.days.at(-1).day, value: week[0].day });
    jump.onchange = () => {
      const at = plan.days.findIndex((d) => d.day === jump.value);
      if (at >= 0) (from = at), draw();
    };
    nav.append(el("label", { htmlFor: "jump", textContent: t("ไปวันที่", "Go to") }), jump);

    // Usual hours are changed here and saved together.
    const openDays = new Set(plan.openDays);
    const times = new Set(plan.times);
    const chips = el("div", { className: "tabs" });
    const save = act(t("บันทึกเวลาทำงาน", "Save usual hours"), "btn small", async () => {
      await call("POST", "calendar/hours", { openDays: [...openDays], times: [...times] });
      await redraw(t("บันทึกแล้ว นัดที่จองไว้ไม่เปลี่ยน", "Saved. Existing appointments stay as they are."));
    });
    const drawTimes = () => chips.replaceChildren(
      ...[...times].sort().map((x) => button(t(`${x} เอาออก`, `${x} remove`), "", () => (times.delete(x), drawTimes()))),
      button(t("เพิ่มเวลา", "Add a time"), "plain", () => {
        const time = el("input", { type: "time", step: 300 });
        sheet({ title: t("เพิ่มเวลาเริ่ม", "Add a start time"), body: [field(t("เวลาเริ่ม", "Start time"), time)], act: t("เพิ่ม", "Add"), go: async () => {
          if (!time.value) throw new Error("times");
          times.add(time.value);
          drawTimes();
        } });
      }),
    );
    drawTimes();
    const weekdays = el("div", { className: "tabs" }, [1, 2, 3, 4, 5, 6, 0].map((d) => {
      const node = button(weekday(d, "short"), "", () => {
        openDays.has(d) ? openDays.delete(d) : openDays.add(d);
        node.ariaPressed = String(openDays.has(d));
      });
      node.ariaPressed = String(openDays.has(d));
      return node;
    }));
    const rest = () => {
      const day = (value) => el("input", { type: "date", min: today(), value });
      const [first, last, note] = [day(today(1)), day(today(1)), el("input", { type: "text", maxLength: 80 })];
      first.onchange = () => last.value < first.value && (last.value = first.value);
      sheet({ title: t("เพิ่มวันหยุด", "Add days off"), body: [el("div", { className: "pair" }, field(t("วันแรก", "First day"), first), field(t("วันสุดท้าย", "Last day"), last)), field(t("เรียกว่า (ไม่ใส่ก็ได้)", "Name (optional)"), note, t("เห็นเฉพาะในหลังบ้าน", "Seen only in the back office."))], act: t("ปิดวันเหล่านี้", "Close these days"), go: async () => {
        const { booked } = await call("POST", "calendar/off", { first: first.value, last: last.value, note: note.value });
        await redraw(t("เพิ่มวันหยุดแล้ว", "Days off added.") + (booked ? t(` มีนัดอยู่แล้ว ${booked} นัดในช่วงนี้ และยังไม่ถูกยกเลิก`, ` ${booked} appointment${booked > 1 ? "s" : ""} already in this period stay${booked > 1 ? "" : "s"} booked.`) : ""));
      } });
    };
    return [
      top(t("ปฏิทิน", "Calendar"), act(t("เพิ่มการจอง", "Add a booking"), "btn small", () => add())),
      p(t(`กดเวลาว่างเพื่อปิด กดเวลาที่ปิดเพื่อเปิด ลูกค้าจองล่วงหน้าได้ตั้งแต่ ${plan.clients.notice} ถึง ${plan.clients.ahead} วัน`, `Press an open time to close it, or a closed one to open it. Clients can book from ${plan.clients.notice} to ${plan.clients.ahead} days ahead.`)),
      plan.google === false && p(t("ตอนนี้อ่าน Google Calendar ไม่ได้ ลูกค้าจึงยังเลือกเวลาไม่ได้", "Google Calendar cannot be read right now, so clients cannot choose a time."), "tbc"),
      nav,
      el("ul", { className: "agenda" }, week.map((day) => {
        const off = plan.off.find((o) => o.id === day.off);
        return el("li", {}, el("div", {}, el("b", { textContent: say(day.day, desk.lang, { month: "short" }) }), off && el("small", { textContent: off.note || t("วันหยุด", "Day off") })), el("div", { className: "times" }, day.times.map((x) => slot(day, x)), act(t("เวลาอื่น", "Other time"), "quiet", () => oneMore(day.day))));
      })),
      el("div", { className: "halves" },
        el("section", {}, el("h2", { textContent: t("เวลาทำงานปกติ", "Usual hours") }), p(t("วันที่เปิดทุกสัปดาห์", "Days open every week")), weekdays, p(t("เวลาเริ่ม", "Start times")), chips, save),
        el("section", {}, el("h2", { textContent: t("วันหยุด", "Days off") }), plan.off.length ? el("ul", { className: "rows" }, plan.off.map((o) => el("li", {}, el("div", {}, el("b", { textContent: o.first === o.last ? say(o.first) : `${say(o.first, desk.lang, { weekday: undefined })} - ${say(o.last, desk.lang, { weekday: undefined })}` }), o.note && el("small", { textContent: o.note })), act(t("เปิดอีกครั้ง", "Open again"), "quiet", async () => {
          await call("DELETE", "calendar/off/" + o.id);
          await redraw(t("เปิดแล้ว", "Opened again."));
        })))) : p(t("ยังไม่มี", "None yet.")), act(t("เพิ่มวันหยุด", "Add days off"), "btn small", rest)),
      ),
    ];
  }

  // ---- Security ----
  let safety;
  const did = () => ({
    in: t("เข้าสู่ระบบ", "signed in"),
    "in-new": t("เข้าสู่ระบบจากเครื่องใหม่", "signed in on a new device"),
    out: t("ออกจากระบบ", "signed out"),
    "out-device": t("ออกจากระบบให้เครื่องอื่น", "signed out another device"),
    "out-everywhere": t("ออกจากระบบทุกเครื่อง", "signed out everywhere"),
    refused: t("พยายามเข้า แต่ไม่มีสิทธิ์", "tried to come in without access"),
    "person-add": t("ให้สิทธิ์คนใหม่", "gave access to"),
    "person-remove": t("ยกเลิกสิทธิ์", "removed access for"),
    add: t("เพิ่มการจอง", "added a booking"),
    confirm: t("ยืนยันการจอง", "confirmed a booking"),
    cancel: t("ยกเลิกการจอง", "cancelled a booking"),
    move: t("เปลี่ยนเวลา", "changed the time"),
    paid: t("บันทึกเงินโอน", "saved a bank transfer"),
    refund: t("คืนเงิน", "refunded"),
    "refund-part": t("คืนเงินได้แค่บางส่วน", "refunded only part of"),
    message: t("เปิดอ่านข้อความจากลูกค้า", "read a client's message"),
    copy: t("ดาวน์โหลดข้อมูลลูกค้า", "downloaded a client's data"),
    erase: t("ลบข้อมูลลูกค้า", "erased a client"),
    hours: t("เปลี่ยนเวลาทำงานปกติ", "changed the usual hours"),
    "slot-open": t("เปิดเวลา", "opened a time"),
    "slot-close": t("ปิดเวลา", "closed a time"),
    off: t("เพิ่มวันหยุด", "added days off"),
    "ask-note": t("เปิดอ่านข้อความในคำขอเวลา", "read the message in a time request"),
    "ask-done": t("จัดการคำขอเวลาแล้ว", "marked a time request as done"),
    "ask-open": t("เปิดคำขอเวลาอีกครั้ง", "opened a time request again"),
    "ask-erase": t("ลบคำขอเวลา", "erased a time request"),
    "off-end": t("เอาวันหยุดออก", "removed days off"),
  });
  function line(a) {
    const whose = a.first ? ` ${a.first} ${a.last}` : a.booking && a.what !== "erase" ? t(" (ลบข้อมูลไปแล้ว)", " (since erased)") : "";
    let more = a.detail ?? "";
    if (["paid", "refund", "refund-part"].includes(a.what)) more = baht(+more);
    if (a.what === "hours") {
      const { openDays, times } = JSON.parse(more);
      more = t(`${openDays.length} วันต่อสัปดาห์ `, `${openDays.length} days a week, `) + times.join(", ");
    }
    if (/^\d{4}-/.test(more)) more = more.replace(/\d{4}-\d\d-\d\d/g, (day) => say(day, desk.lang, { weekday: undefined })).replace(/(:\d\d) (?=\d)/, "$1, ");
    return el("li", {}, el("div", {}, el("b", { textContent: `${a.who} ${did()[a.what] ?? a.what}${whose}` }), el("small", { textContent: [clock(Date.parse(a.at)), more].filter(Boolean).join(", ") })));
  }
  function securityPage() {
    const owner = me.role === "owner";
    const ago = (ms) => {
      const n = Math.round((Date.now() - ms) / 60e3);
      return n < 1 ? t("ใช้งานอยู่", "in use now") : t(`ใช้ล่าสุด ${n} นาทีก่อน`, `last used ${n} minute${n > 1 ? "s" : ""} ago`);
    };
    const invite = () => {
      const email = el("input", { type: "email", autocomplete: "off" });
      sheet({ title: t("ให้สิทธิ์คนใหม่", "Give someone access"), body: [p(t("ผู้จัดการทำได้ทุกอย่าง ยกเว้นอ่านข้อความที่ลูกค้าเขียน และให้สิทธิ์คนอื่น", "A manager can do everything except read what clients write and give access to others.")), field(t("อีเมล", "Email"), email, t("ต้องเพิ่มอีเมลนี้ในรายชื่อของ Cloudflare ด้วย คนนี้ถึงจะเข้าได้", "This email also has to be added to Cloudflare's list before they can come in."))], act: t("ให้สิทธิ์", "Give access"), go: async () => {
        await call("POST", "people", { email: email.value });
        await after(t("ให้สิทธิ์แล้ว", "Access given."));
      } });
    };
    const remove = (person) => sheet({ title: t("ยกเลิกสิทธิ์ไหม", "Remove access?"), body: [p(person.email), p(t("คนนี้จะออกจากระบบทันที และเข้าอีกไม่ได้", "They are signed out at once and cannot come back in."))], act: t("ยกเลิกสิทธิ์", "Remove access"), danger: true, go: async () => {
      await call("DELETE", "people", { email: person.email });
      await after(t("ยกเลิกสิทธิ์แล้ว", "Access removed."));
    } });
    const everywhere = () => sheet({ title: t("ออกจากระบบทุกเครื่องไหม", "Sign out everywhere?"), body: [p(t("มือถือและคอมพิวเตอร์ทุกเครื่องของคุณจะออกทันที รวมถึงเครื่องนี้ ใช้เมื่อทำมือถือหายหรือลืมออกจากเครื่องอื่น", "Every phone and computer of yours is signed out at once, including this one. Use it if you lose a phone or forgot to sign out somewhere."))], act: t("ออกทุกเครื่อง", "Sign out everywhere"), danger: true, go: () => desk.out("out-everywhere") });
    return [
      top(t("ความปลอดภัย", "Security")),
      el("div", { className: "halves" },
        el("section", {}, el("h2", { textContent: t("เครื่องที่คุณเข้าอยู่", "Where you are signed in") }),
          el("ul", { className: "rows" }, safety.sessions.map((s) => el("li", {}, el("div", {}, el("b", { textContent: s.name + (s.here ? t(" (เครื่องนี้)", " (this one)") : "") }), el("small", { textContent: [s.place, ago(s.seen)].filter(Boolean).join(", ") })), !s.here && act(t("ออกจากเครื่องนี้", "Sign out"), "quiet", async () => {
            await call("DELETE", "sessions/" + s.id);
            await after(t("ออกจากเครื่องนั้นแล้ว", "That device is signed out."));
          })))),
          act(t("ออกจากระบบทุกเครื่อง", "Sign out everywhere"), "btn small danger", everywhere),
          p(t("ระบบออกให้เองเมื่อไม่ได้ใช้ 30 นาที และทุก 12 ชั่วโมง", "You are signed out after 30 minutes without use, and always after 12 hours."), "small"),
          desk.demo && act(t("ดูตัวอย่างคำเตือน", "See the warning"), "quiet", () => desk.warn(false))),
        el("section", {}, el("h2", { textContent: t("ใครเข้าได้บ้าง", "Who can come in") }),
          el("ul", { className: "rows" }, safety.people.map((x) => el("li", {}, el("div", {}, el("b", { textContent: x.email }), el("small", { textContent: x.role === "owner" ? t("เจ้าของ ทำได้ทุกอย่าง", "Owner, everything") : t("ผู้จัดการ ทุกอย่างยกเว้นข้อความจากลูกค้า", "Manager, everything except client messages") })), owner && !x.always && act(t("ยกเลิกสิทธิ์", "Remove"), "quiet", () => remove(x))))),
          owner && act(t("ให้สิทธิ์คนใหม่", "Give someone access"), "btn small", invite)),
      ),
      el("section", {}, el("h2", { textContent: t("ใครทำอะไรบ้าง", "What happened") }), p(t("ไม่มีใครแก้หรือลบรายการนี้ได้จากหลังบ้าน เก็บไว้หนึ่งปี ที่นี่แสดง 200 รายการล่าสุด", "Nobody can change or erase this list from the back office. Kept for one year; the latest 200 are shown.")), el("ul", { className: "rows log" }, safety.activity.map(line))),
    ];
  }

  // ---- Showing pages ----
  const pages = { today: todayPage, calendar: calendarPage, bookings: bookingsPage, security: securityPage };
  const here = () => (pages[location.hash.slice(1)] ? location.hash.slice(1) : "today");
  function draw() {
    const page = here();
    $("view").replaceChildren(...pages[page]().flat().filter(Boolean));
    desk.menu(page);
    document.title = $("to-" + page).textContent + " | Gentle Aura";
    if (goTo.id && page === "bookings") $(safeName(goTo.id))?.scrollIntoView({ block: "center" });
    goTo.id = null;
  }
  let turn = 0;
  async function show(stay) {
    const mine = ++turn;
    const page = here();
    try {
      const jobs = [fetchBookings()];
      if (page === "calendar") jobs.push(call("GET", "calendar").then((x) => (plan = x)));
      if (page === "security") jobs.push(call("GET", "security").then((x) => (safety = x)));
      await Promise.all(jobs);
      if (mine !== turn) return;
      if (!stay) scrollTo(0, 0);
      draw();
    } catch (error) {
      if (error.message === "ended" || mine !== turn) return;
      $("view").replaceChildren(p(why(error), "tbc"), button(t("ลองใหม่", "Try again"), "btn small", () => show()));
    }
  }
  desk.menu(here());
  desk.changed.push(() => data && draw());
  addEventListener("hashchange", () => show());
  desk.ready.then((who) => {
    me = who ?? { role: "manager" };
    show();
  });
}
