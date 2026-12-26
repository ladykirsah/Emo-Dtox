// The client's private page, /bill#<booking>.<key>: every bill, and a way to pay the rest after a deposit.
{
  const $ = (id) => document.getElementById(id);
  const english = document.documentElement.lang === "en";
  const say = (th, en) => (english ? en : th);
  const baht = (satang) => (satang / 100).toLocaleString("en-US") + say(" บาท", " THB");
  // Coming back from Stripe, the address has no key any more, so this tab remembers it.
  const back = new URLSearchParams(location.search).get("pay");
  const secret = location.hash.slice(1) || (back && store.getItem("bill")) || "";
  if (back) history.replaceState(null, "", location.pathname + "#" + secret);
  const [id, key] = secret.split(".");
  const refundWords = {
    succeeded: ["คืนเงินแล้ว", "Refunded"],
    requires_action: ["กำลังคืนเงิน รอบัญชีธนาคารของคุณในอีเมลจาก Stripe", "Refund waiting for your bank account, in Stripe's email"],
    pending: ["กำลังโอนคืน", "Refund on its way"],
  };
  const clock = (ms) => {
    const at = new Date(ms + 7 * 3600e3);
    return at.toLocaleDateString(say("th-TH", "en-GB"), { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }) + say(" เวลา ", " at ") + at.toISOString().slice(11, 16);
  };
  const troubles = {
    lost: ["เปิดลิงก์ของคุณอีกครั้งเพื่อดูบิล ถ้าชำระเงินไปแล้ว ไม่ต้องจ่ายซ้ำ", "Open your private link again to see your bills. If you have already paid, do not pay again."],
    "not-found": ["ไม่พบบิลนี้ ตรวจว่าคัดลอกลิงก์มาครบ หรือติดต่อเรา", "We cannot find this bill. Check that the whole link was copied, or contact us."],
    offline: ["เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ตแล้วโหลดหน้านี้ใหม่", "No connection. Check your internet and reload this page."],
  };
  const el = (tag, props = {}, ...kids) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...kids);
    return node;
  };
  const row = (name, value, className = "") => el("div", { className }, el("dt", { textContent: name }), el("dd", {}, value));

  async function show(just) {
    if (!id || !key) throw new Error(back ? "lost" : "not-found");
    const bill = await api.bill(id, key);
    const day = bill.day && new Date(bill.day + "T00:00:00Z").toLocaleDateString(say("th-TH", "en-GB"), { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" });
    const name = (i) => (i ? say("ส่วนที่เหลือ", "Balance") : bill.payments[0].amount < bill.total ? say("มัดจำ", "Deposit") : say("เต็มจำนวน", "Full price"));
    $("billRows").replaceChildren(
      row(say("เลขที่", "Bill no."), "GA-" + id.slice(0, 8).toUpperCase()),
      row(say("รายการ", "For"), say("เซสชันส่วนตัวกับโค้ชแก้ว ประมาณ 3 ชั่วโมง", "Private session with Coach Gaew, about 3 hours")),
      row(say("วันนัด", "Session"), bill.status === "cancelled" ? say("ยกเลิกแล้ว", "Cancelled") : day ? day + say(" เวลา ", " at ") + bill.time : say("ยังไม่ได้เลือก", "Not chosen yet")),
      row(say("ราคา", "Price"), baht(bill.total), "total"),
    );
    $("billList").replaceChildren(
      ...bill.payments.map((p, i) =>
        el("li", {}, el("span", { textContent: `${name(i)} ${baht(p.amount)}` }), p.receipt ? el("a", { className: "btn small", href: p.receipt, target: "_blank", rel: "noopener", textContent: say("เปิดบิล", "Open bill") }) : say("จ่ายแล้ว", "Paid")),
      ),
      ...bill.refunds.filter(({ state }) => refundWords[state]).map(({ amount, state }) => el("li", {}, el("span", { textContent: `${say(...refundWords[state])} ${baht(amount)}` }))),
    );
    // Paid, but no date yet: this is where they choose one.
    $("billBook").hidden = bill.status !== "paid" || !!bill.day;
    $("billBook").href = $("billBook").dataset.home + "#book=" + id + "." + key;
    $("billRest").hidden = !bill.owed;
    if (bill.owed) {
      $("billOwes").textContent = baht(bill.owed);
      if (!bill.payments.length) {
        // The coach made this booking, and nothing has been paid yet.
        $("billRest").firstElementChild.textContent = say("ยอดที่ต้องจ่าย", "To pay");
        $("billPay").textContent = say("จ่ายเงิน", "Pay");
      }
      $("billDue").textContent = !bill.due ? (bill.day ? "" : say("กำหนดจ่ายนับจากวันนัดที่คุณเลือก", "The due time depends on the date you choose")) : bill.due > Date.now() ? say("จ่ายภายใน", "Pay by ") + clock(bill.due) : say("เลยกำหนดแล้ว จ่ายตอนนี้ได้ หรือติดต่อเรา", "This is overdue. Pay now, or contact us.");
    }
    $("billBox").hidden = false;
    $("billSay").textContent =
      just && !bill.owed
        ? say("จ่ายครบแล้ว แล้วพบกันนะคะ", "All paid. See you soon.")
        : bill.waiting
          ? say("ธนาคารกำลังยืนยันการชำระเงิน ไม่ต้องจ่ายซ้ำ อีกสักครู่โหลดหน้านี้ใหม่", "Your bank is still confirming the payment. Do not pay again. Reload this page in a moment.")
          : say("เก็บลิงก์หน้านี้ไว้เฉพาะตัว ใครมีลิงก์ก็เปิดหน้านี้ได้", "Keep this link to yourself. Anyone who has it can open this page.");
  }
  const trouble = ({ message }) => ($("billSay").textContent = say(...(troubles[message] ?? ["ระบบขัดข้อง อีกสักครู่ลองใหม่", "Something went wrong. Try again in a moment."])));
  $("billPay").onclick = async () => {
    $("billPay").disabled = true;
    try {
      const { state, url } = await api.payRest(id, key);
      store.setItem("bill", secret);
      if (url) return location.assign(url);
      await show(state === "paid");
    } catch (error) {
      error.message === "nothing-owed" ? await show(true).catch(trouble) : trouble(error);
    }
    $("billPay").disabled = false;
  };
  addEventListener("pageshow", ({ persisted }) => persisted && location.reload()); // back from Stripe with the browser's own button
  show(back === "done").catch(trouble);
}
