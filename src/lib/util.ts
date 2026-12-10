import type { Env } from '../types';

export class HttpError extends Error {
  constructor(public status: 400 | 401 | 403 | 404 | 409 | 422 | 429 | 500 | 502 | 503, message: string) {
    super(message);
  }
}

export const isProduction = (env: Env) => env.ENVIRONMENT === 'production';
export const devAuthOn = (env: Env) => env.DEV_AUTH === 'true' && !isProduction(env);

/** Escapes text for HTML. Every customer- or sheet-supplied value in an email goes through this. */
export const escapeHtml = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

export const list = (v: string | undefined) => (v ?? '').split(',').map((s) => s.trim()).filter(Boolean);

export async function getSetting<T>(env: Env, key: string): Promise<{ value: T; updatedAt: number } | null> {
  const row = await env.DB.prepare('SELECT value, updated_at FROM settings WHERE key = ?').bind(key).first<{ value: string; updated_at: number }>();
  return row ? { value: JSON.parse(row.value) as T, updatedAt: row.updated_at } : null;
}

export async function putSetting(env: Env, key: string, value: unknown) {
  await env.DB.prepare(
    'INSERT INTO settings (key, value, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(key) DO UPDATE SET value = ?2, updated_at = ?3',
  ).bind(key, JSON.stringify(value), Date.now()).run();
}

/** Short, readable, unguessable order number: KO-YYYYMMDD-XXXXXX. */
export function newOrderId(now = new Date()): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  const suffix = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
  return `KO-${now.toISOString().slice(0, 10).replace(/-/g, '')}-${suffix}`;
}

export const toCents = (n: number) => Math.round(n * 100);
