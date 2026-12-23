ALTER TABLE murr_products ADD COLUMN delivery TEXT NOT NULL DEFAULT 'manual' CHECK (delivery IN ('manual','auto'));
ALTER TABLE murr_products ADD COLUMN gift TEXT NOT NULL DEFAULT '';
CREATE TABLE murr_files (
  id TEXT PRIMARY KEY NOT NULL,
  product TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  size INTEGER NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  created TEXT NOT NULL,
  data BLOB NOT NULL
);
CREATE INDEX murr_files_by_product ON murr_files (product, position);
CREATE TABLE murr_grants (
  order_id TEXT NOT NULL,
  file_id TEXT NOT NULL,
  PRIMARY KEY (order_id, file_id)
);
CREATE INDEX murr_grants_by_file ON murr_grants (file_id);
CREATE TABLE murr_push (
  endpoint TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created TEXT NOT NULL
);
CREATE INDEX murr_push_by_user ON murr_push (user_id, created);
ALTER TABLE murr_users ADD COLUMN telegram TEXT NOT NULL DEFAULT '';
CREATE INDEX murr_users_by_telegram ON murr_users (telegram);
