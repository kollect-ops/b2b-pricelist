import { describe, expect, it } from 'vitest';
import { parseBankOfCanada, resolveRates } from '../src/lib/liverates';
import { determineBrand, isCatalogTab, parseFx, parseTab } from '../src/lib/sheetparse';
import { effectivePrice, displayCategory, isPriceOnRequest } from '../shared/pricing';
import { orderEmail } from '../src/lib/email';
import type { Product } from '../shared/model';

describe('sheet tabs', () => {
  it('skips admin tabs, 401 Games and Japanese Special Sealed Case', () => {
    for (const t of ['FX List', 'Client Info', 'CLIENT INFO', 'Source', 'Pokemon 401 Games', 'Pokemon_Japanese Special Sealed Case']) expect(isCatalogTab(t)).toBe(false);
    expect(isCatalogTab('Pokemon_Japanese')).toBe(true);
  });
  it('recognises brands', () => {
    expect(determineBrand('Pokemon_Chinese Collection Box (On Demand)')).toBe('Pokemon');
    expect(determineBrand('Yu-Gi-Oh_Japanese')).toBe('Yu-Gi-Oh');
    expect(determineBrand('PopMart')).toBe('Pop Mart');
  });
});

describe('parseTab', () => {
  it('reads a Japanese Pokemon tab by its headers, with Updated and price change', () => {
    const rows = [
      ['Product', 'Category', 'P1 (CAD)', 'P1 (USD)', 'Price Change', 'Packs / Box', 'UPC Booster Box', 'Updated'],
      ['SV9 Battle Partners', 'Booster Box', '$120.50', '$88', '-3.5%', '30', '4521329', 'Mar 30'],
      ['', '', '', '', '', '', '', ''],
      ['No price', 'Booster Box', 'N/A'],
    ];
    const { products, timestamp } = parseTab('Pokemon_Japanese', rows);
    expect(timestamp).toBe('March 30');
    expect(products).toHaveLength(1);
    expect(products[0]).toMatchObject({ id: 'pokemon-1-Pokemon_Japanese', setName: 'SV9 Battle Partners', category: 'Booster Box', language: 'Japanese',
      unitPrice: 120.5, unitPriceUsd: 88, percentChange: -3.5, packsPerBox: 30, upcBox: '4521329', brand: 'Pokemon', tab: 'Pokemon_Japanese' });
  });

  it('reads Chinese Collection Box content from column AA and case prices', () => {
    const header = ['Product', 'Category', 'P1 (CAD)', 'P1 (CAD) / Case', 'P1 (USD) / Case', 'Price Change'];
    const row = ['Gem Pack', 'Collection Box', '50', '600', '440', 'NA'];
    row[26] = 'Contains 10 packs';
    const { products } = parseTab('Pokemon_Chinese Collection Box (On Demand)', [header, row]);
    expect(products[0]).toMatchObject({ casePrice: 600, casePriceUsd: 440, content: 'Contains 10 packs', language: 'Chinese' });
    expect(displayCategory(products[0]!)).toBe('Collection Box (Case)');
  });

  it('reads Pop Mart by column position, with the link behind column A', () => {
    const row = ['', 'Labubu Big Into Energy', '72 units', '', '', '', '', '', '$240', '$20', 'https://drive.google.com/open?id=abc/view', '$176', '$15'];
    const { products } = parseTab('Pop Mart', [['Image', 'Name'], row], { 1: 'https://popmart.com/x' });
    expect(products[0]).toMatchObject({ setName: 'Labubu Big Into Energy', unitsPerCase: 72, displayPrice: 240, unitPrice: 20, displayPriceUsd: 176,
      unitPriceUsd: 15, imgLink: 'https://drive.google.com/open?id=abc', link: 'https://popmart.com/x', category: 'PopMart Item' });
  });

  it('reads Re-Ment by column position', () => {
    const row = ['4521121', '', 'Sumikko Kitchen', '8', '', '', '', '', '', '$96', '12.00', '$66', '$11'];
    const { products } = parseTab('Re-Ment', [['UPC'], row]);
    expect(products[0]).toMatchObject({ setName: 'Sumikko Kitchen', unitPrice: 12, boxPrice: 96, boxPriceUsd: 66, unitPriceUsd: 11, unitsPerBox: 8, upcBox: '4521121', category: 'Re-Ment Item' });
  });

  it('keeps products with no price or "Ask" as price on request, and skips stray titles and other text', () => {
    const rows = [
      ['Product', 'Category', 'P1 (CAD)', 'P1 (USD)', 'Packs / Box', 'Price Change'],
      ['SV10 Glory', 'Booster Box', 'ASK', '$90', '30'],      // "Ask" wins over the USD number
      ['SV11 Black', 'Booster Box', '', '', '30'],            // empty price, has other data
      ['SV12 White', 'Booster Box', '$0.00'],                 // zero
      ['Price on request item', '', 'TBD'],                   // says TBD, nothing else
      ['--- Coming soon ---'],                                // stray title: skipped
      ['Sold out box', 'Booster Box', 'Sold out'],            // other text: skipped
      ['No price', 'Booster Box', 'N/A'],                     // N/A: skipped, as before
    ];
    const { products } = parseTab('Pokemon_Japanese', rows);
    expect(products.map((p) => p.setName)).toEqual(['SV10 Glory', 'SV11 Black', 'SV12 White', 'Price on request item']);
    for (const p of products) {
      expect(p.unitPrice).toBe(0);
      expect(p.unitPriceUsd).toBeUndefined();
      for (const c of ['CAD', 'USD', 'GBP']) {
        expect(effectivePrice(p, c, { GBP: 0.5 })).toBe(0);
        expect(isPriceOnRequest(p, c, { GBP: 0.5 })).toBe(true);
      }
    }
  });

  it('keeps Pop Mart and Re-Ment rows marked Ask', () => {
    const pop = ['', 'Labubu Ask', '72 units', '', '', '', '', '', 'Ask', 'ask'];
    expect(parseTab('Pop Mart', [['Image', 'Name'], pop]).products[0]).toMatchObject({ setName: 'Labubu Ask', unitPrice: 0 });
    const rement = ['4521121', '', 'Sumikko Ask', '8', '', '', '', '', '', 'Ask', 'Ask'];
    const [r] = parseTab('Re-Ment', [['UPC'], rement]).products;
    expect(r).toMatchObject({ setName: 'Sumikko Ask', unitPrice: 0, upcBox: '4521121' });
    expect(isPriceOnRequest(r!, 'CAD', {})).toBe(true);
  });

  it('skips the second row of Korean Pokemon tabs', () => {
    const rows = [['Product', 'Price'], ['sub-header', '1'], ['Terastal Festival', '$80']];
    expect(parseTab('Pokemon_Korean', rows).products.map((p) => p.setName)).toEqual(['Terastal Festival']);
  });
});

it('parses FX in both directions', () => {
  expect(parseFx([['FROM', 'TO', 'FX'], ['CAD', 'USD', '0.73'], ['GBP', 'CAD', '2']])).toEqual({ USD: 0.73, GBP: 0.5 });
});

describe('effectivePrice (same rule as the Replit page)', () => {
  const base: Product = { id: 'x', setName: 'x', category: 'Booster Box', language: 'Japanese', brand: 'Pokemon', tab: 'Pokemon_Japanese', unitPrice: 100 };
  const fx = { USD: 0.73, GBP: 0.5, EUR: 0.6 };
  it('CAD unit price', () => expect(effectivePrice(base, 'CAD', fx)).toBe(100));
  it('USD column when present', () => expect(effectivePrice({ ...base, unitPriceUsd: 75 }, 'USD', fx)).toBe(75));
  it('GBP via FX', () => expect(effectivePrice(base, 'GBP', fx)).toBe(50));
  it('Chinese tabs are priced per case', () => expect(effectivePrice({ ...base, tab: 'Pokemon_Chinese', casePrice: 900 }, 'CAD', fx)).toBe(900));
  it('Pop Mart per display', () => expect(effectivePrice({ ...base, brand: 'Pop Mart', displayPrice: 240, unitPrice: 20 }, 'CAD', fx)).toBe(240));
  it('Re-Ment per box', () => expect(effectivePrice({ ...base, brand: 'Re-Ment', boxPrice: 96, unitPrice: 12 }, 'EUR', fx)).toBe(57.6));
  it('pack tabs per pack', () => expect(effectivePrice({ ...base, tab: 'One Piece Packs', upcPack: '1', packPrice: 6 }, 'CAD', fx)).toBe(6));
  it('Re-Ment per case in USD from its USD column', () => expect(effectivePrice({ ...base, brand: 'Re-Ment', boxPrice: 96, boxPriceUsd: 66, unitPrice: 12, unitPriceUsd: 11 }, 'USD', fx)).toBe(66));
  it('USD with no USD price converts the CAD price with the FX rate', () => {
    expect(effectivePrice(base, 'USD', fx)).toBe(73);
    expect(effectivePrice({ ...base, brand: 'Re-Ment', boxPrice: 96, unitPrice: 12 }, 'USD', fx)).toBe(70.08);
    expect(effectivePrice({ ...base, tab: 'Pokemon_Chinese', casePrice: 900 }, 'USD', fx)).toBe(657);
  });
});

describe('order email', () => {
  it('escapes customer and sheet values', () => {
    const { html, subject } = orderEmail({ id: 'KO-1', createdAt: 0, companyName: '<script>alert(1)</script>', contactEmail: null, notes: '"><img src=x>',
      currency: 'CAD', totalQuantity: 1, totalAmountCents: 100, priceOnRequestItems: 0,
      items: [{ setName: '<b>x</b>', category: null, language: null, tab: 't', upcBox: '<i>', unitPriceCents: 100, quantity: 1, lineTotalCents: 100, priceOnRequest: false }] });
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<b>x');
    expect(html).toContain('&lt;script&gt;');
    expect(subject).toContain('PO - $1 CAD');
  });
});

describe('order email with price-on-request lines', () => {
  it('marks them, leaves them out of the total and flags the order', () => {
    const { html, text, subject } = orderEmail({ id: 'KO-2', createdAt: 0, companyName: 'Shop', contactEmail: null, notes: null,
      currency: 'CAD', totalQuantity: 3, totalAmountCents: 12000, priceOnRequestItems: 1,
      items: [
        { setName: 'Priced', category: 'Box', language: 'JP', tab: 't', upcBox: null, unitPriceCents: 12000, quantity: 1, lineTotalCents: 12000, priceOnRequest: false },
        { setName: 'Asked', category: 'Box', language: 'JP', tab: 't', upcBox: null, unitPriceCents: 0, quantity: 2, lineTotalCents: 0, priceOnRequest: true },
      ] });
    expect(subject).toBe('Shop PO - $120 CAD + 1 price on request (KO-2)');
    expect(html).toContain('Price on request');
    expect(html).not.toContain('$0');
    expect(text).toContain('2 x Asked -  Box JP @ PRICE ON REQUEST'.replace('-  Box', '- Box'));
    expect(text).toContain('Order Total: 3, $120 CAD + 1 price on request');
  });
});

describe('price list PDF', () => {
  it('writes a valid file with Latin-1 text and a correct cross-reference table', async () => {
    const { PdfDocument, toLatin1, fitText, textWidth } = await import('../src/lib/pdf');
    expect(toLatin1('Pokémon “Mega” – Ōkami ポケモン (x)')).toBe('Pokémon "Mega" - Okami ???? (x)');
    expect(textWidth('0', 10)).toBeCloseTo(5.56);
    expect(fitText('A very long product name indeed', 60, 8)).toMatch(/\.\.\.$/);
    const doc = new PdfDocument('T');
    const p = doc.addPage();
    doc.text(p, 10, 10, 'a (b) \\ c');
    doc.addPage();
    const s = new TextDecoder('latin1').decode(doc.toBytes());
    expect(s).toContain('(a \\(b\\) \\\\ c) Tj');
    expect(s).toContain('/Count 2');
    const xref = Number(s.match(/startxref\n(\d+)/)![1]);
    expect(s.slice(xref, xref + 4)).toBe('xref');
    const offsets = [...s.slice(xref).matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]));
    offsets.forEach((o, i) => expect(s.slice(o, o + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`));
  });

  it('lists every brand and tab, with CAD and USD prices and Ask, and the recipient', async () => {
    const { priceListPdf } = await import('../src/lib/pricelist-pdf');
    const base = { category: 'Booster Box', language: 'Japanese', brand: 'Pokemon', tab: 'Pokemon_Japanese Booster Box' };
    const products: Product[] = Array.from({ length: 120 }, (_, i) => ({ ...base, id: `p${i}`, setName: `Set ${i}`, unitPrice: 100 + i, unitPriceUsd: i % 2 ? 80 : undefined }));
    products.push({ ...base, id: 'ask', setName: 'Mystery', unitPrice: 0 });
    const t0 = performance.now();
    const pdf = new TextDecoder('latin1').decode(priceListPdf({
      catalogs: [{ brand: 'Pokemon', catalog: { products, tabTimestamps: { 'Pokemon_Japanese Booster Box': 'March 30' } } }, { brand: 'Re-Ment', catalog: { products: [], tabTimestamps: {} } }],
      fx: {}, generatedAt: new Date('2026-12-15T21:00:00Z'), recipient: 'sales@kollectinc.com',
    }));
    expect(performance.now() - t0).toBeLessThan(200);
    expect(pdf).toContain('(Set 0)');
    expect(pdf).toContain('(Set 119)');
    expect(pdf).toContain('($101.00)');
    expect(pdf).toContain('($80.00)');
    expect(pdf).toContain('(Ask)');
    expect(pdf).toContain('(Updated March 30)');
    expect(pdf).toContain('(Pokemon_Japanese Booster Box \\(continued\\))');
    expect(pdf).not.toContain('Re-Ment');
    expect(pdf).toMatch(/Page 1 of [2-9]/);
    expect(pdf).toContain('prepared for sales@kollectinc.com');
  });

  it('leaves the CHANGELOG, SNAPSHOT and STAGING working tabs out', async () => {
    const { priceListPdf, isPdfExcludedTab } = await import('../src/lib/pricelist-pdf');
    expect(['CHANGELOG_Pokemon_English_Sealed', 'SNAPSHOT_Pokemon_English_Sealed', 'STAGING_Pokemon_English_Sealed (On Demand)'].every(isPdfExcludedTab)).toBe(true);
    expect(isPdfExcludedTab('Pokemon_English_Sealed')).toBe(false);
    const p = (tab: string, setName: string): Product => ({ id: tab + setName, setName, tab, category: 'ETB', language: 'English', brand: 'Pokemon', unitPrice: 50 });
    const pdf = new TextDecoder('latin1').decode(priceListPdf({
      catalogs: [{ brand: 'Pokemon', catalog: { products: [p('Pokemon_English_Sealed', 'Keep me'), p('CHANGELOG_Pokemon_English_Sealed', 'Drop A'), p('SNAPSHOT_Pokemon_English_Sealed', 'Drop B'), p('STAGING_Pokemon_English_Sealed (On Demand)', 'Drop C')], tabTimestamps: {} } },
        { brand: 'One Piece', catalog: { products: [p('STAGING_One Piece', 'Drop D')], tabTimestamps: {} } }],
      fx: {}, generatedAt: new Date(), recipient: 'a@kollectinc.com',
    }));
    expect(pdf).toContain('(Keep me)');
    for (const t of ['Drop', 'CHANGELOG', 'SNAPSHOT', 'STAGING', 'One Piece']) expect(pdf).not.toContain(t);
  });
});

it('a rate missing from the FX List is the live rate, else the last known rate', () => {
  expect(resolveRates({ USD: 0.73 }, { USD: 0.7, GBP: 0.54 }, { GBP: 0.55, EUR: 0.62 })).toEqual({ USD: 0.73, GBP: 0.54, EUR: 0.62 });
  expect(resolveRates({}, {}, { USD: 0.72 })).toEqual({ USD: 0.72 });
});

it('reads Bank of Canada rates as foreign currency per one CAD', () => {
  const body = { observations: [{ d: '2026-12-14', FXUSDCAD: { v: '1.5' } }, { d: '2026-12-15', FXUSDCAD: { v: '1.25' }, FXGBPCAD: { v: '2' }, FXEURCAD: { v: 'n/a' } }] };
  expect(parseBankOfCanada(body)).toEqual({ USD: 0.8, GBP: 0.5 });
  expect(parseBankOfCanada({})).toEqual({});
  expect(parseBankOfCanada(null)).toEqual({});
});
