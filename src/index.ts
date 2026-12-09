import { Hono } from 'hono';
import type { AppEnv, Env } from './types';
import { adminGate, customerGate } from './lib/access';
import { refreshCatalog } from './lib/catalog';
import { sendPendingEmails } from './lib/orders';
import { clientIp, PAGE_CSP, rateLimit, securityHeaders } from './lib/security';
import { HttpError } from './lib/util';
import { adminApi } from './routes/admin';
import { publicApi } from './routes/public';
import { deliverOrderEvents } from './hooks';

const app = new Hono<AppEnv>();

app.onError((err, c) => {
  if (err instanceof HttpError) return c.json({ error: err.message }, err.status);
  // Log the error, never the request body (it holds customer and order details).
  console.error(c.req.method, c.req.path, String(err));
  return c.json({ error: 'Something went wrong on our side. Please try again.' }, 500);
});

app.use('*', securityHeaders);

app.get('/robots.txt', (c) => c.text('User-agent: *\nDisallow: /\n'));
app.get('/api/health', (c) => c.json({ ok: true }));

app.use('/api/*', async (c, next) => {
  await rateLimit(c.env.API_LIMITER, `api:${clientIp(c.req.raw)}`);
  return next();
});
app.use('/api/admin/*', adminGate);
app.route('/api/admin', adminApi);

app.use('/api/*', customerGate);
app.route('/api', publicApi);
app.all('/api/*', (c) => c.json({ error: 'Not found' }, 404));

// Everything else is the single-page app (static assets), with a strict CSP.
app.all('*', async (c) => {
  const res = await c.env.ASSETS.fetch(c.req.raw);
  const out = new Response(res.body, res);
  if ((out.headers.get('content-type') ?? '').includes('text/html')) out.headers.set('Content-Security-Policy', PAGE_CSP);
  return out;
});

export default {
  fetch: app.fetch,
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(Promise.allSettled([
      refreshCatalog(env).catch((e) => console.error('catalog refresh', String(e))),
      sendPendingEmails(env).catch((e) => console.error('email retry', String(e))),
      deliverOrderEvents(env).catch((e) => console.error('order events', String(e))),
    ]));
  },
} satisfies ExportedHandler<Env>;
export { app };
