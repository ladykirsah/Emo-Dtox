// Emails that go to clients by themselves, every morning at 09:00 in Bangkok.
import site from "../site.json";
import { balance, choose, soon } from "../src/mails.js";
import { linkTo, log } from "./bookings.js";
import { byStripe, newest, withChanges } from "./live.js";
import { moneyOf } from "./stripe.js";
import { reminder } from "./terms.js";
import { bangkokDay } from "./times.js";

export const canMail = (env) => !!(env.EMAIL && env.NOTIFY_FROM && site.url);
// The coach can turn each one off in the back office.
export async function switches(env) {
  const row = await env.DB.prepare("SELECT value FROM settings WHERE name='emails'").first();
  return { soon: true, balance: true, ...(row && JSON.parse(row.value)) };
}

// `now` is only given by the tests. Returns how many emails were sent.
export async function remind(env, now = Date.now()) {
  if (!canMail(env)) return 0;
  const on = await switches(env);
  const row_ = await newest(env);
  const { contact } = withChanges(row_ ? JSON.parse(row_.data) : {});
  const { results } = await env.DB.prepare("SELECT * FROM bookings WHERE status='confirmed' AND email<>'' AND day >= ? ORDER BY day, time").bind(bangkokDay(now)).all();
  let sent = 0;
  const send = async (row, kind, { subject, text }, then) => {
    try {
      await env.EMAIL.send({ from: env.NOTIFY_FROM, to: row.email, subject, text });
      await then.run();
      sent++;
      log("reminded", { id: row.id, kind });
    } catch (error) {
      console.error(JSON.stringify({ message: "reminder not sent", id: row.id, kind, error: error.code ?? String(error) }));
    }
  };
  const mailTo = (row) => ({ ...row, line: contact.line, place: site.session.place, link: site.url.replace(/\/$/, "") + linkTo(row), owed: 0 });
  // Once only, and not to someone who paid within the last hour and may still be choosing.
  const { results: undated } = await env.DB.prepare(
    "SELECT * FROM bookings WHERE status='paid' AND day IS NULL AND payment IS NOT NULL AND email<>'' AND nudged IS NULL AND id IN (SELECT booking FROM payments WHERE created_at < ?)",
  )
    .bind(new Date(now - 3600e3).toISOString())
    .all();
  for (const row of undated) await send(row, "choose", choose(mailTo(row)), env.DB.prepare("UPDATE bookings SET nudged='choose' WHERE id=?").bind(row.id));
  for (const row of results) {
    const money = await moneyOf(env, row);
    const owes = byStripe && on.balance && (row.payment || row.by_hand) ? reminder(money, row, now) : 0;
    const mail = mailTo(row);
    const time = `${row.day} ${row.time}`;
    if (on.soon && row.day === bangkokDay(now, 1) && row.nudged !== time) {
      await send(row, "soon", soon(owes ? { ...mail, owed: money.owed, due: money.due } : mail), env.DB.prepare("UPDATE bookings SET nudged=?, reminded=MAX(reminded, ?) WHERE id=?").bind(time, owes, row.id));
    } else if (owes) {
      await send(row, "balance", balance({ ...mail, owed: money.owed, due: money.due }), env.DB.prepare("UPDATE bookings SET reminded=? WHERE id=?").bind(owes, row.id));
    }
  }
  return sent;
}
