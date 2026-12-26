// The emails that go to clients by themselves: on or off, and what they say.
{
  const { el, t, call, tell, sheet, tick, p, act, top } = desk;
  let mail;
  const kinds = () => ({
    soon: [t("เตือนก่อนวันนัด", "The day before a session"), t("ส่ง 9 โมงเช้า ก่อนวันนัด 1 วัน", "Goes at 9 in the morning, one day before.")],
    balance: [t("เตือนยอดค้างจ่าย", "Balance to pay"), t("ส่งให้คนที่จ่ายมัดจำ 3 วันก่อนกำหนด และอีกครั้งในวันสุดท้าย", "Goes to people who paid a deposit, 3 days before it is due and again on the last day.")],
    choose: [t("ชวนเลือกวันนัด", "Choose a date"), t("ส่งครั้งเดียวให้คนที่จ่ายแล้วแต่ยังไม่ได้เลือกวัน ส่งเสมอ", "Goes once to people who paid and have not chosen a date. Always on.")],
  });

  // Both languages in one look, because the client's own language decides which one goes.
  const look = (kind) =>
    sheet({
      title: kinds()[kind][0],
      body: ["th", "en"].map((lang) => el("div", { className: "said" }, el("b", { textContent: mail.samples[lang][kind].subject }), "\n\n" + mail.samples[lang][kind].text)),
      act: t("ส่งตัวอย่างให้ฉัน", "Send me a sample"),
      go: mail.ready && (async () => {
        await call("POST", "emails/sample", { kind, lang: desk.lang });
        tell(t("ส่งไปที่อีเมลที่คุณใช้เข้าหลังบ้านแล้ว", "Sent to the email you sign in with."));
      }),
    });

  function row(kind) {
    const [title, about] = kinds()[kind];
    const see = act(t("ดูข้อความ", "See the email"), "quiet", () => look(kind));
    if (kind === "choose") return el("li", {}, el("div", {}, el("b", { textContent: title }), el("small", { textContent: about })), see);
    const on = el("input", { type: "checkbox", checked: mail.on[kind] });
    on.onchange = async () => {
      on.disabled = true;
      const next = { ...mail.on, [kind]: on.checked };
      try {
        await call("PUT", "emails", next);
        mail.on = next;
        tell(on.checked ? t("เปิดแล้ว", "Turned on.") : t("ปิดแล้ว", "Turned off."));
      } catch (error) {
        on.checked = !on.checked;
        tell(desk.why(error));
      }
      on.disabled = false;
    };
    return el("li", {}, el("div", {}, tick(title, on), el("small", { textContent: about })), see);
  }
  const emailsPage = () => [
    el("p", {}, el("a", { href: "#settings", textContent: t("กลับไปตั้งค่า", "Back to settings") })),
    top(t("อีเมลอัตโนมัติ", "Automatic emails")),
    !mail.ready && p(t("ยังไม่ส่งจริง ต้องมีชื่อเว็บและแผนแบบเสียเงินของ Cloudflare ก่อน (ประมาณ 5 ดอลลาร์ต่อเดือน) ระหว่างนี้เตือนลูกค้าทาง LINE", "Nothing is sent yet. It needs the site's own address and Cloudflare's paid plan first (about 5 US dollars a month). Until then, remind clients on LINE."), "tbc"),
    el("ul", { className: "rows" }, row("soon"), desk.data.payment === "stripe" && row("balance"), desk.data.payment === "stripe" && row("choose")),
  ];
  // How the settings page shows them.
  desk.emailRow = ({ ready, on }) => el("li", {}, el("div", {}, el("b", { textContent: t("อีเมลอัตโนมัติถึงลูกค้า", "Automatic emails to clients") }), el("small", { textContent: !ready ? t("ยังไม่ได้ตั้งค่าการส่ง", "Sending is not set up yet") : on.soon || on.balance ? t("เปิดอยู่", "On") : t("ปิดอยู่", "Off") })), el("a", { href: "#emails", textContent: t("เปิด", "Open") }));
  desk.pages.emails = { draw: emailsPage, menu: "settings", load: async () => (mail = await call("GET", "emails")) };
}
