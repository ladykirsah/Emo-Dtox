// Stands in for the booking server in the preview. Nothing leaves the page.
const api = {
  async times() {
    const days = [];
    for (let i = 1; days.length < 9; i++) {
      const day = new Date(Date.now() + 7 * 3600e3 + i * 864e5);
      if (day.getUTCDay()) days.push({ day: day.toISOString().slice(0, 10), times: ["10:00", "13:30", "17:00"].filter((_, n) => (i + n) % 3) });
    }
    return { days };
  },
  register: async () => ({ id: "demo", key: "demo", bill: "demo" }),
  update: async () => ({}),
  slip: async ({ day, time }) => ({ day, time }),
  // The preview has no payment page to open, so it goes on as if the client had paid, with a sample bill.
  pay: async ({ day, time }) => ({ state: "paid", receipt: "bill-sample.html", day, time }),
  payment: async ({ day, time }) => ({ state: "paid", day, time }),
  bill: async () => ({ status: "confirmed", day: (await api.times()).days[1].day, time: "10:00", amount: 1590000, refunds: [], receipt: "bill-sample.html" }),
  book: async (_, day, time) => ({ day, time }),
};
