// Types shared by the Worker (src/) and the web app (web/).

export const BRANDS = ['Pokemon', 'One Piece', 'Pop Mart', 'Re-Ment', 'Riftbound', 'Yu-Gi-Oh'] as const;
export type Brand = (typeof BRANDS)[number];

export const CURRENCIES = ['CAD', 'USD', 'GBP', 'EUR'] as const;
export type Currency = (typeof CURRENCIES)[number];

/** One catalog row, from a sheet tab (src/lib/sheetparse.ts). CAD prices unless the name ends in Usd. */
export interface Product {
  id: string;
  setName: string;
  category: string;
  language: string;
  unitPrice: number;
  brand: string;
  link?: string;
  tab: string;
  unitsPerCase?: number;
  unitsPerBox?: number;
  boxPrice?: number;
  boxPriceUsd?: number;
  displayPrice?: number;
  percentChange?: number;
  upcBox?: string;
  upcPack?: string;
  packsPerBox?: number;
  packPrice?: number;
  unitPriceUsd?: number;
  displayPriceUsd?: number;
  packPriceUsd?: number;
  boxesPerCase?: number;
  casePrice?: number;
  casePriceUsd?: number;
  content?: string;
  imgLink?: string;
}

export interface ProductsResponse { products: Product[]; tabTimestamps: Record<string, string> }

/** What the browser sends. Prices are NOT sent: the server looks them up. */
export interface OrderRequest {
  idempotencyKey: string;
  companyName: string;
  notes?: string;
  currency: Currency;
  items: { productId: string; brand: string; quantity: number }[];
  turnstileToken?: string;
}

/** totalAmount leaves out price-on-request lines (products shown as "Ask"); Kollect quotes those later. */
export interface OrderResponse { orderId: string; totalAmount: number; currency: Currency; priceOnRequestItems: number; duplicate?: boolean }

export interface ConfigResponse {
  defaultCurrency: Currency;
  turnstileSiteKey: string | null;
  signedInEmail: string | null;
}
