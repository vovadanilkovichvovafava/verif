CREATE TABLE murr_ledger (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents <> 0),
  kind TEXT NOT NULL CHECK (kind IN ('topup','order','refund','adjust')),
  order_id TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX murr_ledger_by_user ON murr_ledger (user_id, seq);
--> statement-breakpoint
CREATE UNIQUE INDEX murr_ledger_once ON murr_ledger (order_id, kind) WHERE order_id <> '';
--> statement-breakpoint
ALTER TABLE cabinet_orders ADD COLUMN paid_cents INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE cabinet_orders ADD COLUMN renews TEXT NOT NULL DEFAULT '';
