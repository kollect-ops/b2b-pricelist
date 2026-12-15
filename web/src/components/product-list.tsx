import { Input } from "@/components/ui/input";
import { Check, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { useState } from "react";
import { isPriceOnRequest } from "@shared/pricing";

export interface Product {
  id: string;
  setName: string;
  category: string;
  language: string;
  unitPrice: number;
  brand: string;
  link?: string;
  tab?: string;
  unitsPerCase?: number;
  unitsPerBox?: number;
  displayPrice?: number;
  boxPrice?: number;
  boxPriceUsd?: number;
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

/** Shown instead of a price for products with no price on the price list. They can still be ordered. */
function AskPrice() {
  return (
    <span
      className="inline-block rounded-md bg-amber-100 px-2 py-0.5 text-[11px] sm:text-xs font-bold uppercase tracking-wide text-amber-800"
      title="Price on request: add it to your order and Kollect will confirm the price with you."
      data-testid="text-price-ask"
    >
      Ask
    </span>
  );
}

interface ProductListProps {
  products: Product[];
  cart: Record<string, number>;
  onQtyChange: (productId: string, qty: number) => void;
  tabTimestamps?: Record<string, string>;
  selectedProductType?: string;
  currency?: string;
  selectedLanguage?: string;
  onRefresh?: () => Promise<void>;
  fxRates?: Record<string, number>;
}

function normalizeCategory(category: string): string {
  if (category === 'Booster Pack') return 'Booster Packs';
  return category;
}

export function ProductList({ products, cart, onQtyChange, tabTimestamps = {}, selectedProductType = "Booster Box", currency = "CAD", selectedLanguage = "All", onRefresh, fxRates }: ProductListProps) {
  const [refreshing, setRefreshing] = useState(false);
  const sym = currency === 'GBP' ? '£' : currency === 'EUR' ? '€' : '$';

  const handleRefresh = async () => {
    if (!onRefresh || refreshing) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };
  const handleInputChange = (id: string, value: string) => {
    if (!/^\d*$/.test(value)) return;
    const qty = value === "" ? 0 : parseInt(value, 10);
    onQtyChange(id, qty);
  };

  const groupedByTab = products.reduce((acc, product) => {
    const tabName = product.tab || product.category;
    if (!acc[tabName]) {
      acc[tabName] = [];
    }
    acc[tabName].push(product);
    return acc;
  }, {} as Record<string, Product[]>);

  const tabNames = Object.keys(groupedByTab).sort((a, b) => {
    const aLower = a.toLowerCase().trim();
    const bLower = b.toLowerCase().trim();
    const langOrder = (name: string) => {
      if (name.includes('japanese') || name.includes('jp')) return 0;
      if (name.includes('korean') || name.includes('ko')) return 1;
      if (name.includes('chinese') || name.includes('cn')) return 2;
      if (name.includes('english') || name.includes('en')) return 3;
      return 4;
    };
    const aLang = langOrder(aLower);
    const bLang = langOrder(bLower);
    if (aLang !== bLang) return aLang - bLang;
    const aChinese = aLower.includes('chinese');
    const bChinese = bLower.includes('chinese');
    if (aChinese && bChinese) {
      const aCollection = aLower.includes('collection') ? 0 : 1;
      const bCollection = bLower.includes('collection') ? 0 : 1;
      return aCollection - bCollection;
    }
    return 0;
  });

  if (products.length === 0) {
    return (
      <div className="rounded-xl border bg-card shadow-sm overflow-hidden p-12 text-center text-muted-foreground italic">
        No products match your criteria.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {tabNames.map((tabName) => {
        const tabProducts = groupedByTab[tabName];
        const isPopMart = tabProducts[0]?.brand === 'Pop Mart';
        const isReMent = tabProducts[0]?.brand === 'Re-Ment';
        const isRiftBound = tabProducts[0]?.brand === 'Riftbound';
        const hasPercentColumn = tabProducts.some(p => p.percentChange !== undefined);
        const isPokemonOrOnePiece = tabProducts[0]?.brand === 'Pokemon' || tabProducts[0]?.brand === 'One Piece';
        const isPackMode = selectedProductType === "Booster Packs";
        const hasUpcColumn = tabProducts.some(p => p.upcBox || p.upcPack);
        const hasPacksPerBox = tabProducts.some(p => p.packsPerBox !== undefined);
        const showBoosterColumns = (hasUpcColumn || isRiftBound) && !isPopMart && !isReMent;
        const showLangColumn = selectedLanguage === "All";
        const isChinese = tabName.toLowerCase().includes('chinese') && tabProducts[0]?.brand !== 'Riftbound';
        const isChineseSealed = isChinese && tabName.toLowerCase().includes('sealed');
        const isChineseCollection = isChinese && tabName.toLowerCase().includes('collection');
        const hasCasePrice = tabProducts.some(p => p.casePrice !== undefined || p.casePriceUsd !== undefined);
        const hasBoxesPerCase = tabProducts.some(p => p.boxesPerCase !== undefined);
        const isCollectionBox = tabName.toLowerCase().includes('collection box');
        
        return (
        <div key={tabName} className="rounded-xl border bg-card shadow-sm overflow-visible">
          {tabProducts[0]?.brand === 'Pokemon' && tabName.toLowerCase() === 'pokemon_chinese collection box (on demand)' && (
            <p className="rounded-t-xl border-b border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">
              NOTE: Sold in case quantities, but original cases may be replaced for shipping. All boxes remain factory sealed.
            </p>
          )}
          <div className="bg-slate-800 text-white px-4 py-3 flex items-center rounded-t-xl">
            <h3 className="font-bold text-sm sm:text-base" style={{ width: '70%' }}>{tabName}</h3>
            <span className="text-xs sm:text-sm text-slate-300 font-medium text-right flex items-center justify-end gap-2" style={{ width: '30%' }}>
              {tabTimestamps[tabName] && <>Last Update: {tabTimestamps[tabName]}</>}
              {onRefresh && (
                <button
                  onClick={handleRefresh}
                  disabled={refreshing}
                  title="Refresh data"
                  className="text-slate-300 hover:text-white transition-colors disabled:opacity-50 flex-shrink-0"
                >
                  <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} />
                </button>
              )}
            </span>
          </div>
          <div className="overflow-x-auto overflow-y-visible">
            <table className="w-full text-sm text-left">
              <thead className="bg-white text-slate-500 font-bold border-b text-[10px] sm:text-xs uppercase tracking-wider">
                <tr>
                  <th className="h-12 px-4 align-middle">PRODUCT</th>
                  {isChinese ? (
                    <>
                      <th className="h-12 px-4 align-middle hidden sm:table-cell">CATEGORY</th>
                      {showLangColumn && (
                        <th className="h-12 px-1 sm:px-4 align-middle text-center w-[40px] sm:w-[60px] hidden sm:table-cell">LANG</th>
                      )}
                      {hasBoxesPerCase && (
                        <th className="h-12 px-1 sm:px-4 align-middle text-center hidden sm:table-cell">BOX/CASE</th>
                      )}
                      {isChineseSealed && hasPacksPerBox && (
                        <th className="h-12 px-1 sm:px-4 align-middle text-center hidden sm:table-cell">PACKS/BOX</th>
                      )}
                      {isChineseSealed && hasPacksPerBox && (
                        <th className="h-12 px-1 sm:px-4 align-middle text-center hidden sm:table-cell">{sym}/PACK</th>
                      )}
                      <th className="h-12 px-1 sm:px-4 align-middle text-center">{sym}/BOX</th>
                      {hasCasePrice && (
                        <th className="h-12 px-1 sm:px-4 align-middle text-center hidden sm:table-cell">{sym}/CASE</th>
                      )}
                    </>
                  ) : (
                    <>
                      {isPokemonOrOnePiece && showLangColumn && (
                        <th className="h-12 px-1 sm:px-4 align-middle text-center w-[40px] sm:w-[60px] hidden sm:table-cell">LANG</th>
                      )}
                      {isPopMart ? (
                        <>
                          <th className="h-12 px-4 align-middle text-center hidden sm:table-cell">UNITS/DISPLAY</th>
                          <th className="h-12 px-1 sm:px-4 align-middle text-center hidden sm:table-cell">{sym}/UNIT</th>
                        </>
                      ) : isReMent ? (
                        <>
                          <th className="h-12 px-1 sm:px-4 align-middle text-center hidden sm:table-cell">UPC</th>
                          <th className="h-12 px-4 align-middle text-center hidden sm:table-cell">UNITS/CASE</th>
                          <th className="h-12 px-1 sm:px-4 align-middle text-center hidden sm:table-cell">{sym}/UNIT</th>
                        </>
                      ) : showBoosterColumns ? (
                        <>
                          <th className="h-12 px-4 align-middle hidden sm:table-cell">CATEGORY</th>
                          {!isRiftBound && <th className="h-12 px-1 sm:px-4 align-middle text-center hidden sm:table-cell">UPC</th>}
                          {!isPackMode && hasPacksPerBox && (
                            <th className="h-12 px-1 sm:px-4 align-middle text-center hidden sm:table-cell">PACKS/BOX</th>
                          )}
                          {!isPackMode && hasPacksPerBox && (
                            <th className="h-12 px-1 sm:px-4 align-middle text-center hidden sm:table-cell">{sym}/PACK</th>
                          )}
                          {isRiftBound && !isPackMode && (
                            <th className="h-12 px-1 sm:px-4 align-middle text-center hidden sm:table-cell">BOX/CASE</th>
                          )}
                          {isRiftBound && !isPackMode && (
                            <th className="h-12 px-1 sm:px-4 align-middle text-center hidden sm:table-cell">{sym}/BOX</th>
                          )}
                        </>
                      ) : (
                        <>
                          <th className="h-12 px-4 align-middle hidden sm:table-cell">CATEGORY</th>
                          {hasPacksPerBox && (
                            <th className="h-12 px-1 sm:px-4 align-middle text-center hidden sm:table-cell">PACKS/BOX</th>
                          )}
                          {hasPacksPerBox && (
                            <th className="h-12 px-1 sm:px-4 align-middle text-center hidden sm:table-cell">{sym}/PACK</th>
                          )}
                        </>
                      )}
                      <th className="h-12 px-1 sm:px-4 align-middle text-right w-[60px] sm:w-[80px]">
                        {showBoosterColumns ? (isPackMode ? `${sym}/PACK` : (isRiftBound ? `${sym}/CASE` : `${sym}/BOX`)) : isReMent ? `${sym}/CASE` : isPopMart ? `${sym}/DISPLAY` : hasPacksPerBox ? `${sym}/BOX` : isCollectionBox ? `${sym}/BOX` : `${sym}/UNIT`}
                      </th>
                      {hasPercentColumn && (
                        <th className="h-12 px-1 sm:px-4 align-middle text-center w-[60px] hidden sm:table-cell">Trend</th>
                      )}
                    </>
                  )}
                  <th className="h-12 px-1 sm:px-4 align-middle w-[70px] sm:w-[140px] text-center">QTY</th>
                  <th className="h-12 px-2 sm:px-4 align-middle text-center w-[80px] sm:w-[120px]">SUBTOTAL</th>
                  <th className="h-12 w-[10px] sm:w-[40px]"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {groupedByTab[tabName].map((product, rowIndex) => {
                  const qty = cart[product.id] || 0;
                  const isAdded = qty > 0;
                  const isUsd = currency === "USD";
                  // Same rule as shared/pricing.ts: a USD column when the row has one, else CAD x FX List rate.
                  const isFx = currency === "USD" || currency === "GBP" || currency === "EUR";
                  const fxRate = isFx ? (fxRates?.[currency] || 1) : 1;
                  const currencySymbol = currency === 'GBP' ? '£' : currency === 'EUR' ? '€' : '$';
                  const applyFx = (cad: number) => isFx ? cad * fxRate : cad;
                  const cadPrice = isChinese
                    ? product.unitPrice
                    : (showBoosterColumns && isPackMode && product.packPrice) 
                      ? product.packPrice 
                      : (isPopMart && product.displayPrice) 
                        ? product.displayPrice 
                        : (isReMent && product.boxPrice) 
                          ? product.boxPrice 
                          : product.unitPrice;
                  const usdPrice = (showBoosterColumns && isPackMode && product.packPriceUsd)
                    ? product.packPriceUsd
                    : (isPopMart && product.displayPriceUsd)
                      ? product.displayPriceUsd
                      : isReMent
                        ? (product.boxPrice ? product.boxPriceUsd : product.unitPriceUsd)
                        : product.unitPriceUsd;
                  const effectivePrice = (isUsd && usdPrice) ? usdPrice : applyFx(cadPrice);
                  const effectiveCasePrice = (isUsd && product.casePriceUsd) ? product.casePriceUsd : (product.casePrice ? applyFx(product.casePrice) : undefined);
                  const orderPrice = (isChinese && effectiveCasePrice) ? effectiveCasePrice : effectivePrice;
                  const hasPrice = effectivePrice > 0;
                  // Same rule the server uses: no price for this currency = price on request.
                  const isAsk = isPriceOnRequest({ ...product, tab: product.tab || '' }, currency, fxRates ?? {});
                  const noPrice = isAsk ? <AskPrice /> : 'N/A';
                  const fmt = (val: number | undefined, decimals = 2) => val && val > 0 ? `${currencySymbol}${val.toFixed(decimals)}` : 'N/A';
                  
                  return (
                    <tr 
                      key={product.id} 
                      className={cn(
                        "hover:bg-slate-50/50 transition-colors",
                        isAdded && "bg-blue-50/30"
                      )}
                      data-testid={`row-product-${product.id}`}
                    >
                      <td className={cn("p-4 py-5 font-bold text-xs sm:text-base leading-tight transition-colors", isAdded ? "text-blue-700" : "text-slate-700")}>
                        {(() => {
                          const href = [product.imgLink, product.link].find(l => l && (l.startsWith('http://') || l.startsWith('https://')));
                          return href ? (
                            <a
                              href={href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="underline underline-offset-4 hover:text-blue-600 transition-colors"
                            >
                              {product.setName}
                            </a>
                          ) : (
                            <span>{product.setName}</span>
                          );
                        })()}
                      </td>
                      {isChinese ? (
                        <>
                          <td className={cn("p-4 hidden sm:table-cell transition-colors text-xs sm:text-sm relative group/cat", isAdded ? "text-blue-600" : "text-slate-500")}>
                            <span className={product.content ? "cursor-help underline decoration-dotted underline-offset-4" : ""}>
                              {normalizeCategory(product.category)}
                            </span>
                            {product.content && (() => {
                              const tabLen = groupedByTab[tabName].length;
                              const isNearBottom = rowIndex >= tabLen - 2;
                              return (
                                <div className={cn(
                                  "absolute left-0 z-50 hidden group-hover/cat:block w-64 max-w-xs p-3 bg-slate-800 text-white text-xs rounded-lg shadow-lg whitespace-pre-line leading-relaxed pointer-events-none",
                                  isNearBottom ? "bottom-full mb-2" : "top-full mt-2"
                                )}>
                                  <div className="font-bold mb-1 text-slate-300 uppercase text-[10px] tracking-wider">Contents</div>
                                  {product.content}
                                  {isNearBottom ? (
                                    <div className="absolute left-4 top-full w-0 h-0 border-l-[6px] border-l-transparent border-r-[6px] border-r-transparent border-t-[6px] border-t-slate-800"></div>
                                  ) : (
                                    <div className="absolute left-4 bottom-full w-0 h-0 border-l-[6px] border-l-transparent border-r-[6px] border-r-transparent border-b-[6px] border-b-slate-800"></div>
                                  )}
                                </div>
                              );
                            })()}
                          </td>
                          {showLangColumn && (
                            <td className={cn("p-1 sm:p-4 font-medium text-[11px] sm:text-sm text-center transition-colors hidden sm:table-cell", isAdded ? "text-blue-600" : "text-slate-400")}>
                              {product.language === "Chinese" || product.language === "CN" ? "CN" : product.language === "Japanese" ? "JP" : product.language === "English" ? "EN" : product.language === "Korean" ? "KO" : product.language}
                            </td>
                          )}
                          {hasBoxesPerCase && (
                            <td className={cn("p-1 sm:p-4 font-bold text-[11px] sm:text-sm text-center transition-colors hidden sm:table-cell", isAdded ? "text-blue-600" : "text-slate-500")}>
                              {product.boxesPerCase || '-'}
                            </td>
                          )}
                          {isChineseSealed && hasPacksPerBox && (
                            <td className={cn("p-1 sm:p-4 font-bold text-[11px] sm:text-sm text-center transition-colors hidden sm:table-cell", isAdded ? "text-blue-600" : "text-slate-500")}>
                              {product.packsPerBox || '-'}
                            </td>
                          )}
                          {isChineseSealed && hasPacksPerBox && (
                            <td className={cn("p-1 sm:p-4 font-medium text-[11px] sm:text-sm text-center transition-colors hidden sm:table-cell", isAdded ? "text-blue-400" : "text-slate-400")}>
                              {hasPrice ? fmt((isUsd && product.packPriceUsd) ? product.packPriceUsd : applyFx(product.packPrice || 0)) : 'N/A'}
                            </td>
                          )}
                          <td className={cn("p-1 sm:p-4 text-center font-medium text-[11px] sm:text-sm transition-colors", isAdded ? "text-blue-400" : "text-slate-400")}>
                            {hasPrice ? `${currencySymbol}${Math.ceil(effectivePrice)}` : noPrice}
                          </td>
                          {hasCasePrice && (
                            <td className={cn("p-1 sm:p-4 text-center font-bold text-[11px] sm:text-sm transition-colors hidden sm:table-cell", isAdded ? "text-blue-700" : "text-slate-700")}>
                              {hasPrice ? `${currencySymbol}${Math.ceil(effectiveCasePrice ?? 0).toLocaleString()}` : noPrice}
                            </td>
                          )}
                        </>
                      ) : (
                        <>
                          {isPokemonOrOnePiece && showLangColumn && (
                            <td className={cn("p-1 sm:p-4 font-medium text-[11px] sm:text-sm text-center transition-colors hidden sm:table-cell", isAdded ? "text-blue-600" : "text-slate-400")}>
                              {product.language === "Japanese" ? "JP" : product.language === "English" ? "EN" : product.language === "Korean" ? "KO" : product.language}
                            </td>
                          )}
                          {isPopMart ? (
                            <>
                              <td className={cn("p-4 hidden sm:table-cell text-center font-bold transition-colors", isAdded ? "text-blue-600" : "text-slate-500")}>
                                {product.unitsPerCase || '-'}
                              </td>
                              <td className={cn("p-1 sm:p-4 hidden sm:table-cell font-medium text-[11px] sm:text-sm text-center transition-colors", isAdded ? "text-blue-400" : "text-slate-400")}>
                                {(isUsd && product.unitPriceUsd) ? `${currencySymbol}${Math.ceil(product.unitPriceUsd)}` : product.unitPrice > 0 ? `${currencySymbol}${Math.ceil(applyFx(product.unitPrice))}` : 'N/A'}
                              </td>
                            </>
                          ) : isReMent ? (
                            <>
                              <td className={cn("p-1 sm:p-4 font-medium text-[11px] sm:text-sm text-center transition-colors hidden sm:table-cell", isAdded ? "text-blue-600" : "text-slate-400")}>
                                {product.upcBox || '-'}
                              </td>
                              <td className={cn("p-4 hidden sm:table-cell text-center font-bold transition-colors", isAdded ? "text-blue-600" : "text-slate-500")}>
                                {product.unitsPerBox || '-'}
                              </td>
                              <td className={cn("p-1 sm:p-4 hidden sm:table-cell font-medium text-[11px] sm:text-sm text-center transition-colors", isAdded ? "text-blue-400" : "text-slate-400")}>
                                {(isUsd && product.unitPriceUsd) ? `${currencySymbol}${Math.ceil(product.unitPriceUsd)}` : product.unitPrice > 0 ? `${currencySymbol}${Math.ceil(applyFx(product.unitPrice))}` : 'N/A'}
                              </td>
                            </>
                          ) : showBoosterColumns ? (
                            <>
                              <td className={cn("p-4 hidden sm:table-cell transition-colors", isAdded ? "text-blue-600" : "text-slate-500")}>
                                {normalizeCategory(product.category)}
                              </td>
                              {!isRiftBound && (
                                <td className={cn("p-1 sm:p-4 font-medium text-[11px] sm:text-sm text-center transition-colors hidden sm:table-cell", isAdded ? "text-blue-600" : "text-slate-400")}>
                                  {isPackMode ? (product.upcPack || '-') : (product.upcBox || '-')}
                                </td>
                              )}
                              {!isPackMode && hasPacksPerBox && (
                                <td className={cn("p-1 sm:p-4 font-bold text-[11px] sm:text-sm text-center transition-colors hidden sm:table-cell", isAdded ? "text-blue-600" : "text-slate-500")}>
                                  {product.packsPerBox || '-'}
                                </td>
                              )}
                              {!isPackMode && hasPacksPerBox && (
                                <td className={cn("p-1 sm:p-4 font-medium text-[11px] sm:text-sm text-center transition-colors hidden sm:table-cell", isAdded ? "text-blue-400" : "text-slate-400")}>
                                  {hasPrice ? fmt((isUsd && product.packPriceUsd) ? product.packPriceUsd : applyFx(product.packPrice || 0)) : 'N/A'}
                                </td>
                              )}
                              {isRiftBound && !isPackMode && (
                                <td className={cn("p-1 sm:p-4 font-bold text-[11px] sm:text-sm text-center transition-colors hidden sm:table-cell", isAdded ? "text-blue-600" : "text-slate-500")}>
                                  {product.boxesPerCase || '-'}
                                </td>
                              )}
                              {isRiftBound && !isPackMode && (
                                <td className={cn("p-1 sm:p-4 font-medium text-[11px] sm:text-sm text-center transition-colors hidden sm:table-cell", isAdded ? "text-blue-400" : "text-slate-400")}>
                                  {(isUsd && product.boxPriceUsd) ? `${currencySymbol}${Math.ceil(product.boxPriceUsd)}` : product.boxPrice && product.boxPrice > 0 ? `${currencySymbol}${Math.ceil(applyFx(product.boxPrice))}` : 'N/A'}
                                </td>
                              )}
                            </>
                          ) : (
                            <>
                              <td className={cn("p-4 hidden sm:table-cell transition-colors", isAdded ? "text-blue-600" : "text-slate-500")}>
                                {normalizeCategory(product.category)}
                              </td>
                              {hasPacksPerBox && (
                                <td className={cn("p-1 sm:p-4 font-bold text-[11px] sm:text-sm text-center transition-colors hidden sm:table-cell", isAdded ? "text-blue-600" : "text-slate-500")}>
                                  {product.packsPerBox || '-'}
                                </td>
                              )}
                              {hasPacksPerBox && (
                                <td className={cn("p-1 sm:p-4 font-medium text-[11px] sm:text-sm text-center transition-colors hidden sm:table-cell", isAdded ? "text-blue-400" : "text-slate-400")}>
                                  {hasPrice ? fmt((isUsd && product.packPriceUsd) ? product.packPriceUsd : applyFx(product.packPrice || 0)) : 'N/A'}
                                </td>
                              )}
                            </>
                          )}
                          <td className={cn("p-1 sm:p-4 text-center font-bold text-[11px] sm:text-sm transition-colors", isAdded ? "text-blue-700" : "text-slate-700")}>
                            {hasPrice ? (isRiftBound ? `${currencySymbol}${Math.ceil(effectivePrice)}` : fmt(effectivePrice, isPackMode ? 2 : 0)) : noPrice}
                          </td>
                          {hasPercentColumn && (
                            <td className={cn(
                              "p-1 sm:p-4 text-center font-bold text-[11px] sm:text-sm hidden sm:table-cell",
                              product.percentChange !== undefined && product.percentChange < 0 ? "text-red-600" : product.percentChange !== undefined && product.percentChange > 0 ? "text-green-600" : "text-slate-400"
                            )}>
                              {product.percentChange !== undefined ? `${product.percentChange > 0 ? '+' : ''}${product.percentChange}%` : '-'}
                            </td>
                          )}
                        </>
                      )}
                      <td className="p-1 sm:p-4">
                        <div className="flex items-center justify-center">
                          <Input
                            type="text"
                            inputMode="numeric"
                            placeholder="0"
                            className={cn(
                              "h-10 sm:h-12 w-14 sm:w-24 text-center border-slate-200 rounded-lg focus-visible:ring-blue-500 text-sm sm:text-lg font-bold bg-white shadow-sm transition-all",
                              isAdded && "border-blue-300 ring-2 ring-blue-100 bg-white"
                            )}
                            value={qty === 0 ? "" : qty.toString()}
                            onChange={(e) => handleInputChange(product.id, e.target.value)}
                            data-testid={`input-qty-${product.id}`}
                          />
                        </div>
                      </td>
                      <td className={cn("p-2 sm:p-4 text-center font-bold text-xs sm:text-base transition-colors", isAdded ? "text-blue-700" : "text-slate-900")}>
                        {hasPrice ? `${currencySymbol}${(qty > 0 ? (orderPrice * qty) : 0).toLocaleString()}` : noPrice}
                      </td>
                      <td className="p-1 sm:p-4">
                        {isAdded && (
                          <div className="flex justify-center">
                            <Check className="h-4 w-4 text-blue-600" />
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      );
      })}
    </div>
  );
}
