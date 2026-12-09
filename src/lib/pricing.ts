import type { Currency, Product } from '../../shared/model';

// The single source of truth for "what one quantity of this product costs". The server uses it to
// price orders; the web app imports the same function so the page and the email always agree.
//
// PROVISIONAL until the Replit frontend is ported: the order page picks the price column per brand
// table. Copy that rule here. One deliberate change from Replit: a USD price with no USD column is
// converted from CAD with the FX rate, instead of showing the CAD number with a $ sign
// (HANDOFF.md, risk 7). Confirm with Kollect before launch.

const ORDER: { label: string; cad: keyof Product; usd: keyof Product }[] = [
  { label: 'case', cad: 'casePrice', usd: 'casePriceUsd' },
  { label: 'box', cad: 'boxPrice', usd: 'boxPriceUsd' },
  { label: 'display', cad: 'displayPrice', usd: 'displayPriceUsd' },
  { label: 'pack', cad: 'packPrice', usd: 'packPriceUsd' },
  { label: 'unit', cad: 'unitPrice', usd: 'unitPriceUsd' },
];

const pos = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);

/** Price of one orderable quantity, or null if the product has no usable price (it cannot be ordered). */
export function priceFor(p: Product, currency: Currency, fx: Record<string, number>): { label: string; amount: number } | null {
  for (const o of ORDER) {
    const cad = pos(p[o.cad]);
    const usd = pos(p[o.usd]);
    if (currency === 'USD' && usd) return { label: o.label, amount: round2(usd) };
    if (!cad) continue;
    if (currency === 'CAD') return { label: o.label, amount: round2(cad) };
    const rate = fx[currency];
    if (!rate) return null;
    return { label: o.label, amount: round2(cad * rate) };
  }
  return null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
