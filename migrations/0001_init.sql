-- Every submitted order, saved before any email is sent, so nothing is lost if Gmail fails.
CREATE TABLE orders (
  id TEXT PRIMARY KEY,                 -- e.g. KO-20261209-7F3K
  idempotency_key TEXT NOT NULL UNIQUE,-- sent by the browser once per order; a double submit returns the same order
  created_at INTEGER NOT NULL,         -- ms
  company_name TEXT NOT NULL,
  contact_email TEXT,                  -- signed-in email when customer sign-in is on, else NULL
  notes TEXT,
  currency TEXT NOT NULL,              -- CAD, USD, GBP, EUR
  total_quantity INTEGER NOT NULL,
  total_amount_cents INTEGER NOT NULL, -- computed on the server from the catalog, never from the browser
  ip_country TEXT,
  email_status TEXT NOT NULL DEFAULT 'pending', -- pending | sent | failed
  email_attempts INTEGER NOT NULL DEFAULT 0,
  email_error TEXT,
  email_sent_at INTEGER
);
CREATE INDEX orders_created ON orders(created_at);
CREATE INDEX orders_email_status ON orders(email_status);

CREATE TABLE order_items (
  order_id TEXT NOT NULL REFERENCES orders(id),
  line INTEGER NOT NULL,
  product_id TEXT NOT NULL,
  brand TEXT NOT NULL,
  tab TEXT NOT NULL,
  set_name TEXT NOT NULL,
  category TEXT,
  language TEXT,
  unit_label TEXT NOT NULL,            -- what one quantity means: case, box, pack, ...
  unit_price_cents INTEGER NOT NULL,
  quantity INTEGER NOT NULL,
  line_total_cents INTEGER NOT NULL,
  PRIMARY KEY (order_id, line)
);

-- Outbox for future automations (tracking, fulfilment). One row per event, written in the same
-- batch as the order. Nothing consumes it yet; see docs/automations.md.
CREATE TABLE order_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id TEXT NOT NULL REFERENCES orders(id),
  type TEXT NOT NULL,                  -- order.submitted
  created_at INTEGER NOT NULL,
  delivered_at INTEGER
);
CREATE INDEX order_events_pending ON order_events(delivered_at);

-- Small key/value store: Google token cache, parsed catalog per brand, FX rates, refresh cursor.
CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
