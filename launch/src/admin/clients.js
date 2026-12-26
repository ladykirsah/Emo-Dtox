// One page per person. A person is a phone number, so somebody who books again is found by itself.
{
  const { $, el, t, call, tell, sheet, field, p, act, top } = desk;
  let who; // the phone number of the page that is open
  let word = "";
  let shown = "all";
  const kinds = {
    all: [["ทุกคน", "Everyone"], () => true],
    next: [["มีนัด", "Coming up"], (c) => c.next],
    owes: [["ค้างจ่าย", "Owes money"], (c) => c.owed > 0],
    open: [["จองไม่เสร็จ", "Not finished"], (c) => c.bookings.some((b) => ["started", "paid", "booked"].includes(b.status))],
  };

  function people() {
    const all = Map.groupBy(desk.data.bookings, (b) => desk.digits(b.phone));
    return [...all].map(([phone, list]) => {
      const bookings = list.toSorted((a, b) => a.created_at.localeCompare(b.created_at));
      const met = bookings.filter((b) => b.status === "confirmed" && b.day && !desk.isNext(b));
      const next = bookings.filter(desk.isNext).sort((a, b) => desk.starts(a) - desk.starts(b))[0];
      // A family can share one phone, so every name used with it is shown.
      const names = [...new Set(bookings.map(desk.name))].reverse();
      const emails = [...new Set(bookings.map((b) => b.email).filter(Boolean))].reverse();
      return { phone, bookings, met, next, names, emails, last: bookings.at(-1), owed: bookings.reduce((n, b) => n + b.owed, 0), paid: bookings.reduce((n, b) => n + b.left, 0), note: desk.notes.get(phone) ?? "" };
    });
  }
  const story = (c) =>
    [
      c.next ? desk.when(c.next) : c.bookings.some((b) => b.status === "paid") ? t("จ่ายแล้ว ยังไม่ได้เลือกวัน", "Paid, no date yet") : c.last.status === "started" ? t("ลงทะเบียนแล้ว ยังไม่จ่าย", "Registered, not paid") : c.last.status === "cancelled" ? t("ยกเลิกแล้ว", "Cancelled") : "",
      c.met.length > 0 && t(`พบกันแล้ว ${c.met.length} ครั้ง`, `${c.met.length} session${c.met.length > 1 ? "s" : ""} so far`),
      c.owed > 0 && t("ค้าง ", "owes ") + desk.baht(c.owed),
    ].filter(Boolean).join(", ");

  const openPage = (c) => {
    who = c.phone;
    location.hash = "client";
  };
  function listPage() {
    const all = people().sort((a, b) => b.last.created_at.localeCompare(a.last.created_at));
    const list = el("ul", { className: "rows" });
    const find = el("input", { type: "search", id: "find", value: word, placeholder: t("ค้นหาชื่อ เบอร์ หรืออีเมล", "Find a name, phone or email"), ariaLabel: t("ค้นหา", "Find") });
    const tabs = el("div", { className: "tabs", role: "group", ariaLabel: t("เลือกรายการที่จะดู", "Choose who to see") });
    const fill = () => {
      const what = word.trim().toLowerCase();
      const number = desk.digits(what);
      const found = all.filter((c) => (what ? c.names.some((n) => n.toLowerCase().includes(what)) || c.emails.some((e) => e.toLowerCase().includes(what)) || (number.length > 2 && c.phone.includes(number)) : kinds[shown][1](c)));
      if (!what && shown === "next") found.sort((a, b) => desk.starts(a.next) - desk.starts(b.next));
      tabs.hidden = !!what;
      list.replaceChildren(...found.map((c) => el("li", {}, el("div", {}, el("b", { textContent: c.names.join(", ") }), el("small", { textContent: story(c) })), act(t("เปิด", "Open"), "quiet", () => openPage(c)))));
      if (!found.length) list.replaceChildren(el("li", {}, p(what ? t("ไม่พบ", "Nothing found") : all.length ? t("ไม่มีใครในรายการนี้", "Nobody here") : t("เมื่อมีคนลงทะเบียน จะขึ้นที่นี่", "When someone registers, they appear here."))));
    };
    tabs.append(...Object.entries(kinds).map(([key, [label, has]]) => {
      const node = desk.button(`${t(...label)} ${all.filter(has).length}`, "", () => {
        shown = key;
        for (const other of tabs.children) other.ariaPressed = String(other === node);
        fill();
      });
      node.ariaPressed = String(key === shown);
      return node;
    }));
    find.oninput = () => {
      word = find.value;
      fill();
    };
    fill();
    return [top(t("ลูกค้า", "Clients"), act(t("เพิ่มการจอง", "Add a booking"), "btn small", () => desk.add())), find, tabs, list];
  }

  function editNote(c) {
    const text = el("textarea", { rows: 3, maxLength: 200, value: c.note });
    sheet({
      title: t("บันทึกเรื่องทั่วไป", "Practical note"),
      body: [field(t("บันทึก", "Note"), text, t("เฉพาะเรื่องทั่วไป เช่น ที่จอดรถ หรือโทรมาก่อน อย่าเขียนสิ่งที่ลูกค้าเล่า ความรู้สึก หรือสุขภาพ ลูกค้าขอดูบันทึกนี้ได้", "Practical things only, such as parking or to call first. Never what the client talks about, their feelings or health. The client can ask to see this note."))],
      act: t("บันทึก", "Save"),
      go: async () => {
        await call("PUT", "clients", { phone: c.phone, note: text.value });
        await desk.after(t("บันทึกแล้ว", "Saved."));
      },
    });
  }
  const eraseAll = (c) =>
    sheet({
      title: t("ลบข้อมูลทั้งหมดของคนนี้ถาวรไหม", "Erase everything about this person for good?"),
      body: [
        p(c.names.join(", ")),
        p(t(`การจอง ${c.bookings.length} รายการ นัด รายการจ่ายเงิน และบันทึกจะหายไป กู้คืนไม่ได้`, `${c.bookings.length} booking${c.bookings.length > 1 ? "s" : ""}, with appointments, payments and the note, will go. They cannot be brought back.`)),
        p(t("ยอดรวมของแต่ละเดือนยังอยู่ แต่ไม่มีชื่อ ดาวน์โหลดไฟล์บัญชีก่อนถ้านักบัญชียังไม่ได้รับ", "Each month's totals stay, without a name. Download the accountant's file first if they do not have it yet."), "tbc"),
        c.next && p(t("คนนี้ยังมีนัดที่จะถึง นัดนั้นจะหายไปด้วย", "This person has a session coming up. It goes too."), "tbc"),
        c.paid > 0 && p(t("หลังลบแล้ว จะคืนเงินได้ใน Stripe เท่านั้น", "After this, refunds can only be made in Stripe."), "tbc"),
      ],
      act: t("ลบถาวร", "Erase for good"),
      close: t("ไม่ลบ", "Keep it"),
      danger: true,
      go: async () => {
        await call("DELETE", "clients", { phone: c.phone });
        who = null;
        location.hash = "clients";
        tell(t("ลบแล้ว", "Erased."));
      },
    });

  function clientPage() {
    const c = people().find((x) => x.phone === who);
    const back = el("a", { href: "#clients", textContent: t("กลับไปรายชื่อลูกค้า", "Back to all clients") });
    if (!c) return [top(t("ลูกค้า", "Clients")), p(t("เลือกลูกค้าจากรายชื่อ", "Choose a client from the list.")), el("p", {}, back)];
    const shared = c.names.length > 1; // a family can use one number
    return [
      el("p", {}, back),
      top(c.names.join(", "), act(t("จองให้อีกครั้ง", "Book again"), "btn small", () => desk.add(c.last))),
      el(
        "section",
        { className: "person" },
        el("p", {}, el("a", { href: "tel:" + c.phone, textContent: c.phone }), c.emails.map((e) => [" ", el("a", { href: "mailto:" + e, textContent: e })]).flat()),
        c.note && p(t("บันทึก: ", "Note: ") + c.note),
        act(c.note ? t("แก้บันทึก", "Change note") : t("เขียนบันทึก", "Write a note"), "quiet", () => editNote(c)),
      ),
      el("ul", { className: "cards" }, c.bookings.toReversed().map((b) => desk.card(b, shared))),
      !shared && el("details", {}, el("summary", { textContent: t("ลูกค้าขอสำเนา หรือขอให้ลบข้อมูล", "They ask for a copy, or to be erased") }), el("div", { className: "acts" }, act(t("ดาวน์โหลดข้อมูล", "Download their data"), "quiet", () => desk.copyOf(c.last, true)), act(t("ลบทั้งหมดของคนนี้", "Erase this person"), "quiet", () => eraseAll(c)))),
    ];
  }
  desk.openClient = (b) => openPage({ phone: desk.digits(b.phone) });
  desk.pages.clients = { draw: listPage };
  desk.pages.client = { draw: clientPage, menu: "clients" };
}
