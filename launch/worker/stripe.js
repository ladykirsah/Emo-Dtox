import Stripe from "stripe";
import site from "../site.json";
import { byStripe, HOURS } from "./live.js";
import { ledger } from "./terms.js";

// Clients pay on Stripe's own page, so card and bank details never reach this site.
export { byStripe };

export function stripe(env) {
  if (!env.STRIPE_KEY) throw new Error("STRIPE_KEY is not set");
  // A test key on the live site would give sessions away. A live key on a test site would take real money.
  if (/^\w+_live_/.test(env.STRIPE_KEY) !== site.live) throw new Error("STRIPE_KEY does not match \"live\" in site.json");
  const fake = env.STRIPE_API && new URL(env.STRIPE_API); // only the tests set this
  return new Stripe(env.STRIPE_KEY, {
    httpClient: Stripe.createFetchHttpClient(),
    maxNetworkRetries: 1,
    timeout: 10_000,
    ...(fake && { protocol: "http", host: fake.hostname, port: fake.port }),
  });
}

// Writes down a payment. Safe to call twice, and in any order with the client's return to the site.
async function record(env, session) {
  const id = session.client_reference_id;
  if (session.payment_status !== "paid" || !id) return false;
  const intent = session.payment_intent;
  const charge = intent.latest_charge;
  // A payment for a booking that is no longer here cannot be kept, so a person has to look at it in Stripe.
  if (!(await env.DB.prepare("SELECT 1 FROM bookings WHERE id=?").bind(id).first())) console.error(JSON.stringify({ message: "payment without a booking", id, payment: intent.id }));
  const [{ meta }] = await env.DB.batch([
    env.DB.prepare("INSERT INTO payments (id, booking, amount, method, receipt, created_at) SELECT ?,id,?,?,?,? FROM bookings WHERE id=? ON CONFLICT (id) DO NOTHING").bind(intent.id, session.amount_total, charge?.payment_method_details?.type ?? null, charge?.receipt_url ?? null, new Date().toISOString(), id),
    env.DB.prepare("UPDATE bookings SET payment=COALESCE(payment, ?), status=CASE status WHEN 'started' THEN 'paid' ELSE status END WHERE id=?").bind(intent.id, id),
  ]);
  if (meta.changes) console.log(JSON.stringify({ message: "paid", id }));
  return true;
}

export async function moneyOf(env, row) {
  const [payments, refunds] = await env.DB.batch(["payments", "refunds"].map((what) => env.DB.prepare(`SELECT * FROM ${what} WHERE booking=? ORDER BY created_at`).bind(row.id)));
  return { ...ledger(row, payments.results, refunds.results, HOURS), refunds: refunds.results };
}

const look = (env, id) => stripe(env).checkout.sessions.retrieve(id, { expand: ["payment_intent.latest_charge"] });

// Asks Stripe where the last payment page stands: paid, waiting, open or none.
async function standingOf(env, row) {
  if (!row.session) return { state: "none" };
  const session = await look(env, row.session);
  if (await record(env, session)) return { state: "paid" };
  if (session.status === "complete") return { state: "waiting" };
  return session.status === "open" ? { state: "open", session } : { state: "none" };
}
// Where the first payment stands. Once it is in, the booking counts as paid, whatever happens with the rest.
export const standing = async (env, row) => (row.payment ? { state: "paid" } : standingOf(env, row));
// Looks once more for the rest, for a client who has just come back from paying it.
export const catchUp = (env, row) => standingOf(env, row);

// A payment page takes money for about half an hour, the shortest Stripe allows. Rounding lets two quick presses share a page.
const closesAt = () => Math.ceil((Date.now() / 1000 + 31 * 60) / 300) * 300;

// Gives the address of a payment page and when it closes. An open page is used again, so nobody pays twice.
// `amount` is the whole price, the deposit, or the rest when `rest` is true.
export async function paymentPage(env, row, origin, amount, rest = false) {
  const { state, session } = await standingOf(env, row);
  // The last page of a booking with a deposit was the deposit's, so "paid" there says nothing about the rest.
  if (state === "waiting" || (state === "paid" && !rest)) return { state };
  const locale = row.lang === "en" ? "en" : "th";
  if (state === "open") {
    const same = session.customer_email === row.email && session.amount_total === amount;
    if (same && session.expires_at * 1000 > Date.now() + 10 * 60e3) return { state, url: session.url, closes: session.expires_at * 1000 };
    await stripe(env).checkout.sessions.expire(session.id);
  }
  const what = rest && amount < row.total ? ["ส่วนที่เหลือของ", "Balance for your "] : amount < row.total ? ["มัดจำ", "Deposit for your "] : ["", "Your "];
  const back = `${origin}/${locale === "en" ? "en/" : ""}`;
  const number = "GA-" + row.id.slice(0, 8).toUpperCase(); // the same number as on the client's bill
  const expires_at = closesAt();
  const made = await stripe(env).checkout.sessions.create(
    {
      mode: "payment",
      integration_identifier: "gentle-aura-booking-qmzkhvtw",
      client_reference_id: row.id,
      customer_email: row.email,
      customer_creation: "always", // Stripe only emails about a refund when the payment belongs to a customer
      expires_at,
      locale,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "thb",
            unit_amount: amount,
            product_data: { name: locale === "en" ? `Gentle Aura: ${what[1]}private session with Coach Kaew, about 3 hours` : `Gentle Aura ${what[0]}เซสชันส่วนตัวกับโค้ชแก้ว ประมาณ 3 ชั่วโมง` },
          },
        },
      ],
      adaptive_pricing: { enabled: false }, // everyone pays the price shown on the site, in baht
      payment_intent_data: { receipt_email: row.email, description: `Gentle Aura ${number}`, metadata: { booking: row.id } },
      success_url: back + (rest ? "bill?pay=done" : "?pay=done#start"),
      cancel_url: back + (rest ? "bill?pay=back" : "?pay=back#start"),
    },
    // Two quick presses get the same page.
    { idempotencyKey: [row.id, row.session ?? "first", row.email, locale, amount, expires_at].join(":").slice(0, 255) },
  );
  await env.DB.prepare("UPDATE bookings SET session=? WHERE id=?").bind(made.id, row.id).run();
  return { state: "open", url: made.url, closes: expires_at * 1000 };
}

// Before a booking is cancelled or erased, its payment page must stop taking money.
// Returns false if the client has just paid something the coach has not seen yet.
export async function closePage(env, row) {
  if (!row.session) return true;
  const count = async () => (await env.DB.prepare("SELECT COUNT(*) AS n FROM payments WHERE booking=?").bind(row.id).first()).n;
  const before = await count();
  const { state, session } = await standingOf(env, row);
  if (state === "open") await stripe(env).checkout.sessions.expire(session.id);
  return state !== "waiting" && (await count()) === before;
}

// Stripe's links to a receipt stop working after 30 days, so ask for a new one each time.
export async function freshReceipt(env, { id, method, receipt }) {
  if (method === "transfer") return null; // Stripe has no bill for a bank transfer
  try {
    return (await stripe(env).paymentIntents.retrieve(id, { expand: ["latest_charge"] })).latest_charge?.receipt_url ?? receipt;
  } catch (error) {
    console.error(JSON.stringify({ message: "receipt link not renewed", payment: id, error: error.code ?? String(error) }));
    return receipt;
  }
}

// ---- Refunds ----
const iso = (seconds) => (seconds ? new Date(seconds * 1000).toISOString() : null);
const save = (env, booking, refund, then) =>
  env.DB.prepare(`INSERT INTO refunds (id, booking, payment, amount, state, reason, answer_by, created_at) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT (id) DO ${then}`)
    .bind(refund.id, booking, refund.payment_intent, refund.amount, refund.status, refund.failure_reason ?? null, iso(refund.next_action?.display_details?.expires_at), iso(refund.created))
    .run();

// One refund may cover the deposit and the rest. Stripe needs a separate request for each payment.
export async function giveBack(env, row, parts, attempt) {
  const states = [];
  // Money that came by bank transfer never passed through Stripe. The coach sends it back, and the site writes that down.
  const byHand = parts.filter((p) => p.method === "transfer");
  for (const { id, method, amount } of parts.filter((p) => p.method !== "transfer")) {
    try {
      const refund = await stripe(env).refunds.create(
        {
          payment_intent: id,
          amount,
          reason: "requested_by_customer",
          metadata: { booking: row.id },
          // PromptPay has no way back of its own: Stripe writes to the client and asks for a bank account.
          ...(method === "promptpay" && { instructions_email: row.email }),
        },
        { idempotencyKey: `${row.id}:refund:${attempt}:${id}` },
      );
      // Stripe's own message may already have brought newer news.
      await save(env, row.id, refund, "NOTHING");
      states.push(refund.status);
    } catch (error) {
      error.part = states.length > 0; // some of the money is already on its way
      throw error;
    }
  }
  for (const { id, amount } of byHand) {
    await save(env, row.id, { id: `hand:${attempt}:${id}`, payment_intent: id, amount, status: "succeeded", created: Date.now() / 1000 }, "NOTHING");
    states.push("succeeded");
  }
  return states;
}

// ---- Messages from Stripe ----
// Returns the booking that has just been paid, or the refund that has just failed.
export async function hear(env, event) {
  const { object } = event.data;
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    const session = await look(env, object.id);
    if (await record(env, session)) return { paid: session.client_reference_id };
  }
  if (event.type.startsWith("refund.")) {
    // Messages can arrive out of order, so ask for the newest state. This also covers refunds made in Stripe itself.
    const refund = await stripe(env).refunds.retrieve(object.id);
    const row = await env.DB.prepare("SELECT booking AS id FROM payments WHERE id=?").bind(refund.payment_intent).first();
    if (!row) return {};
    await save(env, row.id, refund, "UPDATE SET state=excluded.state, reason=excluded.reason, amount=excluded.amount, answer_by=excluded.answer_by");
    if (event.type === "refund.failed") return { failed: refund };
  }
  return {};
}

export const readMessage = async (env, request) =>
  stripe(env).webhooks.constructEventAsync(await request.text(), request.headers.get("Stripe-Signature") ?? "", env.STRIPE_WEBHOOK_SECRET, undefined, Stripe.createSubtleCryptoProvider());
