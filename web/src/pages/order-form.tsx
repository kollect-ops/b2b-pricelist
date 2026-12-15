import { useState, useEffect, useRef } from "react";
import { ProductList, type Product } from "@/components/product-list";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Send, ArrowLeft, CheckCircle2, ChevronDown, Loader2, ArrowUp } from "lucide-react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import kollectLogo from "@/assets/kollect-logo.png";
import { Turnstile } from "@/components/turnstile";
import { PriceListLink } from "@/components/pricelist-link";
import { effectivePrice, isPriceOnRequest } from "@shared/pricing";
import type { ConfigResponse, Currency, OrderResponse } from "@shared/model";

const BRANDS = ["Pokemon", "One Piece", "Pop Mart", "Re-Ment", "Riftbound", "Yu-Gi-Oh"] as const;

async function fetchBrandProducts(brand: string) {
  const res = await fetch(`/api/products?brand=${encodeURIComponent(brand)}`);
  if (!res.ok) throw new Error("Failed to fetch products");
  return res.json();
}

export default function OrderForm() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  
  const [cart, setCart] = useState<Record<string, number>>({});
  const [isConfirming, setIsConfirming] = useState(false);
  const [isOrdered, setIsOrdered] = useState(false);
  const [selectedBrand, setSelectedBrand] = useState<string>("Pokemon");
  const [selectedLanguage, setSelectedLanguage] = useState("JP");
  const [selectedProductType, setSelectedProductType] = useState("Booster Box");
  const [selectedCurrency, setSelectedCurrency] = useState("CAD");
  const [companyName, setCompanyName] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const productTableRef = useRef<HTMLDivElement>(null);
  const [showScrollTop, setShowScrollTop] = useState(false);

  // Default currency (USD outside Canada and on USD hosts) and the bot-check key come from the server.
  const { data: config } = useQuery<ConfigResponse>({
    queryKey: ["/api/config"],
    queryFn: () => fetch("/api/config").then(r => r.json()),
    staleTime: Infinity,
  });
  const currencyTouchedRef = useRef(false);
  useEffect(() => {
    if (config?.defaultCurrency && !currencyTouchedRef.current) setSelectedCurrency(config.defaultCurrency);
  }, [config?.defaultCurrency]);

  // One key per order attempt: a double click or a retry after a network error never makes two orders.
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [orderResult, setOrderResult] = useState<OrderResponse | null>(null);

  useEffect(() => {
    const handleScroll = () => {
      setShowScrollTop(window.scrollY > 500);
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [selectedBrand]);

  useEffect(() => {
    if (isConfirming) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [isConfirming]);

  const { data: brandData, isLoading: productsLoading } = useQuery({
    queryKey: ["/api/products", selectedBrand],
    queryFn: () => fetchBrandProducts(selectedBrand),
    retry: 3,
    retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 10000),
    staleTime: 5 * 60 * 1000,
  });

  const tabTimestamps: Record<string, string> = brandData?.tabTimestamps || {};

  // The catalog refreshes on the server every 5 minutes; this only re-reads it.
  const handleRefresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["/api/products", selectedBrand] });
  };

  const products: Product[] = brandData?.products || [];

  const allProductsRef = useRef<Map<string, Product>>(new Map());
  useEffect(() => {
    products.forEach(p => allProductsRef.current.set(p.id, p));
  }, [products]);

  const prefetchedRef = useRef(false);
  useEffect(() => {
    if (!brandData || prefetchedRef.current) return;
    prefetchedRef.current = true;
    const otherBrands = BRANDS.filter(b => b !== selectedBrand);
    otherBrands.forEach((brand, i) => {
      setTimeout(() => {
        queryClient.prefetchQuery({
          queryKey: ["/api/products", brand],
          queryFn: async () => {
            const data = await fetchBrandProducts(brand);
            if (data.products) {
              data.products.forEach((p: Product) => allProductsRef.current.set(p.id, p));
            }
            return data;
          },
          staleTime: 5 * 60 * 1000,
        });
      }, (i + 1) * 500);
    });
  }, [brandData]);

  const submitOrderMutation = useMutation({
    mutationFn: async (orderData: unknown): Promise<OrderResponse> => {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(orderData)
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Failed to submit order. Please try again.");
      return body;
    },
    onSuccess: (result) => {
      setOrderResult(result);
      setIsOrdered(true);
      toast({
        title: "Order Sent!",
        description: `Order ${result.orderId} has been sent to our team.`,
      });
    },
    onError: (err: Error) => {
      toast({
        title: "Error",
        description: err.message,
        variant: "destructive"
      });
    }
  });

  

  const handleQtyChange = (id: string, qty: number) => {
    setCart((prev) => {
      const next = { ...prev };
      if (qty <= 0) {
        delete next[id];
      } else {
        next[id] = qty;
      }
      return next;
    });
  };

  const cartItems = Object.entries(cart)
    .map(([id, qty]) => {
      const product = products.find((p) => p.id === id) || allProductsRef.current.get(id);
      return product ? { ...product, qty } : null;
    })
    .filter((item): item is Product & { qty: number } => item !== null);

  const totalQty = cartItems.reduce((acc, item) => acc + item.qty, 0);
  const fxRates = useQuery<Record<string, number>>({
    queryKey: ["/api/fx-rates"],
    queryFn: () => fetch("/api/fx-rates").then(r => r.json()),
    staleTime: 5 * 60 * 1000,
  }).data || {};

  const currencySymbol = selectedCurrency === 'GBP' ? '£' : selectedCurrency === 'EUR' ? '€' : '$';

  // Same rule the server charges (shared/pricing.ts).
  const getEffectivePrice = (item: Product) => effectivePrice({ ...item, tab: item.tab || '' }, selectedCurrency, fxRates);
  const isAsk = (item: Product) => isPriceOnRequest({ ...item, tab: item.tab || '' }, selectedCurrency, fxRates);
  // "Ask" products have no price (0), so they add nothing here; Kollect quotes them after the order.
  const totalAmount = cartItems.reduce((acc, item) => acc + (getEffectivePrice(item) * item.qty), 0);
  const askCount = cartItems.filter(isAsk).length;
  const askNote = askCount > 0
    ? `${askCount} ${askCount === 1 ? 'item is' : 'items are'} price on request and not in the total. We will confirm ${askCount === 1 ? 'its price' : 'their prices'} with you.`
    : null;

  const langMap: Record<string, string> = {
    "JP": "Japanese",
    "EN": "English",
    "KO": "Korean",
    "CN": "Chinese",
  };

  const reverseLangMap: Record<string, string> = {
    "Japanese": "JP",
    "English": "EN",
    "Korean": "KO",
    "Chinese": "CN",
    "CN": "CN",
    "CH": "CN",
  };

  const brandProducts = products.filter(p => p.brand === selectedBrand);

  const brandProductTypes = (() => {
    const tabs = Array.from(new Set(brandProducts.map(p => p.tab || '')));
    const hasPackTabs = tabs.some(t => t.toLowerCase().includes('pack'));
    const hasBoxTabs = tabs.some(t => !t.toLowerCase().includes('pack'));
    const hasBoosterData = brandProducts.some(p => p.packPrice && p.upcBox && p.upcPack);
    const types: string[] = [];
    if (hasBoxTabs) types.push("Booster Box");
    return types;
  })();

  const productTypeFilteredProducts = brandProducts.filter(p => {
    const tabLower = (p.tab || '').toLowerCase();
    const hasPackTab = brandProducts.some(bp => (bp.tab || '').toLowerCase().includes('pack'));
    if (!hasPackTab) return true;
    return !tabLower.includes('pack');
  });

  const brandLanguages = (() => {
    if (selectedBrand === 'Re-Ment' || selectedBrand === 'Pop Mart' || selectedBrand === 'Riftbound' || selectedBrand === 'Yu-Gi-Oh') return [];
    const langOrder = ["JP", "KO", "CN", "EN"];
    const validLangCodes = ["JP", "KO", "CN", "EN"];
    const langs = Array.from(new Set(brandProducts.map(p => reverseLangMap[p.language] || p.language))).filter(l => {
      if (!l || l === "N/A") return false;
      if (!validLangCodes.includes(l)) return false;
      if (selectedBrand === 'Pokemon' && l === 'EN') return false;
      if (selectedBrand === 'One Piece' && l !== 'JP' && l !== 'KO') return false;
      return true;
    });
    langs.sort((a, b) => {
      const ai = langOrder.indexOf(a);
      const bi = langOrder.indexOf(b);
      return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
    });
    return langs;
  })();

  const prevBrandRef = useRef(selectedBrand);
  const typeResetByBrandRef = useRef(false);
  useEffect(() => {
    const brandChanged = prevBrandRef.current !== selectedBrand;
    prevBrandRef.current = selectedBrand;

    if (brandChanged) {
      typeResetByBrandRef.current = true;
      setSelectedProductType("Booster Box");
    }
  }, [selectedBrand]);

  const noAllBrands = ["Pokemon", "One Piece"];

  useEffect(() => {
    if (brandLanguages.length === 0) return;
    const isAllInvalid = noAllBrands.includes(selectedBrand) && selectedLanguage === "All";
    if (!brandLanguages.includes(selectedLanguage) || isAllInvalid) {
      setSelectedLanguage(brandLanguages[0] || "All");
    }
  }, [selectedBrand, selectedProductType, brandLanguages.join(",")]);

  const prevBrandForLangRef = useRef(selectedBrand);
  const prevProductTypeRef = useRef(selectedProductType);
  useEffect(() => {
    const brandChanged = prevBrandForLangRef.current !== selectedBrand;
    const typeChanged = prevProductTypeRef.current !== selectedProductType;
    prevBrandForLangRef.current = selectedBrand;
    prevProductTypeRef.current = selectedProductType;

    if (brandChanged || typeChanged) {
      typeResetByBrandRef.current = false;
      if (selectedBrand === "Pokemon") {
        setSelectedLanguage("JP");
      } else if (selectedBrand === "One Piece") {
        setSelectedLanguage("JP");
      } else {
        setSelectedLanguage("All");
      }
    }
  }, [selectedBrand, selectedProductType]);


  const filteredProducts = productTypeFilteredProducts.filter(p => {
    if (selectedBrand === 'Pokemon') {
      const tabLower = (p.tab || '').toLowerCase();
      if (tabLower.includes('english') && (tabLower.includes('booster') || tabLower.includes('pack'))) return false;
      if (p.language === 'English' && (p.category?.toLowerCase().includes('booster') || p.category?.toLowerCase().includes('pack'))) return false;
    }
    if (brandLanguages.length === 0) return true;
    if (selectedLanguage === "All") return true;
    const fullLang = langMap[selectedLanguage];
    const normalizedPLang = reverseLangMap[p.language] || p.language;
    return p.language === fullLang || p.language === selectedLanguage || normalizedPLang === selectedLanguage;
  }).filter(p => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (p.setName || '').toLowerCase().includes(q) || (p.category || '').toLowerCase().includes(q);
  });

  const handleSubmitRequest = () => {
    if (totalQty === 0) {
      toast({ title: "Order empty", description: "Please add items to your order first.", variant: "destructive" });
      return;
    }
    setIsConfirming(true);
  };

  const handleFinalSubmit = () => {
    if (!companyName.trim()) {
      toast({
        title: "Company/Store Name Required",
        description: "Please enter your company or store name to submit the order.",
        variant: "destructive",
      });
      return;
    }
    if (config?.turnstileSiteKey && !turnstileToken) {
      toast({ title: "One more step", description: "Please complete the check above the Submit button.", variant: "destructive" });
      return;
    }
    // Only product ids and quantities are sent: the server sets the prices.
    submitOrderMutation.mutate({
      idempotencyKey,
      companyName: companyName.trim(),
      currency: selectedCurrency as Currency,
      items: cartItems.map(item => ({ productId: item.id, brand: item.brand, quantity: item.qty })),
      turnstileToken: turnstileToken ?? undefined,
    });
  };

  if (isOrdered) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <motion.div 
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          className="max-w-md w-full text-center space-y-6 p-8 bg-white rounded-2xl shadow-xl border"
        >
          <div className="flex justify-center">
            <CheckCircle2 className="h-20 w-20 text-green-500" />
          </div>
          <h1 className="text-3xl font-bold">Order Confirmed!</h1>
          <p className="text-muted-foreground">
            Thank you for your order. Our team has received it and will be in touch.
          </p>
          {!!orderResult?.priceOnRequestItems && (
            <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3">
              {orderResult.priceOnRequestItems === 1 ? '1 item in your order is' : `${orderResult.priceOnRequestItems} items in your order are`} price on request. We will check with our suppliers and confirm the price with you.
            </p>
          )}
          {orderResult && (
            <p className="text-sm text-slate-500">Order number <span className="font-mono font-bold text-slate-700">{orderResult.orderId}</span></p>
          )}
          <Button size="lg" className="w-full" onClick={() => {
            setCart({});
            setIsOrdered(false);
            setIsConfirming(false);
            setOrderResult(null);
            setTurnstileToken(null);
            setIdempotencyKey(crypto.randomUUID());
          }}>
            Create New Order
          </Button>
        </motion.div>
      </div>
    );
  }

  if (isConfirming) {
    return (
      <div className="min-h-screen bg-background pb-12">
        <header className="bg-white border-b sticky top-0 z-30 shadow-sm">
          <div className="container mx-auto px-4 py-4 max-w-5xl flex items-center justify-between">
            <Button variant="ghost" onClick={() => setIsConfirming(false)} className="gap-2">
              <ArrowLeft className="h-4 w-4" /> Back to Form
            </Button>
            <h1 className="text-xl font-bold text-right">Review Your Order</h1>
          </div>
        </header>

        <main className="container mx-auto px-4 py-8 max-w-4xl space-y-8">
          <div className="bg-white rounded-2xl shadow-lg border overflow-hidden">
            <div className="p-6 border-b bg-muted/20">
              <h2 className="text-lg font-bold">Order Details</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-xs uppercase text-muted-foreground font-bold">
                  <tr>
                    <th className="px-3 sm:px-6 py-4 text-left w-[40%] sm:w-auto">PRODUCT</th>
                    <th className="px-6 py-4 text-left hidden md:table-cell">CATEGORY</th>
                    <th className="px-1 sm:px-6 py-4 text-center w-[10%] sm:w-auto">LANG</th>
                    <th className="px-1 sm:px-6 py-4 text-center w-[12%] sm:w-auto">{currencySymbol}/CASE</th>
                    <th className="px-1 sm:px-6 py-4 text-center w-[10%] sm:w-auto">CASES</th>
                    <th className="px-1 sm:px-6 py-4 text-right w-[13%] sm:w-auto">TOTAL</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {cartItems.map(item => (
                    <tr key={item.id} className={cn("hover:bg-muted/10", isAsk(item) && "bg-amber-50/60")} data-testid={`row-order-item-${item.id}`}>
                      <td className="px-3 sm:px-6 py-4 text-xs sm:text-sm">
                        <div className="font-bold text-slate-700">{item.setName}</div>
                        {item.upcBox && <div className="text-[10px] text-slate-400 font-mono mt-0.5">UPC: {item.upcBox}</div>}
                      </td>
                      <td className="px-6 py-4 text-slate-500 hidden md:table-cell">{(() => {
                        const isChinese = (item.tab || '').toLowerCase().includes('chinese');
                        const isCasePriced = isChinese && !!item.casePrice;
                        let cat = item.category === 'Booster Pack' ? 'Booster Packs' : item.category;
                        if (isCasePriced && !cat.toLowerCase().includes('case')) cat += ' (Case)';
                        return cat;
                      })()}</td>
                      <td className="px-1 sm:px-6 py-4 text-center font-bold text-slate-700 text-xs sm:text-sm">
                        {item.language === "Japanese" ? "JP" : item.language === "English" ? "EN" : item.language === "Korean" ? "KO" : item.language}
                      </td>
                      <td className="px-1 sm:px-6 py-4 text-center font-medium text-slate-600 text-xs sm:text-sm">{isAsk(item) ? <span className="font-bold text-amber-700">Ask</span> : <>{currencySymbol}{getEffectivePrice(item).toLocaleString()}</>}</td>
                      <td className="px-1 sm:px-6 py-4 text-center font-bold text-slate-700">{item.qty}</td>
                      <td className="px-1 sm:px-6 py-4 text-right font-bold text-slate-900 text-xs sm:text-sm">{isAsk(item) ? <span className="font-bold text-amber-700 whitespace-nowrap">Price on request</span> : <>{currencySymbol}{(getEffectivePrice(item) * item.qty).toLocaleString()}</>}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-muted/30 font-bold border-t-2">
                  <tr>
                    <td colSpan={3} className="px-3 sm:px-6 py-6 sm:py-8 text-right text-base sm:text-xl md:hidden">Total:</td>
                    <td colSpan={4} className="px-6 py-8 text-right text-xl hidden md:table-cell">Order Total:</td>
                    <td className="px-2 sm:px-6 py-6 sm:py-8 text-center text-base sm:text-xl">{totalQty}</td>
                    <td className="px-3 sm:px-6 py-6 sm:py-8 text-right text-xl sm:text-3xl text-blue-700 font-bold">
                      {currencySymbol}{totalAmount.toLocaleString()}
                      {askCount > 0 && <div className="text-xs sm:text-sm font-medium text-amber-700 mt-1">+ {askCount} price on request</div>}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
            {askNote && (
              <p className="border-t border-amber-200 bg-amber-50 px-6 py-3 text-sm font-medium text-amber-900" data-testid="text-ask-note">{askNote}</p>
            )}
          </div>
          
          <div className="flex flex-col gap-4 max-w-md mx-auto">
            <div className="space-y-2">
              <label htmlFor="company-name" className="text-sm font-bold text-slate-700">
                Company/Store Name <span className="text-red-500">*</span>
              </label>
              <input
                id="company-name"
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="Enter your company or store name"
                className="w-full px-4 py-3 rounded-xl border-2 border-slate-200 focus:border-blue-500 focus:outline-none text-sm font-medium text-slate-700 placeholder:text-slate-400"
                data-testid="input-company-name"
              />
            </div>
            <p className="text-center text-sm text-muted-foreground">
              By confirming, your order request will be sent to our team.
            </p>
            {config?.turnstileSiteKey && <Turnstile siteKey={config.turnstileSiteKey} onToken={setTurnstileToken} />}
            <Button 
              size="lg" 
              className="w-full text-base shadow-xl hover:scale-[1.02] transition-transform py-8" 
              onClick={handleFinalSubmit}
              disabled={submitOrderMutation.isPending || !companyName.trim()}
              data-testid="button-confirm-order"
            >
              {submitOrderMutation.isPending && (
                <Loader2 className="h-5 w-5 animate-spin" />
              )}
              SUBMIT ORDER
            </Button>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="fixed top-0 left-0 right-0 z-40 bg-white shadow-md border-b">
        <div className="container mx-auto px-4 max-w-7xl">
          <div className="pt-6 pb-4">
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-4 sm:gap-6">
                  <img src={kollectLogo} alt="Kollect Logo" className="h-[110px] sm:h-[132px] w-auto shrink-0" />
                  <div className="space-y-1 min-w-0 hidden sm:block">
                    <div className="flex items-center gap-2">
                      <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight truncate">PRICE LIST</h1>
                      <PriceListLink turnstileSiteKey={config?.turnstileSiteKey ?? null} />
                    </div>
                    <p className="text-blue-600 font-medium text-sm">
                      Today is {new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
                    </p>
                  </div>
                </div>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="outline"
                      className="h-14 px-4 text-sm font-bold border-2 border-slate-200 bg-white hover:bg-slate-50 gap-1"
                      data-testid="dropdown-currency-select"
                    >
                      <span className="text-slate-600">{selectedCurrency}</span>
                      <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-28 p-1 rounded-xl border-2 border-slate-100 shadow-xl z-50">
                    {["CAD", "USD", "GBP", "EUR"].map((cur) => (
                      <DropdownMenuItem
                        key={cur}
                        onClick={() => { currencyTouchedRef.current = true; setSelectedCurrency(cur); }}
                        className={cn(
                          "flex items-center gap-2 p-2.5 rounded-lg font-bold transition-colors cursor-pointer",
                          selectedCurrency === cur ? "bg-blue-50 text-blue-700" : "text-slate-500 hover:bg-slate-50"
                        )}
                        data-testid={`menu-item-currency-${cur.toLowerCase()}`}
                      >
                        {cur}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>

              <div className="flex items-center gap-4">
                <div className="flex-1 min-w-0">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="outline"
                        size="lg"
                        className="w-full max-w-[350px] h-14 pl-[50px] pr-4 sm:pr-6 gap-3 rounded-xl border-2 border-slate-400 font-bold text-slate-700 hover:bg-slate-50 transition-all justify-between"
                        data-testid="dropdown-brand-select"
                      >
                        <span className="truncate text-lg">{selectedBrand}</span>
                        <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="w-56 p-2 rounded-xl border-2 border-slate-100 shadow-xl z-50">
                      {BRANDS.map((brand) => (
                        <DropdownMenuItem
                          key={brand}
                          onClick={() => { setSelectedBrand(brand); setSearchQuery(""); }}
                          className={cn(
                            "flex items-center gap-3 p-3 rounded-lg font-bold transition-colors cursor-pointer",
                            selectedBrand === brand ? "bg-blue-50 text-blue-700" : "text-slate-500 hover:bg-slate-50"
                          )}
                          data-testid={`menu-item-brand-${brand.toLowerCase().replace(/\s/g, '-')}`}
                        >
                          {brand}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                <div className="shrink-0 flex items-center gap-2">
                  <Button
                    size="lg"
                    className="w-[150px] h-14 px-5 text-sm font-bold shadow-blue-500/20 shadow-lg hover:shadow-xl transition-all"
                    onClick={handleSubmitRequest}
                    data-testid="button-place-order"
                  >
                    SUBMIT ORDER
                  </Button>
                </div>
              </div>

              {(
                <div className="flex flex-wrap items-center gap-2">
                  {brandProductTypes.length > 1 && (
                    <div className="flex items-center gap-2 flex-wrap">
                      {brandProductTypes.map((type) => (
                        <button
                          key={type}
                          onClick={() => setSelectedProductType(type)}
                          className={cn(
                            "px-4 py-1.5 rounded-full text-sm font-bold border-2 transition-all cursor-pointer",
                            selectedProductType === type
                              ? "bg-green-600 text-white border-green-600"
                              : "bg-white text-slate-500 border-slate-200 hover:border-slate-400"
                          )}
                          data-testid={`tag-type-${type.toLowerCase().replace(/\s/g, '-')}`}
                        >
                          {type}
                        </button>
                      ))}
                    </div>
                  )}
                  {brandLanguages.length >= 1 && (
                    <>
                      {brandProductTypes.length > 1 && <div className="hidden sm:block w-px h-6 bg-slate-300 mx-1" />}
                      <div className="flex items-center gap-2 flex-wrap">
                        {(selectedBrand === "Pokemon" || selectedBrand === "One Piece" ? brandLanguages : ["All", ...brandLanguages]).map((lang) => (
                          <button
                            key={lang}
                            onClick={() => setSelectedLanguage(lang)}
                            className={cn(
                              "px-4 py-1.5 rounded-full text-sm font-bold border-2 transition-all cursor-pointer",
                              selectedLanguage === lang
                                ? "bg-blue-600 text-white border-blue-600"
                                : "bg-white text-slate-500 border-slate-200 hover:border-slate-400"
                            )}
                            data-testid={`tag-lang-${lang.toLowerCase()}`}
                          >
                            {lang}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                  {true && (
                    <>
                      <div className="hidden sm:block w-px h-6 bg-slate-300 mx-1" />
                      <div className="relative flex items-center">
                        <svg className="absolute left-2.5 text-slate-400 pointer-events-none" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={e => setSearchQuery(e.target.value)}
                          placeholder="Search products..."
                          data-testid="input-product-search"
                          className="pl-8 pr-3 py-1.5 text-sm border-2 border-slate-200 rounded-full bg-white text-slate-700 placeholder-slate-400 focus:outline-none focus:border-blue-400 transition-colors w-44"
                        />
                        {searchQuery && (
                          <button
                            onClick={() => setSearchQuery("")}
                            className="absolute right-2.5 text-slate-400 hover:text-slate-600"
                          >
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center justify-end py-2 border-t border-slate-100 bg-yellow-50 gap-4 mt-2 -ml-4 -mr-4 pl-4 pr-4 w-[calc(100%+2rem)]">
            <h2 className="text-xl sm:text-2xl font-bold text-slate-800 whitespace-nowrap">Total:</h2>

            <div className="flex items-center gap-4 sm:gap-8">
              <div className="flex items-center gap-2 sm:gap-3">
                <span className="text-slate-400 font-bold uppercase text-[10px] sm:text-xs tracking-wider">Qty</span>
                <span className="bg-white border-2 border-slate-100 px-3 sm:px-4 py-2 sm:py-1.5 rounded-xl font-bold text-lg sm:text-xl min-w-[50px] sm:min-w-[60px] text-center shadow-sm text-blue-700" data-testid="text-total-qty">
                  {totalQty}
                </span>
              </div>

              <div className="flex items-center gap-2 sm:gap-3">
                <span className="text-slate-400 font-bold uppercase text-[10px] sm:text-xs tracking-wider">Amount</span>
                <span className="bg-white border-2 border-slate-100 px-3 sm:px-4 py-2 sm:py-1.5 rounded-xl font-bold text-lg sm:text-xl min-w-[100px] sm:min-w-[120px] text-center shadow-sm text-blue-700 font-mono" data-testid="text-total-amount">
                  ${totalAmount.toLocaleString()}
                </span>
                {askCount > 0 && (
                  <span className="text-xs sm:text-sm font-bold text-amber-700 whitespace-nowrap" title="Kollect will confirm these prices after you order" data-testid="text-total-ask">
                    + {askCount} Ask
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      <main className="container mx-auto px-4 pt-[380px] sm:pt-[360px] pb-12 max-w-7xl">
        <div ref={productTableRef} className="space-y-6">
          {productsLoading ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
              <span className="ml-3 text-slate-500">Loading products...</span>
            </div>
          ) : (
            <div className="mt-[13px] sm:mt-[53px]">
              <ProductList 
                products={filteredProducts} 
                cart={cart}
                onQtyChange={handleQtyChange}
                tabTimestamps={tabTimestamps}
                selectedProductType={selectedProductType}
                currency={selectedCurrency}
                selectedLanguage={selectedLanguage}
                onRefresh={handleRefresh}
                fxRates={fxRates}
              />
            </div>
          )}
        </div>
      </main>

      {showScrollTop && (
        <button
          onClick={scrollToTop}
          className="fixed bottom-6 right-6 z-50 bg-blue-600 hover:bg-blue-700 text-white p-3 rounded-full shadow-lg transition-all"
          aria-label="Scroll to top"
          data-testid="button-scroll-top"
        >
          <ArrowUp className="h-6 w-6" />
        </button>
      )}
    </div>
  );
}
