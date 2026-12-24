-- Visits of people who agreed to be counted. Days only, no times, and nothing that leads to a booking.
CREATE TABLE visits (
  id TEXT PRIMARY KEY,
  visitor TEXT NOT NULL,      -- a random number kept in that person's browser
  day TEXT NOT NULL,
  source TEXT NOT NULL,       -- search, facebook, instagram, line, tiktok, youtube, ai, other or direct
  site TEXT,                  -- which site, when the source is other
  medium TEXT,
  campaign TEXT,
  device TEXT NOT NULL,
  lang TEXT NOT NULL,
  wording INTEGER NOT NULL    -- which version of the question they said yes to
);
CREATE INDEX visits_day ON visits (day);
CREATE INDEX visits_visitor ON visits (visitor);
CREATE TABLE marks (
  visit TEXT NOT NULL,
  what TEXT NOT NULL,         -- a section seen, a step reached or a link pressed
  PRIMARY KEY (visit, what)
) WITHOUT ROWID;
