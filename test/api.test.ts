import { env, SELF } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';

const DB = (env as unknown as { DB: D1Database }).DB;
const catalog = {
  products: [
    { id: 'Pokemon_Japanese Booster Box#2', setName: 'SV9', category: 'Booster Box', language: 'Japanese', brand: 'Pokemon', tab: 'Pokemon_Japanese Booster Box', unitPrice: 120, unitPriceUsd: 90 },
  ],
  tabTimestamps: {},
};
beforeEach(async () => {
  await DB.batch([
    DB.prepare("INSERT INTO settings (key, value, updated_at) VALUES ('catalog:Pokemon', ?, ?)").bind(JSON.stringify(catalog), Date.now()),
    DB.prepare("INSERT INTO settings (key, value, updated_at) VALUES ('fx', ?, ?)").bind(JSON.stringify({ USD: 0.72 }), Date.now()),
  ]);
});

const post = (body: unknown) => SELF.fetch('https://pricelist.kollectinc.com/api/orders', {
  method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://pricelist.kollectinc.com', 'cf-connecting-ip': `10.0.0.${Math.floor(Math.random() * 250)}` }, body: JSON.stringify(body),
});
const order = (over: Record<string, unknown> = {}) => ({
  idempotencyKey: crypto.randomUUID(), companyName: 'Card Shop', currency: 'CAD',
  items: [{ productId: 'Pokemon_Japanese Booster Box#2', brand: 'Pokemon', quantity: 3 }], ...over,
});

describe('catalog', () => {
  it('serves products from the cache with security headers', async () => {
    const res = await SELF.fetch('https://pricelist.kollectinc.com/api/products?brand=Pokemon');
    expect(res.status).toBe(200);
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(((await res.json()) as typeof catalog).products).toHaveLength(1);
  });
  it('rejects unknown brands', async () => {
    expect((await SELF.fetch('https://pricelist.kollectinc.com/api/products?brand=Nope')).status).toBe(400);
  });
});

describe('orders', () => {
  it('prices on the server and ignores any price the browser sends', async () => {
    const res = await post(order({ items: [{ productId: 'Pokemon_Japanese Booster Box#2', brand: 'Pokemon', quantity: 3, casePrice: 0.01 }] }));
    expect(res.status).toBe(201);
    const body = (await res.json()) as { orderId: string; totalAmount: number };
    expect(body.totalAmount).toBe(360);
    const row = await DB.prepare('SELECT total_amount_cents FROM orders WHERE id = ?').bind(body.orderId).first<{ total_amount_cents: number }>();
    expect(row?.total_amount_cents).toBe(36000);
    const ev = await DB.prepare('SELECT type FROM order_events WHERE order_id = ?').bind(body.orderId).first<{ type: string }>();
    expect(ev?.type).toBe('order.submitted');
  });

  it('converts to USD with the USD column', async () => {
    const res = await post(order({ currency: 'USD' }));
    expect(((await res.json()) as { totalAmount: number }).totalAmount).toBe(270);
  });

  it('returns the same order for a double submit', async () => {
    const o = order();
    const a = (await (await post(o)).json()) as { orderId: string };
    const res = await post(o);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { orderId: string; duplicate: boolean })).toMatchObject({ orderId: a.orderId, duplicate: true });
    expect((await DB.prepare('SELECT COUNT(*) AS n FROM orders').first<{ n: number }>())?.n).toBe(1);
  });

  it('refuses unknown products, empty orders and bad quantities', async () => {
    expect((await post(order({ items: [{ productId: 'nope', brand: 'Pokemon', quantity: 1 }] }))).status).toBe(422);
    expect((await post(order({ items: [] }))).status).toBe(400);
    expect((await post(order({ items: [{ productId: 'Pokemon_Japanese Booster Box#2', brand: 'Pokemon', quantity: -2 }] }))).status).toBe(400);
    expect((await post(order({ companyName: '  ' }))).status).toBe(400);
  });
});

describe('admin', () => {
  it('requires Cloudflare Access', async () => {
    expect((await SELF.fetch('https://pricelist.kollectinc.com/api/admin/orders')).status).toBe(401);
    expect((await SELF.fetch('https://pricelist.kollectinc.com/api/admin/refresh-catalog', { method: 'POST' })).status).toBe(401);
  });
  it('has no public cache-clear endpoint', async () => {
    expect((await SELF.fetch('https://pricelist.kollectinc.com/api/clear-cache')).status).toBe(404);
  });
});

describe('abuse protection', () => {
  it('limits orders per IP to 5 a minute', async () => {
    const send = () => SELF.fetch('https://pricelist.kollectinc.com/api/orders', {
      method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://pricelist.kollectinc.com', 'cf-connecting-ip': '192.0.2.7' }, body: JSON.stringify(order()),
    });
    const codes = [];
    for (let i = 0; i < 6; i++) codes.push((await send()).status);
    expect(codes.slice(0, 5).every((s) => s === 201)).toBe(true);
    expect(codes[5]).toBe(429);
  });
});
