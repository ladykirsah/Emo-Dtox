// Sample people for the preview. None of them are real.
{
  const day = (n) => new Date(Date.now() + 7 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
  const person = (id, status, first, more) => ({ id, status, first, last: "ตัวอย่าง", phone: "0800000000", email: "sample@example.com", message: "", lang: "th", slip: 0, total: 1590000, paid: 1590000, left: 1590000, owed: 0, due: null, link: "https://example.com/bill#sample", payments: [{ amount: 1590000, method: "promptpay" }], refunds: [], day: null, time: null, in_calendar: 1, ...more });
  const bookings = [
    person("1", "confirmed", "มะลิ", { day: day(3), time: "10:00", message: "สะดวกคุยทางโทรศัพท์ช่วงเย็น" }),
    person("2", "confirmed", "Sam", { day: day(8), time: "10:00", lang: "en", payments: [{ amount: 1590000, method: "card" }] }),
    person("9", "confirmed", "ดาว", { day: day(6), time: "13:30", paid: 500000, left: 500000, owed: 1090000, due: Date.parse(day(5) + "T13:30:00+07:00"), payments: [{ amount: 500000, method: "promptpay" }] }),
    person("10", "confirmed", "น้ำ", { day: day(7), time: "17:00", payments: [{ amount: 500000, method: "promptpay" }, { amount: 1090000, method: "promptpay" }] }),
    person("3", "paid", "ใบบัว"),
    person("4", "started", "ตะวัน", { paid: 0, left: 0, link: null, payments: [], wants: { day: day(5), time: "17:00" }, held: true }),
    person("8", "started", "ปลา", { paid: 0, left: 0, link: null, payments: [], wants: { day: day(2), time: "13:30" }, held: false }),
    person("5", "cancelled", "ฟ้า", { day: day(4), time: "13:30", left: 0, refunds: [{ amount: 1590000, state: "requires_action", answer_by: day(40) }] }),
    person("6", "cancelled", "ต้น", { day: day(2), time: "17:00", left: 0, payments: [{ amount: 1590000, method: "card" }], refunds: [{ amount: 1590000, state: "succeeded" }] }),
    person("7", "cancelled", "ฝน", { day: day(1), time: "10:00", refunds: [{ amount: 1590000, state: "failed", reason: "unknown" }] }),
  ];
  globalThis.demoCall = async (method, path, data) => {
    const i = bookings.findIndex((b) => path.split("/")[1] === b.id);
    if (method === "DELETE") bookings.splice(i, 1);
    const b = bookings[i];
    if (path.endsWith("/time")) Object.assign(b, data, { status: "confirmed" });
    else if (path.endsWith("/refund")) {
      if (!(data.amount >= 100 && data.amount <= b.left)) throw new Error("amount");
      b.refunds.push({ amount: data.amount, state: b.payments[0].method === "promptpay" ? "requires_action" : "pending", answer_by: day(45) });
      b.left -= data.amount;
      if (data.cancel) Object.assign(b, { status: "cancelled", owed: 0 });
    } else if (method === "POST") Object.assign(b, { status: data.status, owed: data.status === "cancelled" ? 0 : b.owed });
    return method === "GET" ? { bookings: structuredClone(bookings), calendar: true, payment: "stripe" } : { ok: true, calendar: true };
  };
  globalThis.demoTimes = async () => ({ days: [5, 6, 7, 9].map((n) => ({ day: day(n), times: ["10:00", "13:30", "17:00"].slice(n % 2) })) });
  globalThis.confirm = () => true; // the preview frame cannot show browser questions
  globalThis.demoReceipt = (b, i) => `../bill-sample${b.payments[0].amount === b.total ? "" : i ? "-balance" : "-deposit"}.html`;
  globalThis.demoSlip = () => "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="480" height="640"><rect width="480" height="640" fill="#f1e4d5"/><text x="240" y="320" text-anchor="middle" font-size="32" fill="#3b1a31">ตัวอย่างสลิป</text></svg>');
}
