# Kollect Order Portal

Wholesale price list and order form for Kollect Inc's B2B customers, at **https://pricelist.kollectinc.com**. Replaces the Replit app (kollect-price-list.replit.app), on the same address customers already use.

**How it works:** the catalog lives in a Google Sheet (one tab per brand/product type, plus `FX List`). Every 5 minutes the Worker reads it and caches it. Customers browse, build an order, and submit. The server re-prices the order from the catalog, saves it in D1, emails it to `ORDER_RECIPIENTS`, and records an `order.submitted` event for future automations.

## What changed from Replit

| Replit | Now |
| --- | --- |
| Express server on Replit | Cloudflare Worker on pricelist.kollectinc.com |
| Orders only emailed | Saved in D1 first, then emailed; failed emails retried by cron |
| Prices and totals trusted from the browser | Server prices every order from the catalog |
| Email HTML built from raw input | Every value escaped |
| Public `GET /api/clear-cache` | `POST /api/admin/refresh-catalog`, staff only (Cloudflare Access) |
| Visitor IPs sent to ip-api.com | Country from Cloudflare (`request.cf.country`) |
| Gmail/Sheets via Replit connectors and a personal refresh token | Google service account: Sheets read-only, Gmail send-only |
| No abuse protection | Per-IP rate limits, same-origin check, optional Turnstile, double-submit protection |
| Open to anyone | Open by default; one setting turns on approved-email sign-in (Cloudflare Access) |

## Commands

```sh
npm install
cp .dev.vars.example .dev.vars   # then fill it in
npm run db:migrate:local
npm run dev                      # http://localhost:8787
npm run dev:web                  # UI with hot reload on :5173 (proxies /api to :8787)
npm test
npm run typecheck
npm run deploy                   # normally done by pushing to main
```

## Setup (once)
1. Google: `docs/google-setup.md`.
2. Cloudflare (D1, Workers Builds, domain, Access, Turnstile): `docs/cloudflare-setup.md`.

## Making changes with Claude Code (or any model)
Open the repo and describe the change. `CLAUDE.md` gives the layout and the rules. Push to a branch, open a pull request, and merge to `main` to deploy.
