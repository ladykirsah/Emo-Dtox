// Stands in for the booking server in the preview. Nothing leaves the page.
const api = {
  async times() {
    const days = [];
    for (let i = 1; i <= 30; i++) {
      const day = new Date(Date.now() + 7 * 3600e3 + i * 864e5);
      if (day.getUTCDay() && i % 11 !== 10) days.push({ day: day.toISOString().slice(0, 10), times: ["10:00", "13:30", "17:00"].filter((_, n) => (i + n) % 3) });
    }
    return { days };
  },
  register: async () => ({ id: "demo", key: "demo", bill: "demo" }),
  update: async () => ({}),
  slip: async () => ({}),
  // The preview has no payment page to open, so it goes on as if the client had paid, with sample bills.
  kept: (more) => {
    const all = { deposit: true, ...JSON.parse(later.getItem("sample") ?? "{}"), ...more };
    later.setItem("sample", JSON.stringify(all));
    return all;
  },
  async pay(_, plan) {
    const deposit = plan === "deposit";
    api.kept({ deposit, rest: false, day: null, time: null });
    return { state: "paid", receipt: deposit ? "bill-sample-deposit.html" : "bill-sample.html", paid: deposit ? 500000 : 1590000, owed: deposit ? 1090000 : 0, due: null, day: null, time: null };
  },
  payment: (ticket) => api.pay(ticket, ticket.plan),
  async bill() {
    const { deposit, rest, ...at } = api.kept();
    // The sample bill has a date, unless someone has just tried paying without choosing one.
    const { day, time } = at.day !== undefined ? at : { day: (await api.times()).days[2].day, time: "10:00" };
    const payments = deposit ? [{ amount: 500000, receipt: "bill-sample-deposit.html" }, ...(rest ? [{ amount: 1090000, receipt: "bill-sample-balance.html" }] : [])] : [{ amount: 1590000, receipt: "bill-sample.html" }];
    const owed = deposit && !rest ? 1090000 : 0;
    return { status: day ? "confirmed" : "paid", day, time, total: 1590000, owed, due: owed && day ? Date.parse(`${day}T${time}:00+07:00`) - 24 * 3600e3 : null, payments, refunds: [] };
  },
  async payRest() {
    api.kept({ rest: true });
    return { state: "paid" };
  },
  async book(_, day, time) {
    api.kept({ day, time });
    const { owed, due } = await api.bill();
    return { day, time, owed, due };
  },
};
