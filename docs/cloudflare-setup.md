# Cloudflare setup

Cloudflare account: ops@kollectinc.com. The kollectinc.com zone must be in this account.

## 1. Database
```sh
npx wrangler d1 create order-portal     # paste the database_id into wrangler.jsonc
npm run db:migrate:remote
```

## 2. Deploy from GitHub (Workers Builds)
Workers & Pages → Create → Import a repository → `kollect-ops/b2b-pricelist`.
- Build command: `npm ci && npm run build`
- Deploy command: `npx wrangler d1 migrations apply order-portal --remote && npx wrangler deploy`
- Production branch: `main`.
Secrets: `npx wrangler secret put GOOGLE_SERVICE_ACCOUNT` (and `TURNSTILE_SECRET` if used).

The custom domain `order.kollectinc.com` is created by the first deploy (`routes` in `wrangler.jsonc`), with its DNS record and certificate.

## 3. Staff access (required)
Zero Trust (team `ldb-duel-orders`) → Access → Applications → Add → Self-hosted:
- Name `Order Portal admin`, domain `order.kollectinc.com`, path `api/admin`.
- Policy: Allow, emails = Kollect staff.
- Copy the **Application Audience (AUD) tag** into `ADMIN_ACCESS_AUD`.

## 4. Customer sign-in (optional, `CUSTOMER_ACCESS`)
To allow only approved customer emails: add a second Self-hosted application on `order.kollectinc.com` (no path), login method **One-time PIN**, policy Allow → emails (or an Access group "Kollect customers"). Put its AUD in `CUSTOMER_ACCESS_AUD` and set `CUSTOMER_ACCESS` to `on`. Customers then enter their email and a 6-digit code. Access Free covers 50 users.

## 5. Bot check (optional, recommended while the portal is open)
Turnstile → Add widget → domain `order.kollectinc.com`, Managed. Site key → `TURNSTILE_SITE_KEY`; secret → `npx wrangler secret put TURNSTILE_SECRET`.

## 6. Zone settings for kollectinc.com
- SSL/TLS: Full (strict); Always Use HTTPS on; Min TLS 1.2.
- Security → Bots: Bot Fight Mode on.
- Optional WAF rate-limiting rule: `order.kollectinc.com/api/orders`, 10 requests / 10 s per IP → Block.

## 7. Cut-over
1. Test on order.kollectinc.com (place one order with a test company name).
2. Tell customers the new address. On Replit, replace the page with a link to the new address, or keep it running for a week and then stop it.
3. Plan: Workers Free allows 10 ms CPU per request. If `wrangler tail` shows `exceededCpu` on the catalog refresh, move to Workers Paid ($5/month).
