import type { Product } from '../../shared/model';

// Turns sheet tabs into Product rows. Pure, so it is tested without Google (test/sheetparse.test.ts).
//
// PROVISIONAL: this is a generic header-based parser written from HANDOFF.md. The Replit app's
// server/google-sheets.ts has brand-specific column fallbacks (e.g. column AA for Chinese
// Collection Box content). Port those rules here when the Replit source is imported, and add a
// test for each brand's tab layout.

/** Tabs that are never catalog tabs. "401 Games" stays excluded until Kollect says it is ready. */
const ADMIN_TABS = ['client info', 'client list', 'fx list', 'source'];
const EXCLUDED_FRAGMENTS = ['japanese special sealed case', '401 games'];

export function isCatalogTab(title: string): boolean {
  const t = title.trim().toLowerCase();
  if (ADMIN_TABS.includes(t)) return false;
  return !EXCLUDED_FRAGMENTS.some((f) => t.includes(f));
}

const BRAND_PATTERNS: [string, RegExp][] = [
  ['Pokemon', /pok[eé]mon/i],
  ['One Piece', /one\s*piece/i],
  ['Pop Mart', /pop\s*mart/i],
  ['Re-Ment', /re-?ment/i],
  ['Riftbound', /riftbound/i],
  ['Yu-Gi-Oh', /yu-?gi-?oh/i],
];
export const brandOfTab = (tab: string) => BRAND_PATTERNS.find(([, re]) => re.test(tab))?.[0] ?? null;

const LANGS = ['Japanese', 'Korean', 'English', 'Chinese'];
export const languageOfTab = (tab: string) => LANGS.find((l) => tab.toLowerCase().includes(l.toLowerCase())) ?? '';

const num = (v: string | undefined): number | null => {
  if (v === undefined) return null;
  const cleaned = v.replace(/[^0-9.\-]/g, '');
  if (!cleaned || cleaned === '-' || cleaned === '.') return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
};
const str = (v: string | undefined) => (v ?? '').trim() || null;

type Field = keyof Product;
/** Header text (lowercase, spaces collapsed) → field. First match wins; order matters (USD before CAD). */
const HEADER_RULES: [Field, RegExp][] = [
  ['setName', /^(set|set name|product|product name|name|item)$/],
  ['category', /^(category|type|product type)$/],
  ['unitPriceUsd', /unit.*(usd|us\$)/], ['unitPrice', /unit.*price|^unit$/],
  ['packPriceUsd', /pack.*(usd|us\$)/], ['packPrice', /pack.*price/],
  ['displayPriceUsd', /display.*(usd|us\$)/], ['displayPrice', /display.*price/],
  ['boxPriceUsd', /box.*(usd|us\$)/], ['boxPrice', /box.*price/],
  ['casePriceUsd', /case.*(usd|us\$)/], ['casePrice', /case.*price/],
  ['unitsPerCase', /units?.*per.*case/], ['unitsPerBox', /units?.*per.*box/],
  ['packsPerBox', /packs?.*per.*box/], ['boxesPerCase', /box(es)?.*per.*case/],
  ['upcBox', /upc.*box|box.*upc/], ['upcPack', /upc.*pack|pack.*upc/],
  ['percentChange', /%|change|trend/],
  ['content', /^content|contents/], ['imgLink', /image|img|photo/], ['link', /^link|url/],
];
const NUMERIC = new Set<Field>(['unitPrice', 'unitPriceUsd', 'packPrice', 'packPriceUsd', 'displayPrice', 'displayPriceUsd', 'boxPrice', 'boxPriceUsd',
  'casePrice', 'casePriceUsd', 'unitsPerCase', 'unitsPerBox', 'packsPerBox', 'boxesPerCase', 'percentChange']);

export function mapHeader(header: string[]): Map<Field, number> {
  const map = new Map<Field, number>();
  header.forEach((h, i) => {
    const t = h.trim().toLowerCase().replace(/\s+/g, ' ');
    if (!t) return;
    const rule = HEADER_RULES.find(([f, re]) => !map.has(f) && re.test(t));
    if (rule) map.set(rule[0], i);
  });
  return map;
}

/** Parses one tab. The first row whose cells map a name column is the header. */
export function parseTab(tab: string, rows: string[][]): Product[] {
  const brand = brandOfTab(tab);
  if (!brand) return [];
  const headerIndex = rows.findIndex((r) => mapHeader(r).has('setName'));
  if (headerIndex < 0) return [];
  const cols = mapHeader(rows[headerIndex]!);
  const language = languageOfTab(tab);
  const out: Product[] = [];
  rows.slice(headerIndex + 1).forEach((row, i) => {
    const setName = str(row[cols.get('setName')!]);
    if (!setName) return;
    const p: Product = { id: `${tab}#${headerIndex + 2 + i}`, setName, category: '', language, brand, tab };
    for (const [field, col] of cols) {
      if (field === 'setName') continue;
      (p as unknown as Record<string, unknown>)[field] = NUMERIC.has(field) ? num(row[col]) : str(row[col]);
    }
    p.category = p.category ?? '';
    out.push(p);
  });
  return out;
}

/** FX List tab: rows of [currency code, CAD→currency multiplier]. CAD is always 1. */
export function parseFx(rows: string[][]): Record<string, number> {
  const fx: Record<string, number> = { CAD: 1 };
  for (const r of rows) {
    const code = (r[0] ?? '').trim().toUpperCase();
    const rate = num(r[1]);
    if (/^[A-Z]{3}$/.test(code) && rate && rate > 0) fx[code] = rate;
  }
  return fx;
}
