# Kollect Order Portal

Read README.md first. Wholesale price list and order form for Kollect's B2B customers at https://pricelist.kollectinc.com. Customers pick products from a catalog kept in Google Sheets and submit an order; the order is saved and emailed to Kollect.

## Stack
- Cloudflare Worker (TypeScript, Hono, zod) in `src/`, D1 database, React + Vite app in `web/`, types shared in `shared/model.ts`. Same stack and Cloudflare account (ops@kollectinc.com) as Operating Board, CMP and LDB Orders.
- Google through a service account: Sheets read-only, Gmail send-only as `ORDER_SENDER` (domain-wide delegation). `docs/google-setup.md`.
- Pushing to `main` deploys through Workers Builds (migrations first, then `wrangler deploy`).

## Layout
| Path | Purpose |
| --- | --- |
| `web/src/pages/order-form.tsx` | The order page: brand, currency, filters, cart, review, submit |
| `web/src/components/product-list.tsx` | Product tables per tab, per-brand columns, quantity inputs |
| `src/index.ts` | Routing, security headers, page CSP, cron (catalog refresh, email retry, order events) |
| `src/routes/public.ts` | Customer API: `/api/config`, `/api/products`, `/api/fx-rates`, `POST /api/orders` |
| `src/routes/admin.ts` | Staff API under `/api/admin` (Cloudflare Access): refresh catalog, list orders, resend email |
| `src/lib/sheetparse.ts` | Sheet tab → products, per-brand column rules (pure, tested). Tab exclusions live here |
| `src/lib/google.ts` | Service-account tokens, Sheets reads, column A links (Pop Mart) |
| `src/lib/catalog.ts` | Reads the workbook on the cron, caches each brand in D1 `settings` |
| `src/lib/liverates.ts` | Live Bank of Canada rates for a currency the FX List has no rate for; rate order sheet → live → last (pure parts tested) |
| `shared/pricing.ts` | `effectivePrice`: the one price rule, used by the page and the server |
| `src/lib/orders.ts` | Validate, price, save (with event), email, retry |
| `src/lib/email.ts` | Order email (all values escaped) |
| `src/lib/pricelist-link.ts`, `src/lib/pricelist-pdf.ts`, `src/lib/pdf.ts` | Staff price list PDF: PDF icon next to the PRICE LIST heading (`web/src/components/pricelist-link.tsx`) emails a 24-hour download link to `PRICELIST_EMAILS` addresses; any other address gets nothing, is logged in D1 `pricelist_requests` and reported to `PRICELIST_ALERT_TO` (`GET /api/admin/pricelist-requests` lists them); the PDF is built on download by a small built-in PDF writer (no library, keeps CPU low) |
| `src/lib/access.ts` | Cloudflare Access token checks (admin always; customers when `CUSTOMER_ACCESS=on`) |
| `src/lib/security.ts` | Headers, CSP, rate limits, same-origin check, Turnstile |
| `src/hooks.ts` | Hook point for future order automations. `docs/automations.md` |
| `migrations/` | D1 schema. Add a new numbered file for every change; never edit an applied one |
| `test/` | `npm test` (Workers runtime, real D1) |

## Rules (security: B2B customer and sales data is sensitive)
- The server prices every order from its own catalog. Never accept prices, totals or product details from the browser.
- Escape every customer- or sheet-supplied value placed in HTML (`escapeHtml`). Never log request bodies, order contents or tokens.
- No secrets in the repo, `wrangler.jsonc` or logs. Secrets go in with `npx wrangler secret put` (`GOOGLE_SERVICE_ACCOUNT`, `TURNSTILE_SECRET`).
- New staff-only endpoints go under `/api/admin` (behind Access). Customer endpoints that change state must be POST and call `assertSameOrigin` and `rateLimit`.
- Never email an address typed by a visitor (the portal must not become a spam relay). Only `ORDER_RECIPIENTS`, the Access-verified customer email, and a typed address that `PRICELIST_EMAILS` allows (staff, price list link; at most 5 an hour per address). The price list PDF is only reachable through an emailed link: never serve it without a valid token.
- Do not remove the `401 Games` tab exclusion until Kollect says it is ready.
- Keep `workers_dev` and `preview_urls` false: only pricelist.kollectinc.com may serve the app (zone route in `wrangler.jsonc` plus a proxied AAAA `pricelist` -> `100::` DNS record, both needed).
- Run `npm test` and `npm run typecheck` before pushing.

## History
Moved from Replit (kollect-price-list.replit.app) on 2026-12-09. The order page and the sheet parsing are the Replit code, ported unchanged except: orders send only product ids and quantities, the server prices them; no public cache-clear (the logo no longer clears the cache); currency default comes from `/api/config` (Cloudflare's country, `USD_HOSTS`) instead of ip-api.com; the success copy no longer promises the customer an email.
Price on request (2026-12-10): a named sheet row with an empty, zero or "Ask"/"TBD" price is kept (`parseTab`), shown as "Ask", and orderable. `effectivePrice` 0 = price on request; the server saves those lines with `price_on_request = 1`, leaves them out of the total, and the email marks them. "N/A", "Sold out" and other text still hide the row.
Staff price list PDF (2026-12-15): a PDF icon next to the PRICE LIST heading (was hidden white "link" text after the logo) asks for an email; only `PRICELIST_EMAILS` (default `@kollectinc.com`) get a download link (24 h, 10 downloads, token stored hashed in D1 `pricelist_links`). The form accepts any valid email and answers the same for every address. Outside addresses are never emailed: they are logged in `pricelist_requests` and `PRICELIST_ALERT_TO` (admin@kollectinc.com) gets one alert per address a day (max 50 a day), so Kollect can reach out themselves.
USD prices (2026-12-15, Mert): the sheet's USD column when the row has one (Re-Ment: L per case, M per unit); otherwise the CAD price converted with the FX List USD rate, like GBP/EUR. A rate missing from the FX List (row deleted or cell empty) is the live Bank of Canada daily rate (USD, GBP, EUR; fetched at most every 6 hours, kept in `settings.fx_live`), else the last rate the app had (2026-12-16, Mert; `src/lib/liverates.ts`, used by `refreshCatalog`). Sheet rates always win; rate 1 only when none of those exists.
