// Types shared by the Worker (src/) and the web app (web/).

export const BRANDS = ['Pokemon', 'One Piece', 'Pop Mart', 'Re-Ment', 'Riftbound', 'Yu-Gi-Oh'] as const;
export type Brand = (typeof BRANDS)[number];

export const CURRENCIES = ['CAD', 'USD', 'GBP', 'EUR'] as const;
export type Currency = (typeof CURRENCIES)[number];

/** One catalog row, normalised from a sheet tab (see src/lib/sheetparse.ts). Prices are in the sheet's units. */
export interface Product {
  id: string;
  setName: string;
  category: string;
  language: string;
  brand: string;
  tab: string;
  unitPrice?: number | null; unitPriceUsd?: number | null;
  packPrice?: number | null; packPriceUsd?: number | null;
  displayPrice?: number | null; displayPriceUsd?: number | null;
  boxPrice?: number | null; boxPriceUsd?: number | null;
  casePrice?: number | null; casePriceUsd?: number | null;
  unitsPerCase?: number | null; unitsPerBox?: number | null; packsPerBox?: number | null; boxesPerCase?: number | null;
  upcBox?: string | null; upcPack?: string | null;
  percentChange?: number | null;
  content?: string | null;
  imgLink?: string | null;
  link?: string | null;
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

export interface OrderResponse { orderId: string; totalAmount: number; currency: Currency; duplicate?: boolean }

export interface ConfigResponse {
  defaultCurrency: Currency;
  turnstileSiteKey: string | null;
  signedInEmail: string | null;
}
