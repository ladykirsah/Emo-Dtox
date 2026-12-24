-- ---- Who may use the back office. Cloudflare Access checks the email first; this says what that person may do. ----
CREATE TABLE people (
  email TEXT PRIMARY KEY,
  role TEXT NOT NULL CHECK (role IN ('manager', 'none')),
  added_at TEXT NOT NULL, -- 'none' is kept only for out_at: the owners are named in wrangler.jsonc
  out_at INTEGER NOT NULL DEFAULT 0 -- sign-ins from before this moment, in milliseconds, no longer count
);
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,            -- shown on the security page; opens nothing
  key_hash TEXT NOT NULL UNIQUE,  -- of the key in that browser's cookie
  sign_in TEXT NOT NULL UNIQUE,   -- of the Access sign-in it began with, so one sign-in starts one session
  email TEXT NOT NULL,
  device TEXT NOT NULL,           -- of a random number that stays in that browser
  name TEXT NOT NULL,             -- such as "iPhone, Safari"
  place TEXT,
  created INTEGER NOT NULL,       -- all in milliseconds
  seen INTEGER NOT NULL,
  ends INTEGER NOT NULL,
  ended INTEGER
);
CREATE INDEX sessions_of ON sessions (email, seen);

-- ---- What happened. It holds no names of clients, only the booking, so erasing a client erases their name here too. ----
CREATE TABLE activity (
  id INTEGER PRIMARY KEY,
  at TEXT NOT NULL,
  who TEXT NOT NULL,
  what TEXT NOT NULL,
  booking TEXT,
  detail TEXT
);
CREATE INDEX activity_at ON activity (at);
CREATE TRIGGER activity_stays BEFORE UPDATE ON activity BEGIN SELECT RAISE(ABORT, 'the record cannot be changed'); END;
CREATE TRIGGER activity_kept BEFORE DELETE ON activity WHEN OLD.at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-360 days') BEGIN SELECT RAISE(ABORT, 'the record cannot be erased yet'); END;

-- ---- When the coach works ----
CREATE TABLE settings (name TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE days_off (
  id TEXT PRIMARY KEY,
  first TEXT NOT NULL,
  last TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT ''
);
CREATE TABLE slots (
  day TEXT NOT NULL,
  time TEXT NOT NULL,
  open INTEGER NOT NULL, -- 1 opened by hand, 0 closed by hand
  PRIMARY KEY (day, time)
) WITHOUT ROWID;

-- A booking the coach added. It is firm at once, and the client may still owe the whole price.
ALTER TABLE bookings ADD COLUMN by_hand INTEGER NOT NULL DEFAULT 0;
