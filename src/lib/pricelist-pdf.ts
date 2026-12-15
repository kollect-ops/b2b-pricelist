import type { Product, ProductsResponse } from '../../shared/model';
import { displayCategory, effectivePrice } from '../../shared/pricing';
import { PdfDocument, type Rgb } from './pdf';

// The full price list as a PDF, for Kollect sales staff (download link emailed by
// src/lib/pricelist-link.ts). Every brand and tab on the page, with CAD and USD prices from the same
// price rule as the order page (effectivePrice). 0 = price on request, shown as "Ask".

const MARGIN = 36;
const ROW = 13;
const SIZE = 8;
const BLUE: Rgb = [0.118, 0.251, 0.686];
const GREY: Rgb = [0.39, 0.45, 0.55];
const STRIPE: Rgb = [0.95, 0.96, 0.98];
const ASK: Rgb = [0.71, 0.33, 0.04];
const COLS = [
  { key: 'product', label: 'Product', width: 222 },
  { key: 'category', label: 'Category', width: 92 },
  { key: 'language', label: 'Language', width: 58 },
  { key: 'upc', label: 'UPC (box)', width: 78 },
  { key: 'cad', label: 'CAD', width: 45, right: true },
  { key: 'usd', label: 'USD', width: 45, right: true },
] as const;

/** Working tabs in the workbook that are not price lists (Mert, 2026-12-15): left out of the PDF. */
export const isPdfExcludedTab = (tab: string) => /^(changelog|snapshot|staging)[_\s-]/i.test(tab.trim());

const money = (v: number) => (v > 0 ? `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : 'Ask');

export interface PriceListInput {
  catalogs: { brand: string; catalog: ProductsResponse }[];
  fx: Record<string, number>;
  generatedAt: Date;
  /** Shown in every page footer, so a forwarded copy shows whose it was. */
  recipient: string;
}

export function priceListPdf(input: PriceListInput): Uint8Array {
  const when = input.generatedAt.toLocaleString('en-US', { timeZone: 'America/Toronto', dateStyle: 'long', timeStyle: 'short' });
  const doc = new PdfDocument(`KOLLECT Wholesale Price List - ${when}`);
  const bottom = MARGIN + 24;
  let page = doc.addPage();
  let y = doc.height - MARGIN;

  doc.text(page, MARGIN, y - 18, 'KOLLECT Wholesale Price List', { size: 20, font: 'bold', color: BLUE });
  doc.text(page, MARGIN, y - 34, `Prices as of ${when} (Toronto). "Ask" means price on request.`, { size: 9, color: GREY });
  doc.text(page, MARGIN, y - 46, 'Confidential: for Kollect sales staff only. Do not forward to customers.', { size: 9, font: 'bold', color: ASK });
  y -= 64;

  const newPage = () => { page = doc.addPage(); y = doc.height - MARGIN; };
  const header = () => {
    doc.rect(page, MARGIN, y - ROW + 3, doc.width - 2 * MARGIN, ROW, BLUE);
    let x = MARGIN;
    for (const c of COLS) {
      doc.text(page, 'right' in c ? x + c.width - 4 : x + 4, y - 6, c.label, { size: SIZE, font: 'bold', color: [1, 1, 1], align: 'right' in c ? 'right' : 'left' });
      x += c.width;
    }
    y -= ROW;
  };

  for (const { brand, catalog } of input.catalogs) {
    if (!catalog.products.some((p) => !isPdfExcludedTab(p.tab))) continue;
    if (y - 60 < bottom) newPage();
    doc.text(page, MARGIN, y - 14, brand, { size: 15, font: 'bold' });
    y -= 22;
    for (const [tab, products] of byTab(catalog.products.filter((p) => !isPdfExcludedTab(p.tab)))) {
      if (y - 44 < bottom) newPage();
      const updated = catalog.tabTimestamps[tab];
      doc.text(page, MARGIN, y - 10, tab, { size: 10, font: 'bold', color: BLUE, maxWidth: 380 });
      if (updated) doc.text(page, doc.width - MARGIN, y - 10, `Updated ${updated}`, { size: 8, color: GREY, align: 'right' });
      y -= 16;
      header();
      products.forEach((p, i) => {
        if (y - ROW < bottom) {
          newPage();
          doc.text(page, MARGIN, y - 10, `${tab} (continued)`, { size: 10, font: 'bold', color: BLUE, maxWidth: 380 });
          y -= 16;
          header();
        }
        if (i % 2) doc.rect(page, MARGIN, y - ROW + 3, doc.width - 2 * MARGIN, ROW, STRIPE);
        const cad = effectivePrice(p, 'CAD', input.fx), usd = effectivePrice(p, 'USD', input.fx);
        const cells: Record<(typeof COLS)[number]['key'], string> = {
          product: p.setName, category: displayCategory(p), language: p.language ?? '', upc: p.upcBox ?? '', cad: money(cad), usd: money(usd),
        };
        let x = MARGIN;
        for (const c of COLS) {
          const value = cells[c.key];
          const isAsk = value === 'Ask' && 'right' in c;
          doc.text(page, 'right' in c ? x + c.width - 4 : x + 4, y - 6, value, {
            size: SIZE, maxWidth: c.width - 8, align: 'right' in c ? 'right' : 'left', color: isAsk ? ASK : [0, 0, 0], font: c.key === 'product' ? 'bold' : 'regular',
          });
          x += c.width;
        }
        y -= ROW;
      });
      y -= 10;
    }
    y -= 6;
  }

  for (let i = 0; i < doc.pageCount; i++) {
    doc.line(i, MARGIN, MARGIN + 14, doc.width - MARGIN, MARGIN + 14, [0.85, 0.87, 0.9]);
    doc.text(i, MARGIN, MARGIN, `Confidential - prepared for ${input.recipient} on ${when}`, { size: 7, color: GREY, maxWidth: 440 });
    doc.text(i, doc.width - MARGIN, MARGIN, `Page ${i + 1} of ${doc.pageCount}`, { size: 7, color: GREY, align: 'right' });
  }
  return doc.toBytes();
}

/** Products grouped by tab, in sheet order. */
function byTab(products: Product[]): Map<string, Product[]> {
  const out = new Map<string, Product[]>();
  for (const p of products) {
    const list = out.get(p.tab) ?? [];
    list.push(p);
    out.set(p.tab, list);
  }
  return out;
}
