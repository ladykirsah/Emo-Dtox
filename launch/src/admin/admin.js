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
  const slipUrl = globalThis.demoSlip ?? ((id) => `/admin/api/bookings/${id}/slip`);

  const groups = [
    ["check", "รอตรวจสลิป", (b) => b.status === "booked"],
    ["sure", "ยืนยันแล้ว", (b) => b.status === "confirmed"],
    ["half", "ยังจองไม่เสร็จ", (b) => ["started", "paid"].includes(b.status)],
    ["off", "ยกเลิก", (b) => b.status === "cancelled"],
  ];
  const states = { started: "ลงทะเบียนแล้ว ยังไม่ส่งสลิป", paid: "ส่งสลิปแล้ว ยังไม่เลือกเวลา", booked: "รอตรวจสลิป", confirmed: "ยืนยันแล้ว", cancelled: "ยกเลิกแล้ว" };
  const when = (b, lang = "th") => new Date(b.day + "T00:00:00Z").toLocaleDateString(lang === "en" ? "en-GB" : "th-TH", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }) + (lang === "en" ? " at " : " เวลา ") + b.time;
  let data;
  let open = "check";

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
    } catch {
      tell("ทำไม่สำเร็จ กดโหลดใหม่แล้วลองอีกครั้ง");
      button.disabled = false;
    }
  }

  const letter = (b) =>
    b.lang === "en"
      ? `Hello ${b.first}, your Gentle Aura session with Kaew is confirmed for ${when(b, "en")} (Bangkok time). We look forward to seeing you.`
      : `สวัสดีคุณ${b.first} โค้ชแก้วยืนยันนัดเซสชัน Gentle Aura วัน${when(b).replace(/^วัน/, "")} แล้ว แล้วพบกันนะ`;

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
      el("p", {}, el("a", { href: "tel:" + b.phone, textContent: b.phone }), " ", el("a", { href: "mailto:" + b.email, textContent: b.email })),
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
        b.status !== "cancelled" && act("ยกเลิก", "quiet", (button) => confirm("ยกเลิกการจองนี้ และเปิดเวลาให้คนอื่นจอง ใช่ไหม") && set("cancelled", "ยกเลิกแล้ว")(button)),
        act("ลบข้อมูล", "quiet", (button) => confirm("ลบข้อมูลและสลิปของคนนี้ถาวร กู้คืนไม่ได้ ใช่ไหม") && change(button, () => call("DELETE", "bookings/" + b.id), "ลบแล้ว")),
      ),
    );
  }

  function draw() {
    $("tabs").replaceChildren(
      ...groups.map(([key, name, has]) => {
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
