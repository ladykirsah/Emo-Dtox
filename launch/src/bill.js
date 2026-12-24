// Shows one bill from its private link: /bill#<booking>.<key>
{
  const $ = (id) => document.getElementById(id);
  const english = document.documentElement.lang === "en";
  const say = (th, en) => (english ? en : th);
  const baht = (satang) => (satang / 100).toLocaleString("en-US") + say(" บาท", " THB");
  const [id, key] = location.hash.slice(1).split(".");
  const refundWords = {
    succeeded: ["คืนเงินแล้ว", "Refunded"],
    requires_action: ["กำลังคืนเงิน รอบัญชีธนาคารของคุณในอีเมลจาก Stripe", "Refund waiting for your bank account, in Stripe's email"],
    pending: ["กำลังโอนคืน", "Refund on its way"],
  };
  const troubles = {
    "not-found": ["ไม่พบบิลนี้ ตรวจว่าคัดลอกลิงก์มาครบ หรือติดต่อเรา", "We cannot find this bill. Check that the whole link was copied, or contact us."],
    offline: ["เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ตแล้วโหลดหน้านี้ใหม่", "No connection. Check your internet and reload this page."],
  };
  const show = async () => {
    if (!id || !key) throw new Error("not-found");
    const bill = await api.bill(id, key);
    const day = bill.day && new Date(bill.day + "T00:00:00Z").toLocaleDateString(say("th-TH", "en-GB"), { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" });
    const rows = [
      [say("เลขที่", "Bill no."), "GA-" + id.slice(0, 8).toUpperCase()],
      [say("รายการ", "For"), say("เซสชันส่วนตัวกับโค้ชแก้ว ประมาณ 3 ชั่วโมง", "Private session with Coach Kaew, about 3 hours")],
      [say("วันนัด", "Session"), bill.status === "cancelled" ? say("ยกเลิกแล้ว", "Cancelled") : day ? day + say(" เวลา ", " at ") + bill.time : say("ยังไม่ได้เลือกเวลา", "Not chosen yet")],
      ...bill.refunds.filter(({ state }) => refundWords[state]).map(({ amount, state }) => [say(...refundWords[state]), baht(amount)]),
      [say("ชำระแล้ว", "Paid"), baht(bill.amount)],
    ];
    $("billRows").replaceChildren(
      ...rows.map(([name, value], i) => {
        const row = document.createElement("div");
        if (i === rows.length - 1) row.className = "total";
        row.append(Object.assign(document.createElement("dt"), { textContent: name }), Object.assign(document.createElement("dd"), { textContent: value }));
        return row;
      }),
    );
    $("billOpen").hidden = !bill.receipt;
    if (bill.receipt) $("billOpen").href = bill.receipt;
    $("billBox").hidden = false;
    $("billSay").textContent = say("เก็บลิงก์หน้านี้ไว้เฉพาะตัว ใครมีลิงก์ก็เปิดบิลนี้ได้", "Keep this link to yourself. Anyone who has it can open this bill.");
  };
  show().catch(({ message }) => ($("billSay").textContent = say(...(troubles[message] ?? ["เปิดบิลไม่ได้ตอนนี้ อีกสักครู่ลองใหม่", "We cannot open the bill right now. Try again in a moment."]))));
}
