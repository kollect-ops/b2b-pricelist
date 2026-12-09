import type { Product, ProductsResponse } from '../../shared/model';
import { BRANDS } from '../../shared/model';
import type { Env } from '../types';
import { listTabs, readTabs } from './google';
import { isCatalogTab, parseFx, parseTab, brandOfTab } from './sheetparse';
import { getSetting, putSetting } from './util';

// The catalog lives in Google Sheets. It is read on a 5-minute cron and kept in D1, so customer
// requests never wait on Google and a Google outage shows the last good catalog.

export const FRESH_MS = 5 * 60_000;
const key = (brand: string) => `catalog:${brand}`;

/** Reads every catalog tab and the FX List, and stores them. Called by cron and by the admin refresh. */
export async function refreshCatalog(env: Env): Promise<{ brands: Record<string, number>; tabs: number }> {
  const tabs = (await listTabs(env)).filter((t) => isCatalogTab(t) && brandOfTab(t));
  const data = await readTabs(env, [...tabs, 'FX List']);
  const byBrand = new Map<string, ProductsResponse>(BRANDS.map((b) => [b, { products: [], tabTimestamps: {} }]));
  const now = new Date().toISOString();
  for (const tab of tabs) {
    const products = parseTab(tab, data.get(tab) ?? []);
    const brand = brandOfTab(tab)!;
    const entry = byBrand.get(brand)!;
    entry.products.push(...products);
    entry.tabTimestamps[tab] = now;
  }
  const counts: Record<string, number> = {};
  for (const [brand, entry] of byBrand) {
    counts[brand] = entry.products.length;
    // Never replace a good catalog with an empty one (a renamed header would otherwise empty the page).
    if (entry.products.length) await putSetting(env, key(brand), entry);
  }
  await putSetting(env, 'fx', parseFx(data.get('FX List') ?? []));
  return { brands: counts, tabs: tabs.length };
}

export async function getCatalog(env: Env, brand: string, ctx?: { waitUntil(p: Promise<unknown>): void }): Promise<ProductsResponse> {
  const cached = await getSetting<ProductsResponse>(env, key(brand));
  if (cached) {
    if (Date.now() - cached.updatedAt > FRESH_MS && ctx) ctx.waitUntil(refreshCatalog(env).catch((e) => console.error('catalog refresh', e)));
    return cached.value;
  }
  await refreshCatalog(env);
  return (await getSetting<ProductsResponse>(env, key(brand)))?.value ?? { products: [], tabTimestamps: {} };
}

export async function getFx(env: Env): Promise<Record<string, number>> {
  return (await getSetting<Record<string, number>>(env, 'fx'))?.value ?? { CAD: 1 };
}

export async function findProduct(env: Env, brand: string, id: string): Promise<Product | undefined> {
  return (await getCatalog(env, brand)).products.find((p) => p.id === id);
}
