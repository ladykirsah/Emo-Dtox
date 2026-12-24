-- People whom no free time suits, asking for another. No money and no booking yet.
CREATE TABLE asks (
  id TEXT PRIMARY KEY,
  booking TEXT,                   -- when they had already paid and lost their time
  days TEXT NOT NULL,             -- a JSON list of weekdays, 0 for Sunday; empty means any
  times TEXT NOT NULL,            -- a JSON list of morning, afternoon, evening; empty means any
  earliest TEXT,                  -- the first day that would suit
  note TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  contact_kind TEXT NOT NULL CHECK (contact_kind IN ('phone', 'email', 'line')),
  contact TEXT NOT NULL,
  lang TEXT NOT NULL,
  consent_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  done_at TEXT                    -- when the coach dealt with it
);
CREATE INDEX asks_open ON asks (created_at) WHERE done_at IS NULL;
