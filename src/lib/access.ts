import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { MiddlewareHandler } from 'hono';
import type { AppEnv, Env } from '../types';
import { devAuthOn, HttpError } from './util';

// Cloudflare Access checks. Access blocks unauthenticated visitors at the edge; the Worker checks
// the signed token again so a misconfigured Access policy or route can never expose data.

const jwks = new Map<string, ReturnType<typeof createRemoteJWKSet>>();
function jwksFor(team: string) {
  const base = team.replace(/\/$/, '');
  let set = jwks.get(base);
  if (!set) jwks.set(base, (set = createRemoteJWKSet(new URL(`${base}/cdn-cgi/access/certs`))));
  return set;
}

async function accessEmail(req: Request, env: Env, aud: string): Promise<string> {
  if (devAuthOn(env)) {
    if (!env.DEV_USER_EMAIL) throw new HttpError(401, 'DEV_AUTH is on but DEV_USER_EMAIL is not set');
    return env.DEV_USER_EMAIL.toLowerCase();
  }
  if (!env.ACCESS_TEAM_DOMAIN || !aud) throw new HttpError(503, 'Cloudflare Access is not configured for this route');
  const token = req.headers.get('cf-access-jwt-assertion')
    ?? req.headers.get('cookie')?.split(';').map((c) => c.trim()).find((c) => c.startsWith('CF_Authorization='))?.slice(17);
  if (!token) throw new HttpError(401, 'Not signed in');
  try {
    const { payload } = await jwtVerify(token, jwksFor(env.ACCESS_TEAM_DOMAIN), {
      issuer: env.ACCESS_TEAM_DOMAIN.replace(/\/$/, ''),
      audience: aud,
    });
    if (typeof payload.email !== 'string') throw new Error('no email');
    return payload.email.toLowerCase();
  } catch {
    throw new HttpError(401, 'Invalid Cloudflare Access token');
  }
}

export const customerAccessOn = (env: Env) => env.CUSTOMER_ACCESS === 'on';

/** Customer routes: open when CUSTOMER_ACCESS is off; approved emails only when it is on. */
export const customerGate: MiddlewareHandler<AppEnv> = async (c, next) => {
  c.set('customerEmail', customerAccessOn(c.env) ? await accessEmail(c.req.raw, c.env, c.env.CUSTOMER_ACCESS_AUD) : null);
  await next();
};

/** Staff routes under /api/admin: always behind their own Access application. */
export const adminGate: MiddlewareHandler<AppEnv> = async (c, next) => {
  c.set('adminEmail', await accessEmail(c.req.raw, c.env, c.env.ADMIN_ACCESS_AUD));
  await next();
};
