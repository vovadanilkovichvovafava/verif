CREATE TABLE murr_visits (
  id TEXT PRIMARY KEY NOT NULL,
  visitor TEXT NOT NULL,
  user_id TEXT NOT NULL DEFAULT '',
  day TEXT NOT NULL,
  hour INTEGER NOT NULL,
  started INTEGER NOT NULL,
  last INTEGER NOT NULL,
  active INTEGER NOT NULL DEFAULT 0,
  fresh INTEGER NOT NULL DEFAULT 0,
  events INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT '',
  campaign TEXT NOT NULL DEFAULT '',
  referrer TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  zone TEXT NOT NULL DEFAULT '',
  language TEXT NOT NULL DEFAULT '',
  device TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '',
  os TEXT NOT NULL DEFAULT '',
  browser TEXT NOT NULL DEFAULT '',
  screen TEXT NOT NULL DEFAULT ''
);
CREATE INDEX murr_visits_by_day ON murr_visits (day, started);
CREATE INDEX murr_visits_by_visitor ON murr_visits (visitor, last);
CREATE INDEX murr_visits_by_user ON murr_visits (user_id, last);
CREATE INDEX murr_visits_by_last ON murr_visits (last);
CREATE TABLE murr_visit_events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  visit TEXT NOT NULL,
  kind TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  at INTEGER NOT NULL
);
CREATE INDEX murr_visit_events_by_visit ON murr_visit_events (visit, seq);
