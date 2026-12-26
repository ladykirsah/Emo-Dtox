-- The chosen time is kept while the client pays.
ALTER TABLE bookings ADD COLUMN hold INTEGER; -- until when, in milliseconds; only counts before payment
ALTER TABLE bookings ADD COLUMN want TEXT; -- "day time" that was let go when the hold ran out

-- A second key for the client's private link. It shows the bills and takes the rest of the price, and nothing else.
-- It is kept as it is, because reminders have to repeat the link.
ALTER TABLE bookings ADD COLUMN bill_key TEXT;

-- Payment through Stripe. A booking paid by slip leaves these empty.
ALTER TABLE bookings ADD COLUMN session TEXT; -- the last payment page made for this booking
ALTER TABLE bookings ADD COLUMN payment TEXT; -- the first payment, once Stripe says the money has arrived
ALTER TABLE bookings ADD COLUMN total INTEGER; -- the price when they booked, in satang
ALTER TABLE bookings ADD COLUMN reminded INTEGER NOT NULL DEFAULT 0; -- how many reminders about the rest were sent

-- A deposit and the rest are two payments, each with its own bill.
CREATE TABLE payments (
  id TEXT PRIMARY KEY, -- Stripe's own id
  booking TEXT NOT NULL,
  amount INTEGER NOT NULL, -- in satang
  method TEXT, -- promptpay, card and so on
  receipt TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX payments_of ON payments (booking);

CREATE TABLE refunds (
  id TEXT PRIMARY KEY, -- Stripe's own id
  booking TEXT NOT NULL,
  payment TEXT NOT NULL,
  amount INTEGER NOT NULL, -- in satang
  state TEXT NOT NULL, -- Stripe's words: requires_action, pending, succeeded, failed, canceled
  reason TEXT, -- why it failed
  answer_by TEXT, -- when Stripe stops waiting for the client's bank account
  created_at TEXT NOT NULL
);
CREATE INDEX by_booking ON refunds (booking);
