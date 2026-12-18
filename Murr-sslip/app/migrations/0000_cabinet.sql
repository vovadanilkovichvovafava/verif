CREATE TABLE cabinet_favorites (
  user_id TEXT PRIMARY KEY NOT NULL,
  favorites TEXT NOT NULL CHECK (json_valid(favorites) AND json_type(favorites) = 'array')
);
--> statement-breakpoint
CREATE TABLE cabinet_orders (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  request_id TEXT NOT NULL,
  items TEXT NOT NULL CHECK (json_valid(items) AND json_type(items) = 'array' AND json_array_length(items) > 0),
  total_cents INTEGER NOT NULL CHECK (total_cents >= 0),
  created TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'demo' CHECK (status IN ('demo', 'cancelled')),
  method TEXT NOT NULL CHECK (method IN ('sbp', 'card')),
  UNIQUE (user_id, request_id)
);
--> statement-breakpoint
CREATE INDEX cabinet_orders_by_owner ON cabinet_orders (user_id, created DESC);
