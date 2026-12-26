// The money rules. Amounts are in satang and times in milliseconds.
const HOUR = 3600e3;
export const startsAt = ({ day, time }) => Date.parse(`${day}T${time}:00+07:00`);

// When the rest of the price has to be paid, for someone who paid a deposit.
export const dueAt = (row, hours) => (row.day ? startsAt(row) - hours * HOUR : null);

// A deposit is offered until a date so near is chosen that the rest would be due already. The amount is the one they were offered when they registered.
export const depositFor = (row, hours, now) => (row.deposit && (!row.day || dueAt(row, hours) > now) && row.deposit < row.total ? row.deposit : null);

const gone = ["failed", "canceled"];
export const pendingRefund = (refunds) => refunds.some(({ state }) => !gone.includes(state) && state !== "succeeded");

// Everything the site needs to know about one booking's money.
export function ledger(row, payments, refunds, hours) {
  const back = (id) => refunds.filter((r) => r.payment === id && !gone.includes(r.state)).reduce((sum, r) => sum + r.amount, 0);
  const each = payments.map((p) => ({ ...p, left: p.amount - back(p.id) }));
  const paid = each.reduce((sum, p) => sum + p.amount, 0);
  const owed = (paid || row.by_hand) && row.status !== "cancelled" ? Math.max(0, row.total - paid) : 0;
  return { payments: each, paid, left: each.reduce((sum, p) => sum + p.left, 0), owed, due: owed ? dueAt(row, hours) : null };
}

// Shares one refund over the payments, the newest first, because each goes back the way it came.
export function share(payments, amount) {
  const parts = [];
  for (const { id, method, left } of [...payments].reverse()) {
    const part = Math.min(left, amount);
    if (part > 0) parts.push({ id, method, amount: part });
    amount -= part;
  }
  return parts;
}

// One reminder three days before the rest is due and one on the last day. Returns which is due now, or 0.
export function reminder({ owed, due }, row, now) {
  if (!owed || !due || startsAt(row) <= now) return 0;
  const stage = due - now <= 24 * HOUR ? 2 : due - now <= 72 * HOUR ? 1 : 0;
  const fresh = now - Date.parse(row.created_at) < 12 * HOUR; // they have only just booked
  return stage > row.reminded && !(fresh && stage === 1) ? stage : 0;
}
