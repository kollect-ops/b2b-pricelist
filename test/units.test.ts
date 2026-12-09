import { describe, expect, it } from 'vitest';
import { isCatalogTab, parseFx, parseTab } from '../src/lib/sheetparse';
import { priceFor } from '../src/lib/pricing';
import { orderEmail } from '../src/lib/email';

describe('sheet tabs', () => {
  it('skips admin tabs, 401 Games and Japanese Special Sealed Case', () => {
    expect(isCatalogTab('FX List')).toBe(false);
    expect(isCatalogTab('Client Info')).toBe(false);
    expect(isCatalogTab('Pokemon 401 Games')).toBe(false);
    expect(isCatalogTab('Pokemon Japanese Special Sealed Case')).toBe(false);
    expect(isCatalogTab('Pokemon_Japanese Booster Box')).toBe(true);
  });

  it('parses a tab by its header', () => {
    const rows = [['Set Name', 'Category', 'Box Price', 'Box Price USD', 'Packs per Box'], ['SV9 Battle Partners', 'Booster Box', '$120.50', '90', '30'], ['', '', '', '', '']];
    const [p] = parseTab('Pokemon_Japanese Booster Box', rows);
    expect(p).toMatchObject({ setName: 'SV9 Battle Partners', brand: 'Pokemon', language: 'Japanese', boxPrice: 120.5, boxPriceUsd: 90, packsPerBox: 30 });
    expect(parseTab('Pokemon_Japanese Booster Box', rows)).toHaveLength(1);
  });

  it('parses FX rates', () => {
    expect(parseFx([['Currency', 'Rate'], ['USD', '0.72'], ['GBP', '0.55']])).toEqual({ CAD: 1, USD: 0.72, GBP: 0.55 });
  });
});

describe('pricing', () => {
  const p = { id: 'x', setName: 'x', category: '', language: '', brand: 'Pokemon', tab: 't', boxPrice: 100, boxPriceUsd: null };
  it('uses the CAD price for CAD', () => expect(priceFor(p, 'CAD', { CAD: 1 })).toEqual({ label: 'box', amount: 100 }));
  it('converts CAD for USD when there is no USD column, never shows the CAD number as USD', () =>
    expect(priceFor(p, 'USD', { CAD: 1, USD: 0.72 })).toEqual({ label: 'box', amount: 72 }));
  it('refuses a currency with no rate', () => expect(priceFor(p, 'EUR', { CAD: 1 })).toBeNull());
});

describe('order email', () => {
  it('escapes customer and sheet values', () => {
    const { html } = orderEmail({ id: 'KO-1', createdAt: 0, companyName: '<script>alert(1)</script>', contactEmail: null, notes: '"><img src=x>',
      currency: 'CAD', totalQuantity: 1, totalAmountCents: 100,
      items: [{ setName: '<b>x</b>', category: null, language: null, tab: 't', unitLabel: 'box', unitPriceCents: 100, quantity: 1, lineTotalCents: 100 }] });
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;script&gt;');
  });
});
