// Sample people for the preview. None of them are real.
{
  const day = (n) => new Date(Date.now() + 7 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
  const person = (id, status, first, more) => ({ id, status, first, last: "ตัวอย่าง", phone: "0800000000", email: "sample@example.com", message: "", lang: "th", slip: 1, day: null, time: null, in_calendar: 1, ...more });
  const bookings = [
    person("1", "booked", "มะลิ", { day: day(3), time: "10:00", message: "สะดวกคุยทางโทรศัพท์ช่วงเย็น" }),
    person("2", "booked", "ใบบัว", { day: day(5), time: "13:30" }),
    person("3", "confirmed", "Sam", { day: day(8), time: "10:00", lang: "en" }),
    person("4", "started", "ตะวัน", { slip: 0 }),
  ];
  globalThis.demoCall = async (method, path, data) => {
    const i = bookings.findIndex((b) => path === "bookings/" + b.id);
    if (method === "DELETE") bookings.splice(i, 1);
    if (method === "POST") bookings[i].status = data.status;
    return method === "GET" ? { bookings: structuredClone(bookings), calendar: true } : { ok: true, calendar: true };
  };
  globalThis.confirm = () => true; // the preview frame cannot show browser questions
  globalThis.demoSlip = () => "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="480" height="640"><rect width="480" height="640" fill="#f1e4d5"/><text x="240" y="320" text-anchor="middle" font-size="32" fill="#3b1a31">ตัวอย่างสลิป</text></svg>');
}
