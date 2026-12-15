import { Hono } from 'hono';
import type { AppEnv } from '../types';
import { refreshCatalog } from '../lib/catalog';
import { loadOrder, sendOrderEmail } from '../lib/orders';
import { assertSameOrigin } from '../lib/security';

// Staff API under /api/admin, behind its own Cloudflare Access application (adminGate).
export const adminApi = new Hono<AppEnv>();

adminApi.get('/me', (c) => c.json({ email: c.get('adminEmail') }));

/** Re-reads the Google Sheet now (replaces Replit's public GET /api/clear-cache). */
adminApi.post('/refresh-catalog', async (c) => {
  assertSameOrigin(c.req.raw, c.env);
  return c.json({ ok: true, ...(await refreshCatalog(c.env)) });
});

adminApi.get('/orders', async (c) => {
  const limit = Math.min(Number(c.req.query('limit') ?? 50) || 50, 200);
  const { results } = await c.env.DB.prepare(
    'SELECT id, created_at, company_name, contact_email, currency, total_quantity, total_amount_cents, price_on_request_items, email_status, email_error FROM orders ORDER BY created_at DESC LIMIT ?',
  ).bind(limit).all();
  return c.json({ orders: results });
});

adminApi.get('/orders/:id', async (c) => c.json(await loadOrder(c.env, c.req.param('id'))));

adminApi.post('/orders/:id/resend-email', async (c) => {
  assertSameOrigin(c.req.raw, c.env);
  await sendOrderEmail(c.env, await loadOrder(c.env, c.req.param('id')));
  return c.json({ ok: true });
});

/** Who asked for the price list PDF link (allowed = 1: staff address, sent a link). */
adminApi.get('/pricelist-requests', async (c) => {
  const limit = Math.min(Number(c.req.query('limit') ?? 100) || 100, 500);
  const { results } = await c.env.DB.prepare(
    'SELECT email, created_at, country, allowed, alerted FROM pricelist_requests ORDER BY created_at DESC LIMIT ?',
  ).bind(limit).all();
  return c.json({ requests: results });
});
