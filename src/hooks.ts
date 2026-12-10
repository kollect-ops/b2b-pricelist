import type { Env } from './types';

// Hook point for future automations (order tracking, fulfilment).
//
// Every saved order also gets an `order.submitted` row in `order_events`, written in the same D1
// batch as the order, so no order can be saved without its event. Nothing consumes the events yet.
// To add an automation, deliver pending events from here (e.g. to a Cloudflare Queue, a signed
// webhook, or a Google Sheet), then set `delivered_at`. See docs/automations.md.
export async function deliverOrderEvents(_env: Env): Promise<void> {
  // Intentionally empty until an automation is scoped.
}
