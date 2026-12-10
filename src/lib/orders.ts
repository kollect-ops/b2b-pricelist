import { z } from 'zod';
import { CURRENCIES, type OrderResponse, type Product } from '../../shared/model';
import type { Env } from '../types';
import { getCatalog, getFx } from './catalog';
import { orderEmail, type EmailOrder } from './email';
import { orderRecipients, sendMail } from './gmail';
import { displayCategory, effectivePrice } from '../../shared/pricing';
import { HttpError, newOrderId, toCents } from './util';

const text = (max: number) => z.string().trim().max(max).transform((s) => s.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ''));

export const orderSchema = z.object({
  idempotencyKey: z.string().uuid(),
  companyName: text(120).pipe(z.string().min(1, 'Company / store name is required')),
  notes: text(1000).optional(),
  currency: z.enum(CURRENCIES),
  items: z.array(z.object({
    productId: z.string().min(1).max(300),
    brand: z.string().min(1).max(40),
    quantity: z.number().int().positive().max(10_000),
  })).min(1, 'Your order is empty').max(500),
  turnstileToken: z.string().max(4096).optional(),
});
export type OrderInput = z.infer<typeof orderSchema>;

/**
 * Prices the order from the server's catalog (never from the browser), saves it with its event in
 * one batch, and returns it. A repeated idempotency key returns the first order instead of a copy.
 */
export async function createOrder(env: Env, input: OrderInput, meta: { contactEmail: string | null; country: string | null }): Promise<{ response: OrderResponse; email?: EmailOrder }> {
  const existing = await env.DB.prepare('SELECT id, total_amount_cents, currency, price_on_request_items FROM orders WHERE idempotency_key = ?')
    .bind(input.idempotencyKey).first<{ id: string; total_amount_cents: number; currency: string; price_on_request_items: number }>();
  if (existing) return { response: { orderId: existing.id, totalAmount: existing.total_amount_cents / 100, currency: existing.currency as OrderInput['currency'],
    priceOnRequestItems: existing.price_on_request_items, duplicate: true } };

  const fx = await getFx(env);
  const catalogs = new Map<string, Map<string, Product>>();
  const lines: EmailOrder['items'] = [];
  const productIds: { id: string; brand: string }[] = [];
  for (const item of input.items) {
    if (!catalogs.has(item.brand)) catalogs.set(item.brand, new Map((await getCatalog(env, item.brand)).products.map((p) => [p.id, p])));
    const product = catalogs.get(item.brand)!.get(item.productId);
    if (!product) throw new HttpError(422, 'Some products in your order are no longer in the price list. Please reload the page and review your order.');
    // No price in the catalog for this currency = price on request ("Ask"): saved with no price,
    // left out of the total, and quoted by Kollect later. The browser can never set a price.
    const price = effectivePrice(product, input.currency, fx);
    const priceOnRequest = !(price > 0);
    const unit = priceOnRequest ? 0 : toCents(price);
    lines.push({ setName: product.setName, category: displayCategory(product), language: product.language, tab: product.tab,
      upcBox: product.upcBox ?? null, unitPriceCents: unit, quantity: item.quantity, lineTotalCents: unit * item.quantity, priceOnRequest });
    productIds.push({ id: product.id, brand: product.brand });
  }

  const order: EmailOrder = {
    id: newOrderId(), createdAt: Date.now(), companyName: input.companyName, contactEmail: meta.contactEmail,
    notes: input.notes || null, currency: input.currency,
    totalQuantity: lines.reduce((s, l) => s + l.quantity, 0),
    totalAmountCents: lines.reduce((s, l) => s + l.lineTotalCents, 0),
    priceOnRequestItems: lines.filter((l) => l.priceOnRequest).length,
    items: lines,
  };
  try {
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO orders (id, idempotency_key, created_at, company_name, contact_email, notes, currency, total_quantity, total_amount_cents, price_on_request_items, ip_country)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(order.id, input.idempotencyKey, order.createdAt, order.companyName, order.contactEmail,
        order.notes, order.currency, order.totalQuantity, order.totalAmountCents, order.priceOnRequestItems, meta.country),
      ...lines.map((l, i) => env.DB.prepare(`INSERT INTO order_items (order_id, line, product_id, brand, tab, set_name, category, language, upc_box, unit_price_cents, quantity, line_total_cents, price_on_request)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(order.id, i + 1, productIds[i]!.id, productIds[i]!.brand, l.tab, l.setName, l.category, l.language,
        l.upcBox, l.unitPriceCents, l.quantity, l.lineTotalCents, l.priceOnRequest ? 1 : 0)),
      env.DB.prepare("INSERT INTO order_events (order_id, type, created_at) VALUES (?, 'order.submitted', ?)").bind(order.id, order.createdAt),
    ]);
  } catch (err) {
    // Two identical submits racing: the second loses on the unique key and returns the first.
    if (/UNIQUE/i.test(String(err))) return createOrder(env, input, meta);
    throw err;
  }
  return { response: { orderId: order.id, totalAmount: order.totalAmountCents / 100, currency: input.currency, priceOnRequestItems: order.priceOnRequestItems }, email: order };
}

/** Sends the order email and records the outcome. Failures are retried by the cron (sendPendingEmails). */
export async function sendOrderEmail(env: Env, order: EmailOrder) {
  try {
    const mail = orderEmail(order);
    await sendMail(env, { to: orderRecipients(env), replyTo: order.contactEmail ?? undefined, ...mail });
    await env.DB.prepare("UPDATE orders SET email_status = 'sent', email_sent_at = ?, email_attempts = email_attempts + 1, email_error = NULL WHERE id = ?")
      .bind(Date.now(), order.id).run();
  } catch (err) {
    console.error('order email failed', order.id, String(err));
    await env.DB.prepare("UPDATE orders SET email_status = 'failed', email_attempts = email_attempts + 1, email_error = ? WHERE id = ?")
      .bind(String(err).slice(0, 500), order.id).run();
  }
}

/** Re-sends emails that failed or never went out (up to 5 attempts each). */
export async function sendPendingEmails(env: Env) {
  const { results } = await env.DB.prepare(
    "SELECT * FROM orders WHERE email_status != 'sent' AND email_attempts < 5 AND created_at < ? ORDER BY created_at LIMIT 5",
  ).bind(Date.now() - 60_000).all<Record<string, unknown>>();
  for (const o of results) await sendOrderEmail(env, await loadOrder(env, String(o.id)));
}

export async function loadOrder(env: Env, id: string): Promise<EmailOrder> {
  const o = await env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(id).first<Record<string, any>>();
  if (!o) throw new HttpError(404, 'Order not found');
  const { results } = await env.DB.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY line').bind(id).all<Record<string, any>>();
  return {
    id: o.id, createdAt: o.created_at, companyName: o.company_name, contactEmail: o.contact_email, notes: o.notes, currency: o.currency,
    totalQuantity: o.total_quantity, totalAmountCents: o.total_amount_cents, priceOnRequestItems: o.price_on_request_items ?? 0,
    items: results.map((i) => ({ setName: i.set_name, category: i.category, language: i.language, tab: i.tab, upcBox: i.upc_box,
      unitPriceCents: i.unit_price_cents, quantity: i.quantity, lineTotalCents: i.line_total_cents, priceOnRequest: !!i.price_on_request })),
  };
}
