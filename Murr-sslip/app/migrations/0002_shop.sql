CREATE TABLE murr_users (
  id TEXT PRIMARY KEY NOT NULL,
  login TEXT NOT NULL UNIQUE,
  salt TEXT NOT NULL,
  hash TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  contact TEXT NOT NULL DEFAULT '',
  created TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE murr_sessions (
  token TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX murr_sessions_by_user ON murr_sessions (user_id);
--> statement-breakpoint
CREATE TABLE murr_messages (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  thread TEXT NOT NULL,
  author TEXT NOT NULL CHECK (author IN ('user','staff')),
  label TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL,
  created TEXT NOT NULL,
  seen INTEGER NOT NULL DEFAULT 0 CHECK (seen IN (0,1))
);
--> statement-breakpoint
CREATE INDEX murr_messages_by_thread ON murr_messages (thread, seq);
--> statement-breakpoint
CREATE TABLE murr_settings (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);
--> statement-breakpoint
ALTER TABLE cabinet_orders ADD COLUMN currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency IN ('USD','EUR','RUB'));
--> statement-breakpoint
ALTER TABLE cabinet_orders ADD COLUMN shown_cents INTEGER NOT NULL DEFAULT 0;
