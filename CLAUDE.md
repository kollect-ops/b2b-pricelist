# Kollect Order Portal

Read README.md first. Wholesale price list and order form for Kollect's B2B customers at https://order.kollectinc.com. Customers pick products from a catalog kept in Google Sheets and submit an order; the order is saved and emailed to Kollect.

## Stack
- Cloudflare Worker (TypeScript, Hono, zod) in `src/`, D1 database, React + Vite app in `web/`, types shared in `shared/model.ts`. Same stack and Cloudflare account (ops@kollectinc.com) as Operating Board, CMP and LDB Orders.
- Google through a service account: Sheets read-only, Gmail send-only as `ORDER_SENDER` (domain-wide delegation). `docs/google-setup.md`.
- Pushing to `main` deploys through Workers Builds (migrations first, then `wrangler deploy`).

## Layout
| Path | Purpose |
| --- | --- |
| `src/index.ts` | Routing, security headers, page CSP, cron (catalog refresh, email retry, order events) |
| `src/routes/public.ts` | Customer API: `/api/config`, `/api/products`, `/api/fx-rates`, `POST /api/orders` |
| `src/routes/admin.ts` | Staff API under `/api/admin` (Cloudflare Access): refresh catalog, list orders, resend email |
| `src/lib/sheetparse.ts` | Sheet tab → products (pure, tested). Tab exclusions live here |
| `src/lib/catalog.ts` | Reads the workbook on the cron, caches each brand in D1 `settings` |
| `src/lib/pricing.ts` | `priceFor`: the one price rule, used by server and web |
| `src/lib/orders.ts` | Validate, price, save (with event), email, retry |
| `src/lib/email.ts` | Order email (all values escaped) |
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
- Never email an address typed by a visitor (the portal must not become a spam relay). Only `ORDER_RECIPIENTS` and the Access-verified customer email.
- Do not remove the `401 Games` tab exclusion until Kollect says it is ready.
- Keep `workers_dev` and `preview_urls` false: only the custom domain may serve the app.
- Run `npm test` and `npm run typecheck` before pushing.

## Porting status (2026-12-09)
The backend is rebuilt from HANDOFF.md. Still to port from the Replit export: the order page (`client/src` → `web/src`), the brand-specific sheet parsing (`server/google-sheets.ts` → `src/lib/sheetparse.ts`), and the per-brand price column rule (→ `src/lib/pricing.ts`). Until then `web/` is a placeholder.
