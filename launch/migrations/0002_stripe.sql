-- The chosen time is kept while the client pays.
ALTER TABLE bookings ADD COLUMN hold INTEGER; -- until when, in milliseconds; only counts before payment
ALTER TABLE bookings ADD COLUMN want TEXT; -- "day time" that was let go when the hold ran out

-- A second key that can only show the bill, so its link is safe to keep.
ALTER TABLE bookings ADD COLUMN bill_hash TEXT;

-- Payment through Stripe. A booking paid by slip leaves these empty.
ALTER TABLE bookings ADD COLUMN session TEXT; -- the last payment page made for this booking
ALTER TABLE bookings ADD COLUMN payment TEXT; -- set once Stripe says the money has arrived
ALTER TABLE bookings ADD COLUMN amount INTEGER; -- in satang
ALTER TABLE bookings ADD COLUMN method TEXT; -- promptpay, card and so on
ALTER TABLE bookings ADD COLUMN receipt TEXT;
CREATE INDEX by_payment ON bookings (payment);

CREATE TABLE refunds (
  id TEXT PRIMARY KEY, -- Stripe's own id
  booking TEXT NOT NULL,
  amount INTEGER NOT NULL, -- in satang
  state TEXT NOT NULL, -- Stripe's words: requires_action, pending, succeeded, failed, canceled
  reason TEXT, -- why it failed
  answer_by TEXT, -- when Stripe stops waiting for the client's bank account
  created_at TEXT NOT NULL
);
CREATE INDEX by_booking ON refunds (booking);
