import Stripe from "stripe";
import site from "../site.json";
import { bangkokDay } from "./times.js";

// Clients pay on Stripe's own page, so card and bank details never reach this site.
const PRICE = site.price * 100; // Stripe counts in satang
export const byStripe = site.payment === "stripe";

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
  const charge = intent?.latest_charge;
  const { meta } = await env.DB.prepare(
    "UPDATE bookings SET payment=?, amount=?, method=?, receipt=?, status=CASE status WHEN 'started' THEN 'paid' ELSE status END WHERE id=? AND payment IS NULL",
  )
    .bind(intent.id, session.amount_total, charge?.payment_method_details?.type ?? null, charge?.receipt_url ?? null, id)
    .run();
  if (meta.changes) console.log(JSON.stringify({ message: "paid", id }));
  else {
    const row = await env.DB.prepare("SELECT payment FROM bookings WHERE id=?").bind(id).first();
    // Should not happen. The money is in Stripe, so a person has to look at it there.
    if (row?.payment !== intent.id) console.error(JSON.stringify({ message: "payment without a booking, or paid twice", id, payment: intent.id }));
  }
  return true;
}

const look = (env, id) => stripe(env).checkout.sessions.retrieve(id, { expand: ["payment_intent.latest_charge"] });

// Asks Stripe where a payment stands: paid, waiting, open or none.
export async function standing(env, row) {
  if (row.payment) return { state: "paid" };
  if (!row.session) return { state: "none" };
  const session = await look(env, row.session);
  if (await record(env, session)) return { state: "paid" };
  if (session.status === "complete") return { state: "waiting" };
  return session.status === "open" ? { state: "open", session } : { state: "none" };
}

// A payment page takes money for about half an hour, the shortest Stripe allows. Rounding lets two quick presses share a page.
const closesAt = () => Math.ceil((Date.now() / 1000 + 31 * 60) / 300) * 300;

// Gives the address of a payment page and when it closes. An open page is used again, so nobody pays twice.
export async function paymentPage(env, row, origin) {
  const { state, session } = await standing(env, row);
  if (state === "paid" || state === "waiting") return { state };
  const locale = row.lang === "en" ? "en" : "th";
  if (state === "open") {
    const same = session.customer_email === row.email && session.amount_total === PRICE;
    if (same && session.expires_at * 1000 > Date.now() + 10 * 60e3) return { state, url: session.url, closes: session.expires_at * 1000 };
    await stripe(env).checkout.sessions.expire(session.id);
  }
  const back = `${origin}/${locale === "en" ? "en/" : ""}?pay=`;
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
            unit_amount: PRICE,
            product_data: { name: locale === "en" ? "Gentle Aura: private session with Coach Kaew, about 3 hours" : "Gentle Aura เซสชันส่วนตัวกับโค้ชแก้ว ประมาณ 3 ชั่วโมง" },
          },
        },
      ],
      adaptive_pricing: { enabled: false }, // everyone pays the price shown on the site, in baht
      payment_intent_data: { receipt_email: row.email, description: `Gentle Aura ${number}`, metadata: { booking: row.id } },
      success_url: back + "done#start",
      cancel_url: back + "back#start",
    },
    // Two quick presses get the same page.
    { idempotencyKey: [row.id, row.session ?? "first", row.email, locale, PRICE, expires_at].join(":").slice(0, 255) },
  );
  await env.DB.prepare("UPDATE bookings SET session=? WHERE id=?").bind(made.id, row.id).run();
  return { state: "open", url: made.url, closes: expires_at * 1000 };
}

// Before a booking is cancelled or erased, its payment page must stop taking money.
// Returns false if the client has just paid.
export async function closePage(env, row) {
  const { state, session } = await standing(env, row);
  if (state === "open") await stripe(env).checkout.sessions.expire(session.id);
  return state === "open" || state === "none";
}

// Stripe's links to a receipt stop working after 30 days, so ask for a new one each time.
export async function freshReceipt(env, row) {
  try {
    return (await stripe(env).paymentIntents.retrieve(row.payment, { expand: ["latest_charge"] })).latest_charge?.receipt_url ?? row.receipt;
  } catch (error) {
    console.error(JSON.stringify({ message: "receipt link not renewed", id: row.id, error: error.code ?? String(error) }));
    return row.receipt;
  }
}

// ---- Refunds ----
const gone = ["failed", "canceled"];
export const pendingRefund = (refunds) => refunds.some(({ state }) => !gone.includes(state) && state !== "succeeded");
export const leftOver = (row, refunds) => (row.payment ? row.amount - refunds.filter(({ state }) => !gone.includes(state)).reduce((sum, r) => sum + r.amount, 0) : 0);

// What the coach's own rules in site.json give back today, in satang. Without rules there is no suggestion.
export function suggested(row, rules, now) {
  if (!rules || !row.payment) return null;
  if (!row.day) return row.amount;
  const days = (Date.parse(row.day) - Date.parse(bangkokDay(now))) / 864e5;
  const rule = [...rules].sort((a, b) => b.daysBefore - a.daysBefore).find((r) => days >= r.daysBefore);
  return Math.round((row.amount * (rule?.percent ?? 0)) / 100);
}

const iso = (seconds) => (seconds ? new Date(seconds * 1000).toISOString() : null);
const save = (env, booking, refund, then) =>
  env.DB.prepare(`INSERT INTO refunds (id, booking, amount, state, reason, answer_by, created_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT (id) DO ${then}`)
    .bind(refund.id, booking, refund.amount, refund.status, refund.failure_reason ?? null, iso(refund.next_action?.display_details?.expires_at), iso(refund.created))
    .run();

export async function giveBack(env, row, amount, attempt) {
  const refund = await stripe(env).refunds.create(
    {
      payment_intent: row.payment,
      amount,
      reason: "requested_by_customer",
      metadata: { booking: row.id },
      // PromptPay has no way back of its own: Stripe writes to the client and asks for a bank account.
      ...(row.method === "promptpay" && { instructions_email: row.email }),
    },
    { idempotencyKey: `${row.id}:refund:${attempt}` },
  );
  // Stripe's own message may already have brought newer news.
  await save(env, row.id, refund, "NOTHING");
  return refund;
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
    const row = await env.DB.prepare("SELECT id FROM bookings WHERE payment=?").bind(refund.payment_intent).first();
    if (!row) return {};
    await save(env, row.id, refund, "UPDATE SET state=excluded.state, reason=excluded.reason, amount=excluded.amount, answer_by=excluded.answer_by");
    if (event.type === "refund.failed") return { failed: refund };
  }
  return {};
}

export const readMessage = async (env, request) =>
  stripe(env).webhooks.constructEventAsync(await request.text(), request.headers.get("Stripe-Signature") ?? "", env.STRIPE_WEBHOOK_SECRET, undefined, Stripe.createSubtleCryptoProvider());
