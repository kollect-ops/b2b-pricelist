# Cloudflare setup

Cloudflare account: ops@kollectinc.com. The kollectinc.com zone must be in this account.

## 1. Database
D1 database `b2b-price-list` (created 2026-12-09, id in `wrangler.jsonc`). The deploy command applies migrations.

## 2. Deploy from GitHub (Workers Builds)
Workers & Pages → Create → Import a repository → `kollect-ops/b2b-pricelist`.
- Build command: `npm ci && npm run build`
- Deploy command: `npx wrangler d1 migrations apply b2b-price-list --remote && npx wrangler deploy`
- Production branch: `main`.
Secrets: `npx wrangler secret put GOOGLE_SERVICE_ACCOUNT` (and `TURNSTILE_SECRET` if used).

`pricelist.kollectinc.com` reaches the Worker through a zone route (`routes` in `wrangler.jsonc`) and a proxied DNS record: AAAA `pricelist` -> `100::` (orange cloud on), added by hand on 2026-12-10 after the old Replit A record (34.111.179.208) was deleted. The dashboard refused a Worker custom domain that night ("No zones match"), so do not switch back to `custom_domain` without removing that DNS record first. Rollback to Replit: delete the AAAA record and add A `pricelist` -> 34.111.179.208, DNS only.

## 3. Staff access (required)
Zero Trust (team `ldb-duel-orders`) → Access → Applications → Add → Self-hosted:
- Name `Order Portal admin`, domain `pricelist.kollectinc.com`, path `api/admin`.
- Policy: Allow, emails = Kollect staff.
- Copy the **Application Audience (AUD) tag** into `ADMIN_ACCESS_AUD`.

## 4. Customer sign-in (optional, `CUSTOMER_ACCESS`)
To allow only approved customer emails: add a second Self-hosted application on `pricelist.kollectinc.com` (no path), login method **One-time PIN**, policy Allow → emails (or an Access group "Kollect customers"). Put its AUD in `CUSTOMER_ACCESS_AUD` and set `CUSTOMER_ACCESS` to `on`. Customers then enter their email and a 6-digit code. Access Free covers 50 users.

## 5. Bot check (optional, recommended while the portal is open)
Turnstile → Add widget → domain `pricelist.kollectinc.com`, Managed. Site key → `TURNSTILE_SITE_KEY`; secret → `npx wrangler secret put TURNSTILE_SECRET`.

## 6. Zone settings for kollectinc.com
- SSL/TLS: Full (strict); Always Use HTTPS on; Min TLS 1.2.
- Security → Bots: Bot Fight Mode on.
- Optional WAF rate-limiting rule: `pricelist.kollectinc.com/api/orders`, 10 requests / 10 s per IP → Block.

## 7. Cut-over
1. Test on pricelist.kollectinc.com (place one order with a test company name).
2. Tell customers the new address. On Replit, replace the page with a link to the new address, or keep it running for a week and then stop it.
3. Plan: Workers Free allows 10 ms CPU per request. If `wrangler tail` shows `exceededCpu` on the catalog refresh, move to Workers Paid ($5/month).
