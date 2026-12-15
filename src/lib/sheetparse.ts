import type { Product } from '../../shared/model';

// Turns catalog tabs into products. Pure (no Google calls), so it is tested in test/sheetparse.test.ts.
// Ported from the Replit app's server/google-sheets.ts with the same rules, tab by tab. When a tab's
// layout changes in the sheet, change the matching branch here and add a test with a sample row.

/** Tabs that are never catalog tabs. "401 Games" stays excluded until Kollect says it is ready. */
export function isCatalogTab(title: string): boolean {
  const t = title.toLowerCase();
  if (['client info', 'client list', 'fx list', 'source'].includes(t)) return false;
  if (t.includes('japanese special sealed case')) return false;
  if (t.includes('401 games')) return false;
  return true;
}

export function determineBrand(sheetName: string): string {
  const name = sheetName.toLowerCase();
  if (name.includes('pokemon') || name.includes('pok')) return 'Pokemon';
  if (name.includes('one piece') || name.includes('onepiece')) return 'One Piece';
  if (name.includes('pop mart') || name.includes('popmart')) return 'Pop Mart';
  if (name.includes('re-ment') || name.includes('rement')) return 'Re-Ment';
  if (name.includes('riftbound') || name.includes('rift bound')) return 'Riftbound';
  if (name.includes('yu-gi-oh') || name.includes('yu-gi-ho') || name.includes('yugiho') || name.includes('yu gi ho')) return 'Yu-Gi-Oh';
  return sheetName;
}

export function extractLanguageFromSheet(sheetName: string): string {
  const name = sheetName.toLowerCase();
  if (name.includes('japanese') || name.includes('jp')) return 'Japanese';
  if (name.includes('korean') || name.includes('kr') || name.includes('ko')) return 'Korean';
  if (name.includes('english') || name.includes('en')) return 'English';
  if (name.includes('chinese') || name.includes('cn') || name.includes('ch')) return 'Chinese';
  return 'N/A';
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTHS_SHORT = MONTHS.map((m) => m.slice(0, 3));

/** The "Updated" cell of a tab, shown above its table ("March 30" or "March 30, 2:05 PM"). */
export function normalizeTimestamp(raw: string): string {
  const d = new Date(raw);
  if (!isNaN(d.getTime())) {
    const date = `${MONTHS[d.getMonth()]} ${d.getDate()}`;
    if (d.getHours() === 0 && d.getMinutes() === 0) return date;
    const h = d.getHours() % 12 || 12;
    return `${date}, ${h}:${d.getMinutes().toString().padStart(2, '0')} ${d.getHours() >= 12 ? 'PM' : 'AM'}`;
  }
  const sm = raw.match(/^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{1,2})$/i);
  if (sm) {
    const idx = MONTHS_SHORT.findIndex((m) => m.toLowerCase() === sm[1]!.toLowerCase());
    return idx >= 0 ? `${MONTHS[idx]} ${sm[2]}` : raw;
  }
  return raw;
}

const cell = (row: string[], i: number) => (i >= 0 ? row[i]?.toString().trim() : undefined);
/** A positive decimal from a cell like "$1,234.50", else undefined. */
const posFloat = (v: string | undefined) => {
  if (!v) return undefined;
  const n = parseFloat(v.replace(/[^0-9.]/g, ''));
  return !isNaN(n) && n > 0 ? n : undefined;
};
const posInt = (v: string | undefined) => {
  if (!v) return undefined;
  const n = parseInt(v.replace(/[^0-9]/g, ''), 10);
  return !isNaN(n) && n > 0 ? n : undefined;
};
/** Like parseFloat(v || '0') in the Replit code, but never NaN. */
const floatOr0 = (v: string | undefined) => parseFloat((v ?? '').replace(/[^0-9.]/g, '') || '0') || 0;
const PRICE_FIELDS = ['unitPrice', 'unitPriceUsd', 'packPrice', 'packPriceUsd', 'displayPrice', 'displayPriceUsd', 'boxPrice', 'boxPriceUsd', 'casePrice', 'casePriceUsd'] as const;
/** A price cell that asks the customer to enquire ("Ask", "TBD", "Price on request"). */
export const isAskText = (v: string | undefined) => !!v && /\bask\b|\btb[ad]\b|on request|inquire|enquire/i.test(v);
/** Empty, or a zero amount like "$0.00". */
const isBlankPrice = (v: string | undefined) => !v || /^[\s$€£,]*0*(\.0*)?\s*$/.test(v);
const isAmount = (v: string | undefined) => !!v && /^[\s$€£,.\d]+$/.test(v) && posFloat(v) !== undefined;
const httpLink = (v: string | undefined) =>
  v && (v.startsWith('http://') || v.startsWith('https://')) ? v.replace(/(drive\.google\.com\/open\?id=[^&/\s]+)\/view/i, '$1') : undefined;

/**
 * Parses one tab (rows as displayed, from column A). `links` are the hyperlinks behind column A by
 * 0-based row (read for Pop Mart tabs only). Rows without a name are skipped.
 *
 * A named row with no price is kept as "price on request" (the page shows "Ask", effectivePrice is 0)
 * when its price cell is empty, zero or says ask/TBD and either the cell says ask or the row has other
 * data (so stray titles and notes in the name column stay out). Any other text in the price cell,
 * like "N/A" or "Sold out", still skips the row.
 */
export function parseTab(sheetName: string, rows: string[][], links: Record<number, string> = {}): { products: Product[]; timestamp?: string } {
  if (rows.length < 2) return { products: [] };
  const headers = (rows[0] ?? []).map((h) => h?.toString().toLowerCase().trim());
  const brand = determineBrand(sheetName);
  const tabLower = sheetName.toLowerCase();
  const find = (test: (h: string) => boolean) => headers.findIndex((h) => !!h && test(h));

  const updatedIdx = find((h) => /^updated$/i.test(h));
  const updated = cell(rows[1] ?? [], updatedIdx);
  const timestamp = updated ? normalizeTimestamp(updated) : undefined;

  let productIdx = find((h) => h.includes('product') || h.includes('set') || h.includes('name'));
  if (productIdx < 0 && (brand === 'One Piece' || brand === 'Pokemon')) productIdx = 0;
  const priceIdx = find((h) => h.includes('price') || h.includes('$/unit') || h.includes('cost'));
  const categoryIdx = find((h) => h.includes('category') || h.includes('type'));
  const langIdx = find((h) => h.includes('lang'));
  const linkIdx = find((h) => h.includes('link') || h.includes('url'));

  const p1CadBoxIdx = find((h) => /p1\s*\(cad\)\s*\/\s*box/i.test(h));
  const p1CadIdx = find((h) => /p1\s*\(cad\)/i.test(h) && !/pack/i.test(h) && !/\/\s*unit/i.test(h) && !/\/\s*case/i.test(h) && !/\/\s*box/i.test(h));
  const effectiveP1Idx = p1CadIdx >= 0 ? p1CadIdx : find((h) => /^p1$/i.test(h));
  const packPriceIdx = find((h) => /p1.*cad.*pack|p1.*pack.*cad|p1.*\/\s*pack/i.test(h));
  const p1UsdIdx = find((h) => /p1\s*\(usd\)/i.test(h) && !/pack/i.test(h));
  const p1UsdPackIdx = find((h) => /p1\s*\(usd\).*pack|p1.*usd.*\/\s*pack/i.test(h));
  const upcBoxIdx = find((h) => /upc.*booster\s*box/i.test(h));
  const upcPackIdx = find((h) => /upc.*booster\s*pack/i.test(h));
  const packsPerBoxIdx = find((h) => /packs\s*\/?\s*box/i.test(h));
  const boxesPerCaseIdx = find((h) => /box(?:es)?\s*\/?\s*(?:sealed\s*)?case/i.test(h));
  const casePriceIdx = find((h) => /p1\s*\(cad\)\s*\/\s*case/i.test(h));
  const casePriceUsdIdx = find((h) => /p1\s*\(usd\)\s*\/\s*case/i.test(h));
  const contentIdx = find((h) => /^(contents?|notes?)$/i.test(h));
  const unitsPerCaseIdx = find((h) => /units?\s*\/?\s*case|qty\s*\/?\s*case/i.test(h));
  const imgLinkColIdx = find((h) => /img\s*link/i.test(h));
  const priceChangeIdx = find((h) => /price\s*change/i.test(h));

  const langFromSheet = extractLanguageFromSheet(sheetName);
  const startRow = brand === 'Pokemon' && tabLower.includes('korean') ? 2 : 1;
  const products: Product[] = [];

  /** Columns found by header that most tabs share. */
  const commonColumns = (row: string[], p: Partial<Product>) => {
    p.packPrice = posFloat(cell(row, packPriceIdx));
    p.unitPriceUsd = posFloat(cell(row, p1UsdIdx));
    p.packPriceUsd = posFloat(cell(row, p1UsdPackIdx));
    p.upcBox = cell(row, upcBoxIdx) || undefined;
    p.upcPack = cell(row, upcPackIdx) || undefined;
    if (brand === 'One Piece' && tabLower.includes('japanese')) {
      p.upcBox ??= cell(row, 17) || undefined; // column R
      p.upcPack ??= cell(row, 18) || undefined; // column S
    }
    p.packsPerBox = posInt(cell(row, packsPerBoxIdx));
    p.boxesPerCase = posInt(cell(row, boxesPerCaseIdx));
    p.casePrice = posFloat(cell(row, casePriceIdx));
    p.casePriceUsd = posFloat(cell(row, casePriceUsdIdx));
  };

  for (let i = startRow; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.length === 0) continue;
    const [colA, colB, colC, colD] = [0, 1, 2, 3].map((c) => cell(row, c));
    const p: Partial<Product> = { category: sheetName, language: langFromSheet, unitPrice: 0 };
    let setName = '';
    let productLink: string | undefined;
    let nameCol = productIdx;
    let priceCols: number[] = [];

    if (brand === 'Pop Mart') {
      setName = cell(row, productIdx) || colB || '';
      nameCol = cell(row, productIdx) ? productIdx : 1;
      priceCols = [9, 8]; // J unit, I display
      productLink = cell(row, linkIdx) || links[i] || undefined;
      p.unitsPerCase = (unitsPerCaseIdx >= 0 ? posInt(cell(row, unitsPerCaseIdx)) : posInt(colC));
      p.displayPrice = posFloat(cell(row, 8)); // I
      p.displayPriceUsd = posFloat(cell(row, 11)); // L
      p.unitPrice = posFloat(cell(row, 9)) ?? 0; // J
      p.unitPriceUsd = posFloat(cell(row, 12)); // M
      p.imgLink = httpLink(cell(row, 10)); // K
    } else if (brand === 'Re-Ment') {
      setName = colC || '';
      nameCol = 2;
      priceCols = [10, 9]; // K unit, J case (CAD); L case and M unit are the USD prices
      p.unitPrice = floatOr0(cell(row, 10)); // K
      p.unitsPerBox = posInt(colD);
      p.boxPrice = posFloat(cell(row, 9)); // J
      p.boxPriceUsd = posFloat(cell(row, 11)); // L, P1 (USD) per case
      p.unitPriceUsd = posFloat(cell(row, 12)); // M, P1 Price/Unit (USD)
      if (colA) p.upcBox = colA;
      p.imgLink = httpLink(cell(row, 13)); // N
    } else if (brand === 'Pokemon' && tabLower.includes('english packs')) {
      setName = cell(row, productIdx >= 0 ? productIdx : 0) || '';
      nameCol = productIdx >= 0 ? productIdx : 0;
      priceCols = [effectiveP1Idx >= 0 ? effectiveP1Idx : priceIdx];
      p.category = 'Booster Pack';
      if (langIdx >= 0) p.language = cell(row, langIdx) || langFromSheet;
      if (effectiveP1Idx >= 0) p.unitPrice = posFloat(cell(row, effectiveP1Idx)) ?? 0;
      else if (priceIdx >= 0) p.unitPrice = floatOr0(cell(row, priceIdx));
      commonColumns(row, p);
    } else if (productIdx >= 0 && priceIdx >= 0) {
      setName = cell(row, productIdx) || '';
      priceCols = [effectiveP1Idx >= 0 ? effectiveP1Idx : priceIdx];
      p.unitPrice = floatOr0(cell(row, priceIdx));
      if (categoryIdx >= 0) p.category = cell(row, categoryIdx) || sheetName;
      if (langIdx >= 0) p.language = cell(row, langIdx) || langFromSheet;
      if ((brand === 'Pokemon' || brand === 'One Piece') && (tabLower.includes('japanese') || tabLower.includes('korean'))) {
        const change = cell(row, priceChangeIdx);
        if (change && change.toUpperCase() !== 'NA' && change !== '-') {
          const n = parseFloat(change.replace(/[^0-9.-]/g, ''));
          if (!isNaN(n)) p.percentChange = n;
        }
        if (brand === 'One Piece') p.displayPrice = posFloat(cell(row, 8)); // I
      }
      if (brand === 'Riftbound') {
        p.boxPrice = posFloat(cell(row, p1CadBoxIdx));
        p.boxPriceUsd = posFloat(cell(row, 15)); // P
      }
      if (effectiveP1Idx >= 0) p.unitPrice = posFloat(cell(row, effectiveP1Idx)) ?? 0;
      commonColumns(row, p);
      p.content = cell(row, contentIdx) || undefined;
      if (!p.content && tabLower.includes('chinese collection')) {
        const aa = cell(row, 26); // AA
        if (aa && aa !== '-') p.content = aa;
      }
      p.imgLink = httpLink(cell(row, imgLinkColIdx));
    } else {
      setName = colA || '';
      nameCol = 0;
      priceCols = [1];
      p.unitPrice = floatOr0(colB);
      p.category = colC || sheetName;
      if (colD) p.language = colD;
    }

    if (!setName) continue;
    // "Ask" in the main price cell wins over any number in it or in the other price columns.
    if (priceCols[0]! >= 0 && isAskText(cell(row, priceCols[0]!))) for (const k of PRICE_FIELDS) p[k] = k === 'unitPrice' ? 0 : undefined;
    if (!(p.unitPrice! > 0)) {
      p.unitPrice = 0;
      const prices = priceCols.filter((c) => c >= 0).map((c) => cell(row, c));
      if (prices.some((v) => !isBlankPrice(v) && !isAskText(v) && !isAmount(v))) continue; // "N/A", "Sold out", ...
      const otherData = row.some((v, c) => c !== nameCol && c !== updatedIdx && !priceCols.includes(c) && !!v?.toString().trim());
      if (!prices.some(isAskText) && !otherData) continue;
    }
    if (brand === 'Pop Mart') p.category = 'PopMart Item';
    if (brand === 'Re-Ment') p.category = 'Re-Ment Item';

    const product: Product = {
      ...p,
      id: `${brand.toLowerCase().replace(/\s/g, '-')}-${i}-${sheetName.replace(/\s/g, '-')}`,
      setName,
      category: p.category!,
      language: p.language!,
      unitPrice: p.unitPrice!,
      brand,
      link: productLink || cell(row, linkIdx),
      tab: sheetName,
    };
    // Drop empty fields so the JSON stays small.
    for (const k of Object.keys(product) as (keyof Product)[]) if (product[k] === undefined) delete product[k];
    products.push(product);
  }
  return { products, timestamp };
}

/**
 * FX List tab: FROM | TO | FX. Returns CAD→currency multipliers.
 * "CAD, USD, 0.7335" → USD: 0.7335; "GBP, CAD, 1.73" → GBP: 1/1.73.
 */
export function parseFx(rows: string[][]): Record<string, number> {
  const rates: Record<string, number> = {};
  for (const row of rows) {
    const from = row[0]?.toString().trim().toUpperCase();
    const to = row[1]?.toString().trim().toUpperCase();
    const fx = parseFloat(row[2]?.toString().replace(/[^0-9.]/g, '') || '0');
    if (!from || !to || !fx || fx <= 0 || !/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to)) continue;
    if (from === 'CAD') rates[to] = fx;
    else if (to === 'CAD') rates[from] = 1 / fx;
  }
  return rates;
}
