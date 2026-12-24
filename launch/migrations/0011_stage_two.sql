-- Client pages: a short practical note, such as parking. Never what a client talks about.
CREATE TABLE client_notes (
  phone TEXT PRIMARY KEY, -- written as 0812345678, which is how bookings of one person are found
  note TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Money: what was received and returned each month by bookings that have since been erased.
-- Only sums, so nobody can be found in them, and the monthly totals stay right.
CREATE TABLE kept_money (
  month TEXT NOT NULL, -- 2026-12
  kind TEXT NOT NULL CHECK (kind IN ('in', 'back')),
  method TEXT NOT NULL,
  amount INTEGER NOT NULL, -- in satang
  count INTEGER NOT NULL,
  PRIMARY KEY (month, kind, method)
);

-- Website editing: every version of what the coach can change. The newest one is on the site.
CREATE TABLE site_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  who TEXT NOT NULL,
  restored INTEGER, -- the version that was brought back, or 0 for the starting text
  data TEXT NOT NULL -- {} means the starting text
);

-- Pictures added in the back office. A review shows only with a client's permission.
CREATE TABLE pictures (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('certificate', 'review')),
  type TEXT NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  added_at TEXT NOT NULL,
  allowed_at TEXT, -- the day the client agreed
  allowed_how TEXT, -- line, email, paper
  shown INTEGER NOT NULL DEFAULT 0,
  CHECK (shown = 0 OR kind <> 'review' OR allowed_at IS NOT NULL)
);

-- What a client was offered stays theirs, whatever changes on the site later. In satang; 0 means no deposit.
ALTER TABLE bookings ADD COLUMN deposit INTEGER;
-- The appointment the day-before email was sent for, so that a new time gets a new email.
ALTER TABLE bookings ADD COLUMN nudged TEXT;
