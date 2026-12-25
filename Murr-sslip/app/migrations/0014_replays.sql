CREATE TABLE murr_replays (
  visit TEXT NOT NULL,
  part TEXT NOT NULL,
  n INTEGER NOT NULL,
  at INTEGER NOT NULL,
  lasts INTEGER NOT NULL,
  taps INTEGER NOT NULL DEFAULT 0,
  size INTEGER NOT NULL,
  body BLOB NOT NULL,
  PRIMARY KEY (visit, part, n)
);
CREATE INDEX murr_replays_by_time ON murr_replays (at);
