CREATE TABLE bookings (
  id TEXT PRIMARY KEY,
  key_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'started' CHECK (status IN ('started', 'paid', 'booked', 'confirmed', 'cancelled')),
  first TEXT NOT NULL,
  last TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT NOT NULL,
  message TEXT NOT NULL DEFAULT '',
  lang TEXT NOT NULL DEFAULT 'th',
  slip TEXT,
  day TEXT,
  time TEXT,
  synced TEXT, -- the status last sent to the coach's Google Calendar
  consent_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
-- One client for each time. Two people can never hold the same slot.
CREATE UNIQUE INDEX one_per_slot ON bookings (day, time) WHERE day IS NOT NULL AND status <> 'cancelled';
