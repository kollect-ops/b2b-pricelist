import type { Env } from '../types';
import { getSetting, putSetting } from './util';

// Live exchange rates, used only for a currency the sheet's FX List has no rate for (Mert, 2026-12-16).
// Source: the Bank of Canada's daily rates (Valet API, free, no key). It publishes CAD per one unit
// of the foreign currency; the app keeps rates the other way round (foreign per one CAD), like the FX List.

export const LIVE_CURRENCIES = ['USD', 'GBP', 'EUR'] as const;
const URL = `https://www.bankofcanada.ca/valet/observations/${LIVE_CURRENCIES.map((c) => `FX${c}CAD`).join(',')}/json?recent=1`;
const KEEP_MS = 6 * 60 * 60_000; // the bank publishes once a business day

/** Reads the bank's answer. Pure, tested. Anything that is not a sane rate is left out. */
export function parseBankOfCanada(body: unknown): Record<string, number> {
  const rows = (body as { observations?: Record<string, { v?: string } | string>[] } | null)?.observations;
  const latest = Array.isArray(rows) ? rows[rows.length - 1] : undefined;
  const rates: Record<string, number> = {};
  if (!latest) return rates;
  for (const c of LIVE_CURRENCIES) {
    const cell = latest[`FX${c}CAD`];
    const cadPerUnit = parseFloat(typeof cell === 'object' && cell ? String(cell.v ?? '') : '');
    if (cadPerUnit > 0.2 && cadPerUnit < 10) rates[c] = Math.round((1 / cadPerUnit) * 1e6) / 1e6;
  }
  return rates;
}

/** Sheet rate first, then the live rate, then the last rate the app had. Pure, tested. */
export function resolveRates(sheet: Record<string, number>, live: Record<string, number>, last: Record<string, number>): Record<string, number> {
  return { ...last, ...live, ...sheet };
}

/** Live rates, fetched at most every 6 hours. Never throws: no answer means no live rates. */
export async function liveRates(env: Env): Promise<Record<string, number>> {
  const kept = await getSetting<Record<string, number>>(env, 'fx_live');
  if (kept && Date.now() - kept.updatedAt < KEEP_MS) return kept.value;
  try {
    const res = await fetch(URL, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`Bank of Canada answered ${res.status}`);
    const rates = parseBankOfCanada(await res.json());
    if (!Object.keys(rates).length) throw new Error('no rates in the answer');
    await putSetting(env, 'fx_live', rates);
    return rates;
  } catch (e) {
    console.error('live fx', String(e));
    return kept?.value ?? {};
  }
}
