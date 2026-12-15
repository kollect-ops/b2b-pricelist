import { Hono } from 'hono';
import { BRANDS, type ConfigResponse, type Currency } from '../../shared/model';
import type { AppEnv } from '../types';
import { getCatalog, getFx } from '../lib/catalog';
import { createOrder, orderSchema, sendOrderEmail } from '../lib/orders';
import { assertSameOrigin, clientIp, rateLimit, verifyTurnstile } from '../lib/security';
import { HttpError, list } from '../lib/util';
import { buildPriceListPdf, handleLinkRequest, linkRequestSchema, redeemLink, sendLinkEmail, sendOutsideAlert } from '../lib/pricelist-link';

// Customer API. Behind customerGate (src/index.ts): open, or approved emails only.
export const publicApi = new Hono<AppEnv>();

publicApi.get('/config', (c) => {
  const host = new URL(c.req.url).hostname;
  // Country comes from Cloudflare's own lookup: no visitor IP is sent to a third party.
  const country = (c.req.raw as { cf?: { country?: string } }).cf?.country ?? null;
  const defaultCurrency: Currency = list(c.env.USD_HOSTS).includes(host) || (country && country !== 'CA') ? 'USD' : 'CAD';
  const body: ConfigResponse = { defaultCurrency, turnstileSiteKey: c.env.TURNSTILE_SITE_KEY || null, signedInEmail: c.get('customerEmail') };
  return c.json(body);
});

publicApi.get('/products', async (c) => {
  const brand = c.req.query('brand') ?? '';
  if (!(BRANDS as readonly string[]).includes(brand)) throw new HttpError(400, 'Unknown brand');
  return c.json(await getCatalog(c.env, brand, c.executionCtx));
});

publicApi.get('/fx-rates', async (c) => c.json(await getFx(c.env)));

publicApi.post('/orders', async (c) => {
  assertSameOrigin(c.req.raw, c.env);
  const ip = clientIp(c.req.raw);
  await rateLimit(c.env.ORDER_LIMITER, `order:${ip}`);
  const parsed = orderSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? 'Invalid order');
  await verifyTurnstile(c.env, parsed.data.turnstileToken, ip);
  const country = (c.req.raw as { cf?: { country?: string } }).cf?.country ?? null;
  const { response, email } = await createOrder(c.env, parsed.data, { contactEmail: c.get('customerEmail'), country });
  if (email) c.executionCtx.waitUntil(sendOrderEmail(c.env, email));
  return c.json(response, response.duplicate ? 200 : 201);
});

/**
 * Full price list PDF for staff: emails a download link to an allowed address. Any other address gets
 * nothing (Kollect is alerted instead). The answer is the same either way, so the form reveals nothing.
 */
publicApi.post('/pricelist-link', async (c) => {
  assertSameOrigin(c.req.raw, c.env);
  const ip = clientIp(c.req.raw);
  await rateLimit(c.env.LINK_LIMITER, `link:${ip}`);
  const parsed = linkRequestSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? 'Invalid request');
  await verifyTurnstile(c.env, parsed.data.turnstileToken, ip);
  const country = (c.req.raw as { cf?: { country?: string } }).cf?.country ?? null;
  const { link, alert } = await handleLinkRequest(c.env, parsed.data.email, new URL(c.req.url).origin, country);
  if (link) c.executionCtx.waitUntil(sendLinkEmail(c.env, link).catch((e) => console.error('price list link email', String(e))));
  if (alert) c.executionCtx.waitUntil(sendOutsideAlert(c.env, alert).catch((e) => console.error('price list alert email', String(e))));
  return c.json({ ok: true }, 202);
});

/** The emailed link. Builds the PDF from the current catalog. */
publicApi.get('/pricelist.pdf', async (c) => {
  const email = await redeemLink(c.env, c.req.query('t') ?? '');
  if (!email) return c.text('This download link has expired or has been used too many times. Ask for a new one on the price list page.', 410);
  const now = new Date();
  const pdf = await buildPriceListPdf(c.env, email, now);
  const date = now.toLocaleDateString('en-CA', { timeZone: 'America/Toronto' });
  return new Response(pdf, { headers: {
    'Content-Type': 'application/pdf',
    'Content-Disposition': `attachment; filename="Kollect-Price-List-${date}.pdf"`,
  } });
});
