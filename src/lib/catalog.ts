import type { Product, ProductsResponse } from '../../shared/model';
import { BRANDS } from '../../shared/model';
import type { Env } from '../types';
import { columnALinks, listTabs, readTabs } from './google';
import { LIVE_CURRENCIES, liveRates, resolveRates } from './liverates';
import { determineBrand, isCatalogTab, parseFx, parseTab } from './sheetparse';
import { getSetting, putSetting } from './util';

// The catalog lives in Google Sheets. It is read on a 5-minute cron and kept in D1, so customer
// requests never wait on Google, and a Google outage keeps showing the last good catalog.

export const FRESH_MS = 5 * 60_000;
const key = (brand: string) => `catalog:${brand}`;
const KNOWN = new Set<string>(BRANDS);

/** Reads every catalog tab and the FX List in a few requests, and stores them per brand. */
export async function refreshCatalog(env: Env): Promise<{ brands: Record<string, number>; tabs: number }> {
  const tabs = (await listTabs(env)).filter((t) => isCatalogTab(t) && KNOWN.has(determineBrand(t)));
  const [data, fxRows] = await Promise.all([readTabs(env, tabs), readTabs(env, ['FX List'], 'A:C')]);
  const byBrand = new Map<string, ProductsResponse>(BRANDS.map((b) => [b, { products: [], tabTimestamps: {} }]));
  for (const tab of tabs) {
    const brand = determineBrand(tab);
    const links = brand === 'Pop Mart' ? await columnALinks(env, tab).catch((e) => (console.error('links', tab, String(e)), {})) : {};
    const { products, timestamp } = parseTab(tab, data.get(tab) ?? [], links);
    const entry = byBrand.get(brand)!;
    entry.products.push(...products);
    if (timestamp) entry.tabTimestamps[tab] = timestamp;
  }
  const counts: Record<string, number> = {};
  for (const [brand, entry] of byBrand) {
    counts[brand] = entry.products.length;
    // Never replace a good catalog with an empty one (a renamed header would otherwise empty the page).
    if (entry.products.length) await putSetting(env, key(brand), entry);
  }
  const fx = parseFx(fxRows.get('FX List') ?? []);
  // A currency the FX List has no rate for (row deleted, cell empty or not a number) takes the live
  // Bank of Canada rate; if that cannot be read either, the last rate the app had (Mert, 2026-12-16).
  const lastFx = (await getSetting<Record<string, number>>(env, 'fx'))?.value ?? {};
  const live = LIVE_CURRENCIES.every((c) => fx[c]) ? {} : await liveRates(env);
  const rates = resolveRates(fx, live, lastFx);
  if (Object.keys(rates).length) await putSetting(env, 'fx', rates);
  return { brands: counts, tabs: tabs.length };
}

let refreshing: Promise<unknown> | null = null;
function refreshOnce(env: Env) {
  refreshing ??= refreshCatalog(env).finally(() => { refreshing = null; });
  return refreshing;
}

export async function getCatalog(env: Env, brand: string, ctx?: { waitUntil(p: Promise<unknown>): void }): Promise<ProductsResponse> {
  const cached = await getSetting<ProductsResponse>(env, key(brand));
  if (cached) {
    if (Date.now() - cached.updatedAt > FRESH_MS && ctx) ctx.waitUntil(refreshOnce(env).catch((e) => console.error('catalog refresh', String(e))));
    return cached.value;
  }
  await refreshOnce(env);
  return (await getSetting<ProductsResponse>(env, key(brand)))?.value ?? { products: [], tabTimestamps: {} };
}

/** The cached catalog only, never a Google read (an uncached brand is empty). For the price list PDF. */
export async function getCachedCatalog(env: Env, brand: string): Promise<ProductsResponse> {
  return (await getSetting<ProductsResponse>(env, key(brand)))?.value ?? { products: [], tabTimestamps: {} };
}

export async function getFx(env: Env): Promise<Record<string, number>> {
  return (await getSetting<Record<string, number>>(env, 'fx'))?.value ?? {};
}

export async function findProduct(env: Env, brand: string, id: string): Promise<Product | undefined> {
  return (await getCatalog(env, brand)).products.find((p) => p.id === id);
}
