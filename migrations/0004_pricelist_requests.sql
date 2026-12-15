-- Every request for the price list PDF link, allowed or not (src/lib/pricelist-link.ts), so Kollect
-- can see who tried to get the price list. Addresses outside PRICELIST_EMAILS get no email; an alert
-- goes to PRICELIST_ALERT_TO instead.
CREATE TABLE pricelist_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL,                 -- as typed (lowercased); not verified
  created_at INTEGER NOT NULL,         -- ms
  country TEXT,                        -- Cloudflare's country for the request
  allowed INTEGER NOT NULL,            -- 1 = link emailed (or rate-limited), 0 = outside address
  alerted INTEGER NOT NULL DEFAULT 0   -- 1 = an alert was sent to PRICELIST_ALERT_TO
);
CREATE INDEX pricelist_requests_email ON pricelist_requests(email, created_at);
CREATE INDEX pricelist_requests_created ON pricelist_requests(created_at);
