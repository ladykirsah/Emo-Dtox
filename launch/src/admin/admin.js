// The coach's booking list. Cloudflare Access asks for a sign-in before this page opens.
{
  const $ = (id) => document.getElementById(id);
  const call =
    globalThis.demoCall ??
    (async (method, path, data) => {
      const reply = await fetch("/admin/api/" + path, { method, headers: data && { "Content-Type": "application/json" }, body: data && JSON.stringify(data) });
      if (!reply.ok) throw new Error((await reply.json().catch(() => ({}))).error || "server");
      return reply.json();
    });
  const times = globalThis.demoTimes ?? (async () => {
    const reply = await fetch("/api/times");
    if (!reply.ok) throw new Error((await reply.json().catch(() => ({}))).error || "server");
    return reply.json();
  });
  const receiptUrl = globalThis.demoReceipt ?? ((b, i) => `/admin/api/bookings/${b.id}/receipt?payment=${b.payments[i].id}`);
  const slipUrl = globalThis.demoSlip ?? ((id) => `/admin/api/bookings/${id}/slip`);

  // [key, name, which bookings, whether to show it even when it is empty]
  const groups = [
    ["check", "รอตรวจสลิป", (b) => b.status === "booked", () => data.payment === "slip"],
    ["sure", "ยืนยันแล้ว", (b) => b.status === "confirmed", () => true],
    ["owing", "รอจ่ายส่วนที่เหลือ", (b) => b.status === "confirmed" && b.owed > 0, () => data.payment === "stripe"],
    ["wait", "ชำระแล้ว ต้องเลือกเวลาใหม่", (b) => b.status === "paid", () => true],
    ["back", "คืนเงิน", (b) => b.refunds.length || (b.status === "cancelled" && b.left > 0), () => data.payment === "stripe"],
    ["half", "ยังไม่ชำระ", (b) => b.status === "started", () => true],
    ["off", "ยกเลิก", (b) => b.status === "cancelled", () => true],
  ];
  const states = { started: "ลงทะเบียนแล้ว ยังไม่ชำระเงิน", paid: "จ่ายหลังหมดเวลาที่กันไว้ เวลาเดิมมีคนจองแล้ว รอเลือกเวลาใหม่", booked: "รอตรวจสลิป", confirmed: "ยืนยันแล้ว", cancelled: "ยกเลิกแล้ว" };
  // Stripe's words for a refund, in the coach's.
  const refundStates = {
    requires_action: "ส่งคำขอแล้ว รอลูกค้ากรอกบัญชีธนาคารในอีเมลจาก Stripe",
    pending: "ส่งคำขอแล้ว กำลังโอนคืน",
    succeeded: "คืนแล้ว",
    failed: "ไม่สำเร็จ เงินยังอยู่ในบัญชี Stripe ลองคืนใหม่หรือโอนให้ลูกค้าเอง",
    canceled: "ยกเลิกคำขอแล้ว",
  };
  const refundState = ({ state, reason, answer_by }) =>
    (refundStates[state] ?? state) +
    (state === "requires_action" && answer_by ? " ภายใน " + new Date(answer_by).toLocaleDateString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "long" }) + " ถ้าไม่กรอก การคืนเงินจะไม่สำเร็จ" : "") +
    (state === "failed" && reason === "insufficient_funds" ? " สาเหตุคือยอดเงินพร้อมใช้ใน Stripe ไม่พอ ต้องเติมเงินใน Stripe หรือรอเงินเข้าก่อน" : "");
  const baht = (satang) => (satang / 100).toLocaleString("en-US") + " บาท";
  const when = (b, lang = "th") => new Date(b.day + "T00:00:00Z").toLocaleDateString(lang === "en" ? "en-GB" : "th-TH", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }) + (lang === "en" ? " at " : " เวลา ") + b.time;
  let data;
  let open;

  const el = (tag, props = {}, ...kids) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...kids.filter(Boolean));
    return node;
  };
  const tell = (text) => ($("state").textContent = text);

  async function change(button, work, done) {
    button.disabled = true;
    try {
      const { calendar } = await work();
      await load();
      tell(done + (calendar === false && data.calendar ? " แต่ปฏิทิน Google ยังไม่อัปเดต ระบบจะลองใหม่คืนนี้" : ""));
    } catch (error) {
      tell(why(error));
      button.disabled = false;
    }
  }
  const reasons = {
    taken: "เวลานี้เพิ่งมีคนจองไป เลือกเวลาอื่น",
    calendar: "ตอนนี้อ่าน Google Calendar ไม่ได้ อีกสักครู่ลองใหม่",
    changed: "การจองนี้เพิ่งมีการเปลี่ยนแปลง กดโหลดใหม่แล้วดูอีกครั้ง",
    "just-paid": "ลูกค้าคนนี้เพิ่งชำระเงินเข้ามา กดโหลดใหม่แล้วดูอีกครั้ง",
    refunding: "ยังคืนเงินไม่เสร็จ รอให้เสร็จก่อนแล้วจึงลบ",
    amount: "จำนวนเงินไม่ถูกต้อง หรือเกินยอดที่ยังคืนได้",
    balance: "ยอดเงินพร้อมใช้ใน Stripe ยังไม่พอคืน รอเงินเข้าหรือเติมเงินใน Stripe แล้วลองใหม่",
    part: "คืนได้แค่บางส่วน กดโหลดใหม่ ดูยอดที่คืนแล้ว แล้วลองคืนส่วนที่เหลืออีกครั้ง",
    stripe: "Stripe ไม่รับคำขอนี้ ดูรายละเอียดใน Stripe แล้วลองใหม่",
  };
  const why = ({ message }) => reasons[message] ?? "ทำไม่สำเร็จ กดโหลดใหม่แล้วลองอีกครั้ง";

  const dayName = (day) => new Date(day + "T00:00:00Z").toLocaleDateString("th-TH", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
  const payName = (b, i) => (i ? "ส่วนที่เหลือ" : b.payments[0].amount < b.total ? "มัดจำ" : "เต็มจำนวน");
  const clock = (ms, lang) => new Date(ms).toLocaleString(lang === "en" ? "en-GB" : "th-TH", { timeZone: "Asia/Bangkok", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  const askRest = (b) =>
    b.lang === "en"
      ? `The balance of ${(b.owed / 100).toLocaleString("en-US")} THB is due by ${clock(b.due, "en")}. Pay or open your bill here: ${b.link}`
      : `ส่วนที่เหลือ ${baht(b.owed)} กรุณาจ่ายภายใน${clock(b.due)} จ่ายหรือเปิดบิลได้ที่ ${b.link}`;
  const letter = (b) =>
    (b.lang === "en"
      ? `Hello ${b.first}, your Gentle Aura session with Kaew is confirmed for ${when(b, "en")} (Bangkok time). We look forward to seeing you.`
      : `สวัสดีคุณ${b.first} โค้ชแก้วยืนยันนัดเซสชัน Gentle Aura วัน${when(b).replace(/^วัน/, "")} แล้ว แล้วพบกันนะ`) + (b.owed ? "\n\n" + askRest(b) : "");

  // One button in a dialog: runs the work, then closes. Trouble is shown inside the dialog.
  function sheet(name, work, done) {
    const button = $(name + "Go");
    $(name + "Note").textContent = "";
    button.disabled = false;
    button.onclick = async () => {
      $(name + "Note").textContent = "";
      button.disabled = true;
      try {
        const { calendar } = await work();
        $(name).close();
        await load();
        tell(done + (calendar === false && data.calendar ? " แต่ปฏิทิน Google ยังไม่อัปเดต ระบบจะลองใหม่คืนนี้" : ""));
      } catch (error) {
        $(name + "Note").textContent = why(error);
        button.disabled = false;
      }
    };
    $(name).showModal();
  }
  async function move(b, button) {
    button.disabled = true;
    let days;
    try {
      ({ days } = await times());
    } catch (error) {
      return tell(why(error));
    } finally {
      button.disabled = false;
    }
    if (!days.length) return tell("ไม่มีเวลาว่างในช่วงที่เปิดจอง");
    const option = (value, textContent = value) => el("option", { value, textContent });
    const drawTimes = () => $("moveTime").replaceChildren(...days.find((d) => d.day === $("moveDay").value).times.map((t) => option(t)));
    $("moveWho").textContent = `${b.first} ${b.last}` + (b.day ? ` เดิม ${when(b)}` : "");
    $("moveDay").replaceChildren(...days.map(({ day }) => option(day, dayName(day))));
    $("moveDay").onchange = drawTimes;
    drawTimes();
    sheet("move", () => call("POST", `bookings/${b.id}/time`, { day: $("moveDay").value, time: $("moveTime").value }), "บันทึกเวลาใหม่แล้ว อย่าลืมส่งข้อความบอกลูกค้า");
  }
  function refund(b) {
    const attempt = crypto.randomUUID(); // pressing twice still refunds once
    $("refundWho").textContent = `${b.first} ${b.last} คืนได้อีก ${baht(b.left)}`;
    $("refundBaht").max = b.left / 100;
    $("refundBaht").value = b.left / 100;
    $("refundHint").textContent = `คุณเป็นคนตัดสินใจ ใส่จำนวนเท่าไรก็ได้ ลูกค้าจ่ายมา: ${b.payments.map((p, i) => `${payName(b, i)} ${baht(p.amount)}`).join(" และ ")}`;
    $("refundHow").textContent = (b.payments.some((p) => p.method === "promptpay") ? `Stripe จะส่งอีเมลไปที่ ${b.email} เพื่อขอบัญชีธนาคารของลูกค้า แล้วจึงโอนคืน${b.payments.length > 1 ? " ถ้าคืนมากกว่าหนึ่งยอด จะมีอีเมลแยกกัน" : ""}` : "เงินจะกลับไปทางเดิมที่ลูกค้าจ่าย") + " ค่าธรรมเนียม Stripe ของยอดเดิมไม่ได้คืนให้คุณ";
    $("refundOff").hidden = b.status === "cancelled";
    $("refundCancel").checked = b.status !== "cancelled";
    sheet("refund", () => call("POST", `bookings/${b.id}/refund`, { amount: Math.round($("refundBaht").value * 100), attempt, cancel: $("refundCancel").checked }), "ส่งคำขอคืนเงินแล้ว ดูความคืบหน้าได้ในแท็บ คืนเงิน");
  }

  function card(b) {
    const act = (text, kind, run) => {
      const button = el("button", { type: "button", className: kind, textContent: text });
      button.onclick = () => run(button);
      return button;
    };
    const set = (status, done) => (button) => change(button, () => call("POST", "bookings/" + b.id, { status }), done);
    return el(
      "li",
      {},
      el("h2", { textContent: b.day ? when(b) : `${b.first} ${b.last}` }),
      el("p", { className: "tbc", textContent: states[b.status] + (data.calendar && !b.in_calendar ? " (ยังไม่ขึ้นในปฏิทิน Google)" : "") }),
      b.day && el("p", { textContent: `${b.first} ${b.last}` }),
      b.wants && el("p", { textContent: when(b.wants) + (b.held ? " กันเวลาไว้ให้ระหว่างชำระเงิน" : " หมดเวลาที่กันไว้แล้ว คนอื่นจองได้") }),
      el("p", {}, el("a", { href: "tel:" + b.phone, textContent: b.phone }), " ", el("a", { href: "mailto:" + b.email, textContent: b.email })),
      ...b.payments.map((p, i) => el("p", { className: "money", textContent: `จ่าย${payName(b, i)} ${baht(p.amount)} แล้ว` }, el("a", { href: receiptUrl(b, i), target: "_blank", rel: "noopener", textContent: "เปิดบิล" }))),
      b.owed > 0 && el("p", { className: "money tbc", textContent: `ค้าง ${baht(b.owed)}` + (b.due ? (b.due > Date.now() ? " ต้องจ่ายภายใน" + clock(b.due) : " เลยกำหนดแล้ว " + clock(b.due)) : "") }),
      b.paid > 0 && !b.owed && b.status !== "cancelled" && el("p", { className: "money", textContent: "จ่ายครบแล้ว" }),
      b.status === "cancelled" && b.paid > 0 && !b.refunds.length && el("p", { className: "money", textContent: "ยังไม่ได้คืนเงิน" }),
      ...b.refunds.map((r) => el("p", { className: "money", textContent: `คืนเงิน ${baht(r.amount)}: ${refundState(r)}` })),
      b.message && el("p", { className: "said", textContent: b.message }),
      el(
        "div",
        { className: "acts" },
        b.slip &&
          act("ดูสลิป", "quiet", () => {
            $("slipImage").src = $("slipOpen").href = slipUrl(b.id);
            $("slip").showModal();
          }),
        b.status === "booked" && act("ได้รับเงินแล้ว ยืนยันนัด", "btn small", set("confirmed", "ยืนยันแล้ว อย่าลืมส่งข้อความบอกลูกค้า")),
        b.status === "confirmed" && el("a", { className: "btn small", textContent: "ส่งอีเมลยืนยัน", href: `mailto:${b.email}?subject=${encodeURIComponent("Gentle Aura")}&body=${encodeURIComponent(letter(b))}` }),
        b.status === "confirmed" &&
          act("คัดลอกข้อความ", "quiet", async () => {
            await navigator.clipboard.writeText(letter(b));
            tell("คัดลอกแล้ว วางใน LINE หรือ SMS ได้เลย");
          }),
        b.owed > 0 &&
          b.due &&
          act("คัดลอกข้อความเตือนจ่าย", "quiet", async () => {
            await navigator.clipboard.writeText(b.lang === "en" ? `Hello ${b.first}. ${askRest(b)}` : `สวัสดีคุณ${b.first} ${askRest(b)}`);
            tell("คัดลอกแล้ว วางใน LINE หรือ SMS ได้เลย");
          }),
        ["paid", "booked", "confirmed"].includes(b.status) && act(b.day ? "เปลี่ยนเวลา" : "เลือกเวลาให้ลูกค้า", "quiet", (button) => move(b, button)),
        b.left > 0 && act("คืนเงิน", "quiet", () => refund(b)),
        b.status !== "cancelled" && act("ยกเลิก", "quiet", (button) => confirm("ยกเลิกการจองนี้ และเปิดเวลาให้คนอื่นจอง ใช่ไหม" + (b.left > 0 ? " การยกเลิกไม่ได้คืนเงิน ถ้าจะคืน กดคืนเงินแทน" : "")) && set("cancelled", "ยกเลิกแล้ว")(button)),
        act("ลบข้อมูล", "quiet", (button) => confirm("ลบข้อมูลของคนนี้ถาวร กู้คืนไม่ได้ ใช่ไหม" + (b.left > 0 ? " หลังลบแล้ว จะคืนเงินได้ใน Stripe เท่านั้น" : "")) && change(button, () => call("DELETE", "bookings/" + b.id), "ลบแล้ว")),
      ),
    );
  }

  function draw() {
    const shown = groups.filter(([, , has, always]) => always() || data.bookings.some(has));
    if (!shown.some(([key]) => key === open)) [[open]] = shown;
    $("tabs").replaceChildren(
      ...shown.map(([key, name, has]) => {
        const button = el("button", { type: "button", textContent: `${name} ${data.bookings.filter(has).length}` });
        button.ariaPressed = String(key === open);
        button.onclick = () => {
          open = key;
          draw();
        };
        return button;
      }),
    );
    const list = data.bookings.filter(groups.find(([key]) => key === open)[2]).sort((a, b) => ((a.day ?? "") + a.time).localeCompare((b.day ?? "") + b.time));
    $("list").replaceChildren(...(list.length ? list.map(card) : [el("li", { textContent: "ไม่มีรายการ" })]));
  }
  async function load() {
    data = await call("GET", "bookings");
    draw();
    tell(data.calendar ? "เชื่อมกับ Google Calendar แล้ว วันไหนไม่ว่าง ใส่ในปฏิทินได้เลย" : "ยังไม่ได้เชื่อม Google Calendar ลูกค้าจะยังเลือกเวลาไม่ได้");
  }
  const start = () => load().catch(() => tell("โหลดไม่ได้ กดโหลดใหม่อีกครั้ง"));
  $("again").onclick = start;
  $("slipClose").onclick = () => $("slip").close();
  start();
}
