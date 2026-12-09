# Order automations (hook point)

Not built yet. This is where they plug in.

Every order is saved in D1 together with an `order_events` row (`type = 'order.submitted'`, `delivered_at = NULL`) in the same batch, so there is never an order without its event.

`deliverOrderEvents` in `src/hooks.ts` runs every 5 minutes. To add an automation:
1. Read pending events (`delivered_at IS NULL`), load each order with `loadOrder`.
2. Deliver them: a Cloudflare Queue (another Worker consumes), a signed webhook (HMAC with a secret), a row in a Google Sheet, or a Shopify/ERP API call.
3. Set `delivered_at` only after success, so failures retry.

Keep order data minimal in anything sent outside Cloudflare, and sign every outbound webhook.
