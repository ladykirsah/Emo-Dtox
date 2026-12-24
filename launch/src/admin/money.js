// Money by month, and the file for the accountant.
{
  const { el, t, call, tell, sheet, field, p, act, top, baht } = desk;
  const thisMonth = () => desk.today().slice(0, 7);
  let month = thisMonth();
  let sums; // the month that is open, and the total of every month
  const called = (m, style = "long") => new Date(m + "-01T00:00:00Z").toLocaleDateString(desk.lang === "en" ? "en-GB" : "th-TH", { timeZone: "UTC", month: style, year: "numeric" });
  const move = (m, n) => {
    const d = new Date(m + "-01T00:00:00Z");
    d.setUTCMonth(d.getUTCMonth() + n);
    return d.toISOString().slice(0, 7);
  };
  const methods = () => ({ promptpay: "PromptPay", card: t("บัตร", "Card"), transfer: t("โอนเข้าบัญชีโค้ช", "Transfer to your account"), slip: t("โอนพร้อมสลิป", "Transfer with a slip"), "": t("อื่น ๆ", "Other") });
  const how = (method) => methods()[method] ?? method;
  const open = (m) => {
    month = m;
    return desk.show(true);
  };

  function download() {
    const pickMonth = (value) => el("input", { type: "month", value, max: thisMonth() });
    const [from, to] = [pickMonth(month), pickMonth(month)];
    sheet({
      title: t("ไฟล์สำหรับนักบัญชี", "File for the accountant"),
      body: [
        el("div", { className: "pair" }, field(t("ตั้งแต่เดือน", "From"), from), field(t("ถึงเดือน", "To"), to)),
        p(t("ได้ไฟล์ตาราง (CSV) เปิดใน Excel หรือ Google Sheets มีวันที่ เลขที่การจอง ชื่อลูกค้า ช่องทาง และจำนวนเงิน", "You get a table (CSV) for Excel or Google Sheets, with dates, booking numbers, client names, methods and amounts.")),
        p(t("ในไฟล์มีชื่อลูกค้า ส่งให้นักบัญชีเท่านั้น การดาวน์โหลดถูกจดไว้", "It has clients' names. Send it only to your accountant. Each download is written down."), "small"),
        p(t("ยอดยังไม่หักค่าธรรมเนียม Stripe และภาษี", "Amounts are before Stripe's fees and tax."), "small"),
      ],
      act: t("ดาวน์โหลด", "Download"),
      go: async () => {
        if (!from.value || !to.value || to.value < from.value) throw new Error("month");
        const file = await call("GET", `money/file?from=${from.value}&to=${to.value}`);
        if (desk.demo) return tell(t("ของจริงจะได้ไฟล์ตารางของเดือนที่เลือก", "The real one gives you a table of the months you chose."));
        const link = el("a", { href: URL.createObjectURL(file), download: `gentle-aura-${from.value}-${to.value}.csv` });
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 60e3);
        tell(t("ดาวน์โหลดแล้ว", "Downloaded."));
      },
    });
  }

  function moneyPage() {
    const all = [...sums.rows, ...sums.kept];
    const total = (kind, list = all) => list.filter((r) => r.kind === kind).reduce((n, r) => n + r.amount, 0);
    const [received, returned] = [total("in"), total("back")];
    const owing = desk.data.bookings.filter((b) => b.status === "confirmed" && b.owed > 0);
    const steps = el("div", { className: "steps" }, act(t("เดือนก่อน", "Earlier"), "quiet", () => open(move(month, -1))), el("span", { textContent: called(month) }), act(t("เดือนถัดไป", "Later"), "quiet", () => open(move(month, 1))));
    steps.lastChild.disabled = month >= thisMonth();
    const line = (label, value, strong) => el("div", { className: strong ? "total" : "" }, el("dt", { textContent: label }), el("dd", { textContent: value }));
    const item = (r) => {
      const b = desk.data.bookings.find((x) => x.id === r.booking);
      const day = new Date(r.at).toLocaleString(desk.lang === "en" ? "en-GB" : "th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
      return el("li", {}, el("div", {}, el("b", { textContent: `${r.kind === "back" ? t("คืนเงินให้ ", "Refund to ") : ""}${r.first ?? ""} ${r.last ?? ""}` }), el("small", { textContent: [day, how(r.method), r.state !== "succeeded" && t("กำลังดำเนินการ", "on its way")].filter(Boolean).join(", ") })), el("span", { className: "amount", textContent: (r.kind === "back" ? "-" : "") + baht(r.amount) }), b && act(t("เปิด", "Open"), "quiet", () => desk.goTo(b)));
    };
    const months = sums.months.filter((m) => m.received || m.returned);
    return [
      top(t("การเงิน", "Money"), act(t("ไฟล์สำหรับนักบัญชี", "File for the accountant"), "btn small", download)),
      steps,
      el("dl", { className: "sums" }, line(t("รับเข้า", "Received"), baht(received)), line(t("คืนลูกค้า", "Refunded"), returned ? "-" + baht(returned) : baht(0)), line(t("คงเหลือ", "Total"), baht(received - returned), true)),
      owing.length > 0 && p(t(`ยังมียอดค้างรับ ${baht(owing.reduce((n, b) => n + b.owed, 0))} จาก ${owing.length} การจอง`, `Still to come in: ${baht(owing.reduce((n, b) => n + b.owed, 0))} from ${owing.length} booking${owing.length > 1 ? "s" : ""}`)),
      all.length ? el("ul", { className: "rows" }, sums.rows.toReversed().map(item), sums.kept.map((r) => el("li", {}, el("div", {}, el("b", { textContent: r.kind === "in" ? t("รับเข้า จากการจองที่ลบแล้ว", "Received, from erased bookings") : t("คืนเงิน จากการจองที่ลบแล้ว", "Refunded, from erased bookings") }), el("small", { textContent: `${how(r.method)}, ${t(`${r.count} รายการ`, `${r.count} item${r.count > 1 ? "s" : ""}`)}` })), el("span", { className: "amount", textContent: (r.kind === "back" ? "-" : "") + baht(r.amount) })))) : p(t("ไม่มีเงินเข้าออกในเดือนนี้", "No money came in or went out this month.")),
      months.length > 0 && el("details", {}, el("summary", { textContent: t("ดูทุกเดือน", "See every month") }), el("ul", { className: "rows" }, months.map((m) => el("li", {}, el("div", {}, el("b", { textContent: called(m.month) }), m.returned > 0 && el("small", { textContent: t(`รับ ${baht(m.received)} คืน ${baht(m.returned)}`, `Received ${baht(m.received)}, refunded ${baht(m.returned)}`) })), el("span", { className: "amount", textContent: baht(m.received - m.returned) }), act(t("เปิด", "Open"), "quiet", () => open(m.month).then(() => scrollTo(0, 0))))))),
    ];
  }
  desk.pages.money = { draw: moneyPage, load: async () => (sums = await call("GET", "money?month=" + month)) };
}
