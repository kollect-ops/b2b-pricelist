import { z } from 'zod';
import { BRANDS } from '../../shared/model';
import type { Env } from '../types';
import { getCachedCatalog, getFx } from './catalog';
import { sendMail } from './gmail';
import { priceListPdf } from './pricelist-pdf';
import { escapeHtml as e, list } from './util';

// Full price list PDF for Kollect sales staff, from the hidden "link" next to the logo.
// The visitor types an email; only addresses allowed by PRICELIST_EMAILS (staff) get a mail with a
// download link, so the portal never mails a stranger and the PDF only reaches staff mailboxes.
// The link holds a random token (only its SHA-256 is stored), works for LINK_TTL_MS and MAX_DOWNLOADS.

export const LINK_TTL_MS = 24 * 60 * 60_000;
export const MAX_DOWNLOADS = 10;
/** Links one address can be sent per hour, so nobody can flood a staff mailbox. */
const MAX_LINKS_PER_HOUR = 5;

export const linkRequestSchema = z.object({
  email: z.string().trim().toLowerCase().max(254).email('Please enter a valid email address'),
  turnstileToken: z.string().max(4096).optional(),
});

/** PRICELIST_EMAILS: comma-separated addresses and/or "@domain" entries. Empty = nobody. */
export function isAllowedEmail(env: Pick<Env, 'PRICELIST_EMAILS'>, email: string): boolean {
  const addr = email.trim().toLowerCase();
  if (!/^[^\s@,;<>"]+@[^\s@,;<>"]+$/.test(addr)) return false;
  return list(env.PRICELIST_EMAILS).map((s) => s.toLowerCase()).some((entry) => (entry.startsWith('@') ? addr.endsWith(entry) : addr === entry));
}

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function sha256(token: string) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)));
  return Array.from(d, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Saves a new link for an allowed address and returns the mail to send, or null when the address is
 * not allowed or has had too many links this hour. The caller answers the same either way.
 */
export async function createLink(env: Env, email: string, origin: string, now = Date.now()): Promise<{ to: string; url: string } | null> {
  if (!isAllowedEmail(env, email)) return null;
  const recent = await env.DB.prepare('SELECT COUNT(*) AS n FROM pricelist_links WHERE email = ? AND created_at > ?').bind(email, now - 60 * 60_000).first<{ n: number }>();
  if ((recent?.n ?? 0) >= MAX_LINKS_PER_HOUR) return null;
  const token = b64url(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.prepare('INSERT INTO pricelist_links (token_hash, email, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .bind(await sha256(token), email, now, now + LINK_TTL_MS).run();
  return { to: email, url: `${origin}/api/pricelist.pdf?t=${encodeURIComponent(token)}` };
}

export async function sendLinkEmail(env: Env, link: { to: string; url: string }) {
  const hours = LINK_TTL_MS / 3_600_000;
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"></head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 20px; color: #0f172a;">
  <h2 style="color: #1e40af;">KOLLECT price list</h2>
  <p>Here is your link to download the full wholesale price list (PDF, CAD and USD prices as of the moment you open it).</p>
  <p style="margin: 28px 0;"><a href="${e(link.url)}" style="background: #1e40af; color: #fff; padding: 12px 20px; border-radius: 8px; text-decoration: none; font-weight: bold;">Download the price list</a></p>
  <p style="color: #64748b; font-size: 13px;">The link works for ${hours} hours and up to ${MAX_DOWNLOADS} downloads. The price list is confidential: please do not forward this email or the PDF to customers.</p>
  <p style="color: #94a3b8; font-size: 12px;">You get this because someone asked for the price list with ${e(link.to)} on pricelist.kollectinc.com. If it was not you, you can ignore it.</p>
</body></html>`;
  const text = [
    'KOLLECT price list', '', 'Download the full wholesale price list (PDF):', link.url, '',
    `The link works for ${hours} hours and up to ${MAX_DOWNLOADS} downloads. Please do not forward it.`,
    `You get this because someone asked for the price list with ${link.to} on pricelist.kollectinc.com.`,
  ].join('\n');
  await sendMail(env, { to: [link.to], subject: 'Your KOLLECT price list download link', html, text });
}

/** Counts a download and returns the address the link was sent to, or null if the link is unknown, expired or used up. */
export async function redeemLink(env: Env, token: string, now = Date.now()): Promise<string | null> {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return null;
  const row = await env.DB.prepare(
    'UPDATE pricelist_links SET downloads = downloads + 1, last_download_at = ?1 WHERE token_hash = ?2 AND expires_at > ?1 AND downloads < ?3 RETURNING email',
  ).bind(now, await sha256(token), MAX_DOWNLOADS).first<{ email: string }>();
  return row?.email ?? null;
}

export async function buildPriceListPdf(env: Env, recipient: string, now = new Date()): Promise<Uint8Array> {
  const [catalogs, fx] = await Promise.all([
    Promise.all(BRANDS.map(async (brand) => ({ brand, catalog: await getCachedCatalog(env, brand) }))),
    getFx(env),
  ]);
  return priceListPdf({ catalogs, fx, generatedAt: now, recipient });
}
