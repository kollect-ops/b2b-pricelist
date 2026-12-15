-- Download links for the full price list PDF, emailed to Kollect sales staff (src/lib/pricelist-link.ts).
-- Only the SHA-256 of the link's token is stored, so a copy of this table cannot be used to download.
CREATE TABLE pricelist_links (
  token_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,                 -- staff address the link was sent to (allowed by PRICELIST_EMAILS)
  created_at INTEGER NOT NULL,         -- ms
  expires_at INTEGER NOT NULL,         -- ms
  downloads INTEGER NOT NULL DEFAULT 0,
  last_download_at INTEGER
);
CREATE INDEX pricelist_links_email ON pricelist_links(email, created_at);
