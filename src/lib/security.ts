import type { MiddlewareHandler } from 'hono';
import type { AppEnv, Env } from '../types';
import { HttpError, isProduction } from './util';

/** Security headers on every response, pages and API alike. */
export const securityHeaders: MiddlewareHandler<AppEnv> = async (c, next) => {
  await next();
  const h = c.res.headers;
  h.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  h.set('X-Content-Type-Options', 'nosniff');
  h.set('X-Frame-Options', 'DENY');
  h.set('Referrer-Policy', 'same-origin');
  h.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  h.set('X-Robots-Tag', 'noindex, nofollow');
  if (c.req.path.startsWith('/api/')) h.set('Cache-Control', 'no-store');
};

/** Content-Security-Policy for the single-page app (set in src/index.ts on asset responses). */
export const PAGE_CSP = [
  "default-src 'self'",
  "script-src 'self' https://challenges.cloudflare.com",
  "frame-src https://challenges.cloudflare.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: https:",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join('; ');

export const clientIp = (req: Request) => req.headers.get('cf-connecting-ip') ?? 'unknown';

export async function rateLimit(limiter: RateLimit | undefined, key: string) {
  if (!limiter) return; // binding absent in some local runs
  const { success } = await limiter.limit({ key });
  if (!success) throw new HttpError(429, 'Too many requests. Please wait a minute and try again.');
}

/** Only same-origin browsers may POST (blocks cross-site form posts). */
export function assertSameOrigin(req: Request, env: Env) {
  if (!isProduction(env)) return;
  const origin = req.headers.get('origin');
  if (!origin || new URL(origin).host !== new URL(req.url).host) throw new HttpError(403, 'Cross-site request refused');
}

/** Cloudflare Turnstile (bot check). Skipped when no secret is set. */
export async function verifyTurnstile(env: Env, token: string | undefined, ip: string) {
  if (!env.TURNSTILE_SECRET) return;
  if (!token) throw new HttpError(400, 'Please complete the bot check and try again.');
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token, remoteip: ip }),
  });
  const data = (await res.json()) as { success: boolean };
  if (!data.success) throw new HttpError(400, 'The bot check failed. Please reload the page and try again.');
}
