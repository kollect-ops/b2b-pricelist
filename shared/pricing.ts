import type { Currency, Product } from './model';

// The one price rule: what one ordered quantity of a product costs. The order page shows it and
// the server charges it (src/lib/orders.ts), so the page, the email and the saved order agree.
// Ported unchanged from the Replit order page (getEffectivePrice in client/src/pages/order-form.tsx).
//
// USD uses the sheet's USD column when the row has one. Otherwise (no USD column, or an empty USD
// cell) it is the CAD price converted with the FX List rate, like GBP and EUR (Mert, 2026-12-15).
// A rate missing from the FX List is the live Bank of Canada rate, else the last rate the app had
// (src/lib/liverates.ts; Mert, 2026-12-16). Rate 1 only applies when none of those exists.

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * 0 means "price on request": the sheet has no price (or says Ask) for this currency. The page shows
 * "Ask", customers can still order it, and the server saves the line with no price and leaves it out
 * of the total (src/lib/orders.ts).
 */
export function effectivePrice(item: Product, currency: Currency | string, fx: Record<string, number>): number {
  const applyFx = (cad: number) => (currency === 'USD' || currency === 'GBP' || currency === 'EUR' ? cad * (fx[currency] || 1) : cad);
  const isUsd = currency === 'USD';
  const tab = (item.tab || '').toLowerCase();
  const price = (() => {
    const hasBoosterData = item.upcBox || item.upcPack;
    const isNotSpecialBrand = item.brand !== 'Pop Mart' && item.brand !== 'Re-Ment';
    if (tab.includes('pack') && hasBoosterData && isNotSpecialBrand) {
      if (isUsd && item.packPriceUsd) return item.packPriceUsd;
      if (item.packPrice) return applyFx(item.packPrice);
    }
    if (item.brand === 'Pop Mart' && item.displayPrice) {
      if (isUsd && item.displayPriceUsd) return item.displayPriceUsd;
      return applyFx(item.displayPrice);
    }
    if (item.brand === 'Re-Ment' && item.boxPrice) {
      if (isUsd && item.boxPriceUsd) return item.boxPriceUsd;
      return applyFx(item.boxPrice);
    }
    if (tab.includes('chinese') && item.casePrice) {
      if (isUsd && item.casePriceUsd) return item.casePriceUsd;
      return applyFx(item.casePrice);
    }
    if (isUsd && item.unitPriceUsd) return item.unitPriceUsd;
    return applyFx(item.unitPrice);
  })();
  return round2(price || 0);
}

/** Category as shown in the review table and the email. */
export function displayCategory(item: { category: string; tab?: string; casePrice?: number | null }): string {
  let cat = item.category === 'Booster Pack' ? 'Booster Packs' : item.category;
  const isCasePriced = (item.tab || '').toLowerCase().includes('chinese') && !!item.casePrice;
  if (isCasePriced && !cat.toLowerCase().includes('case')) cat += ' (Case)';
  return cat;
}

export const isPriceOnRequest = (item: Product, currency: Currency | string, fx: Record<string, number>) => !(effectivePrice(item, currency, fx) > 0);

export const currencySymbol = (c: string) => (c === 'GBP' ? '£' : c === 'EUR' ? '€' : '$');
