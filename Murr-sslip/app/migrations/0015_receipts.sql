CREATE TABLE murr_receipts (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  author TEXT NOT NULL CHECK (author IN ('user','shop')),
  name TEXT NOT NULL,
  size INTEGER NOT NULL,
  created TEXT NOT NULL,
  seen INTEGER NOT NULL DEFAULT 0,
  data BLOB NOT NULL
);
CREATE INDEX murr_receipts_by_user ON murr_receipts (user_id, created);
