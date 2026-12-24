// Stands in for the booking server in the preview. Nothing leaves the page.
const api = {
  async times() {
    const days = [];
    for (let i = 1; i <= 90; i++) {
      const day = new Date(Date.now() + 7 * 3600e3 + i * 864e5);
      if (day.getUTCDay() && i % 11 !== 10) days.push({ day: day.toISOString().slice(0, 10), times: ["10:00", "13:30", "17:00"].filter((_, n) => (i + n) % 3) });
    }
    return { days };
  },
  ask: async () => ({}),
  register: async () => ({ id: "demo", key: "demo", bill: "demo" }),
  update: async () => ({}),
  slip: async ({ day, time }) => ({ day, time }),
  // The preview has no payment page to open, so it goes on as if the client had paid, with sample bills.
  kept: (more) => {
    const all = { deposit: true, ...JSON.parse(sessionStorage.getItem("sample") ?? "{}"), ...more };
    sessionStorage.setItem("sample", JSON.stringify(all));
    return all;
  },
  async pay({ day, time }, plan) {
    const deposit = plan === "deposit";
    api.kept({ deposit, rest: false, day, time });
    const due = Date.parse(`${day}T${time}:00+07:00`) - 24 * 3600e3;
    return { state: "paid", receipt: deposit ? "bill-sample-deposit.html" : "bill-sample.html", paid: deposit ? 500000 : 1590000, owed: deposit ? 1090000 : 0, due: deposit ? due : null, day, time };
  },
  payment: (ticket) => api.pay(ticket, ticket.plan),
  async bill() {
    const { deposit, rest, ...at } = api.kept();
    const { day, time } = at.day ? at : { day: (await api.times()).days[2].day, time: "10:00" };
    const payments = deposit ? [{ amount: 500000, receipt: "bill-sample-deposit.html" }, ...(rest ? [{ amount: 1090000, receipt: "bill-sample-balance.html" }] : [])] : [{ amount: 1590000, receipt: "bill-sample.html" }];
    const owed = deposit && !rest ? 1090000 : 0;
    return { status: "confirmed", day, time, total: 1590000, owed, due: owed ? Date.parse(`${day}T${time}:00+07:00`) - 24 * 3600e3 : null, payments, refunds: [] };
  },
  async payRest() {
    api.kept({ rest: true });
    return { state: "paid" };
  },
  book: async (_, day, time) => ({ day, time }),
};
