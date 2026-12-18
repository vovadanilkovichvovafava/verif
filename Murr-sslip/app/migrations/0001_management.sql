CREATE TABLE murr_plans (
  id TEXT PRIMARY KEY NOT NULL CHECK (id IN ('cp','cm','cu','ts','tp')),
  price_cents INTEGER NOT NULL CHECK (typeof(price_cents) = 'integer' AND price_cents BETWEEN 1 AND 9999999),
  available INTEGER NOT NULL CHECK (available IN (0,1))
);
--> statement-breakpoint
ALTER TABLE cabinet_orders ADD COLUMN customer TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE cabinet_orders ADD COLUMN progress TEXT NOT NULL DEFAULT 'new' CHECK (progress IN ('new','working','issued','cancelled'));
--> statement-breakpoint
ALTER TABLE cabinet_orders ADD COLUMN note TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE cabinet_orders ADD COLUMN message TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE cabinet_orders ADD COLUMN updated TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE cabinet_orders ADD COLUMN history TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(history) AND json_type(history) = 'array');
--> statement-breakpoint
CREATE INDEX murr_orders_by_date ON cabinet_orders (created DESC);
