import { useEffect, useState } from 'react';
import { ArrowRight, Coins, Disc3, PlayCircle, Search, ShoppingBag, Star } from 'lucide-react';
import { AppPage, AuthUser, Lang, StoreProduct } from '../types/steamdrop';
import { ApiError, apiRequest } from '../lib/api';
import { loadProductsFromFirestore, recordStoreOrderInFirestore } from '../lib/firebase';
import { AnimatedNumber, ScrollReveal, StoreCardSkeleton } from '../components/MotionPrimitives';

interface StorePageProps {
  lang?: Lang;
  user: AuthUser;
  onUserUpdated: (user: AuthUser) => void;
  onOpenWheel?: (reason?: string) => void;
  onNavigate?: (page: AppPage) => void;
}

export function StorePage({ lang = 'en', user, onUserUpdated, onOpenWheel, onNavigate }: StorePageProps) {
  const ar = lang === 'ar';
  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [errNotice, setErrNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest<{ products: StoreProduct[] }>('/api/store').catch(() => ({ products: [] as StoreProduct[] })),
      loadProductsFromFirestore().catch(() => []),
    ])
      .then(([srv, cloud]) => {
        if (!active) return;
        const map = new Map<string, StoreProduct>();
        for (const p of srv.products || []) {
          map.set(p.id, p);
        }
        for (const cp of cloud) {
          map.set(cp.id, {
            id: cp.id,
            title: cp.title,
            category: cp.category || 'Item',
            pricePoints: Number(cp.pricePoints) || 0,
            inStock: Boolean(cp.inStock),
            stockCount: Number(cp.stockCount) || 0,
            rating: Number(cp.rating) || 5,
            gradient: cp.gradient || 'from-teal-500/40 via-slate-800 to-violet-900',
            tag: cp.tag || 'ITEM',
            description: cp.description || '',
            imageUrl: cp.imageUrl || '',
          });
        }
        setProducts(Array.from(map.values()));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filtered = products.filter((p) => {
    const term = search.trim().toLowerCase();
    if (!term) return true;
    return (
      p.title.toLowerCase().includes(term) ||
      p.tag.toLowerCase().includes(term) ||
      p.category.toLowerCase().includes(term)
    );
  });

  const redirectToEarn = (needed: number, itemTitle?: string) => {
    const missing = Math.max(1, needed - user.points);
    const msg = itemTitle
      ? ar
        ? `تحتاج ${missing} نقطة إضافية لشراء "${itemTitle}" — شاهد إعلان أو أدر عجلة الحظ هنا!`
        : `You need ${missing} more pt${missing > 1 ? 's' : ''} to buy "${itemTitle}" — earn points here!`
      : ar
      ? 'اجمع النقاط من مشاهدة الإعلانات أو عجلة الحظ هنا!'
      : 'Earn points by watching ads or spinning the Lucky Wheel here!';
    onOpenWheel?.(msg);
  };

  const handleBuy = async (p: StoreProduct) => {
    setNotice(null);
    setErrNotice(null);
    if (user.points < p.pricePoints) {
      redirectToEarn(p.pricePoints, p.title);
      return;
    }
    try {
      const res = await apiRequest<{ ok: boolean; user: AuthUser; product: StoreProduct }>(
        `/api/store/${p.id}/buy`,
        { method: 'POST' }
      );
      onUserUpdated(res.user);
      setProducts((prev) => prev.map((x) => (x.id === p.id ? res.product : x)));
      void recordStoreOrderInFirestore({
        kind: 'store',
        productId: p.id,
        productTitle: p.title,
        pricePoints: p.pricePoints,
        buyerName: res.user.displayName || res.user.username,
      });
      setNotice(
        ar
          ? `تم شراء "${p.title}"! تحقق من الإشعارات.`
          : `Redeemed "${p.title}"! Check Notifications.`
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      const msg = err instanceof Error ? err.message : 'Purchase failed.';
      if (/not enough points|insufficient/i.test(msg)) {
        redirectToEarn(p.pricePoints, p.title);
        return;
      }
      setErrNotice(msg);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5 px-3.5 pb-6 pt-4 sm:px-6 sm:pt-6 lg:max-w-6xl xl:max-w-7xl">
      <div className="sd-fade-up flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#14C8A5]/22 to-[#8B5CF6]/20 text-[#14C8A5] ring-1 ring-[#14C8A5]/35">
            <ShoppingBag className="h-6 w-6" />
          </span>
          <div>
            <h1 className="font-display text-2xl font-extrabold text-slate-900 dark:text-white">
              {ar ? 'المتجر' : 'Store'}
            </h1>
            <button
              type="button"
              onClick={() => redirectToEarn(0)}
              className="text-xs font-semibold text-slate-500 transition-colors hover:text-[#14C8A5]"
            >
              <span className="font-mono font-extrabold text-[#0D9488] dark:text-[#45E6C6]">
                <AnimatedNumber value={user.points} /> pts
              </span>{' '}
              {ar ? 'متاحة — اضغط للحصول على نقاط مجانية' : 'available — tap for free points'}
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => redirectToEarn(0)}
          className="sd-press inline-flex items-center gap-2 rounded-xl border border-[#F5B731]/45 bg-[#F5B731]/14 px-4 py-2.5 text-xs font-extrabold text-amber-600 hover:bg-[#F5B731]/22 dark:text-[#FFD166]"
        >
          <Coins className="h-4 w-4" />
          <span>{ar ? 'نقاط مجانية' : 'Free Points'}</span>
        </button>
      </div>

      {/* Unified Earn Points CTA */}
      <button
        type="button"
        onClick={() => redirectToEarn(0)}
        className="sd-fade-up sd-press sd-glass-teal flex w-full flex-wrap items-center justify-between gap-4 rounded-2xl p-4 text-start hover:border-[#14C8A5]/65 sm:p-5"
      >
        <div className="flex items-center gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#14C8A5]/20 ring-1 ring-[#14C8A5]/35">
            <Coins className="h-5 w-5 text-[#F5B731]" />
          </div>
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#0D9488] dark:text-[#5CF2D6]">
              {ar ? 'شاهد إعلان + عجلة الحظ' : 'Watch Ads + Lucky Wheel'}
            </p>
            <h2 className="mt-0.5 font-display text-base font-extrabold text-slate-900 dark:text-white sm:text-lg">
              {ar ? 'قسم نقاط مجانية' : 'Free Points Hub'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
              {ar
                ? 'ينقصك نقاط؟ شاهد إعلاناً أو أدر عجلة الحظ في مكان واحد.'
                : 'Need more points? Watch rewarded ads and spin the Lucky Wheel in one place.'}
            </p>
          </div>
        </div>
        <div className="sd-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold">
          <PlayCircle className="h-4 w-4" />
          <Disc3 className="h-4 w-4" />
          <span>{ar ? 'ادخل نقاط مجانية' : 'Open Free Points'}</span>
        </div>
      </button>

      {products.length > 0 && (
        <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-sm focus-within:border-[#14C8A5] dark:border-[#A78BFA]/20 dark:bg-[#0F1624]">
          <Search className="h-4 w-4 shrink-0 text-[#14C8A5]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={ar ? 'ابحث في المتجر...' : 'Search products...'}
            className="min-w-0 w-full bg-transparent text-sm outline-none"
          />
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-[#14C8A5]/40 bg-[#14C8A5]/10 px-4 py-2.5 text-xs font-bold text-[#0D9488] dark:text-[#45E6C6]">
          {notice}
        </div>
      )}
      {errNotice && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs font-bold text-red-400">
          {errNotice}
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <StoreCardSkeleton key={n} />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <ScrollReveal>
          <div className="sd-surface rounded-2xl px-6 py-10 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#8B5CF6]/20 to-[#14C8A5]/18 text-[#A78BFA] ring-1 ring-[#A78BFA]/35">
              <ShoppingBag className="h-7 w-7" strokeWidth={1.9} />
            </div>
            <h2 className="mt-4 font-display text-lg font-extrabold text-slate-900 dark:text-white">
              {products.length === 0
                ? ar
                  ? 'المتجر فارغ حالياً'
                  : 'Store is Empty Right Now'
                : ar
                ? 'لا توجد منتجات مطابقة'
                : 'No Matching Products'}
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
              {products.length === 0
                ? ar
                  ? 'سيتم إضافة مكافآت ومنتجات جديدة قريباً. اجمع نقاطك الآن لتكون جاهزاً فور توفرها!'
                  : 'New digital rewards will be added soon. Collect points now so you are ready when they drop!'
                : ar
                ? 'جرّب كلمة بحث مختلفة أو اعرض جميع المنتجات.'
                : 'Try a different keyword or clear the search.'}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              {search.trim() ? (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="sd-btn-secondary inline-flex h-10 items-center gap-2 rounded-xl px-5 text-sm font-bold"
                >
                  {ar ? 'مسح البحث' : 'Clear Search'}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => redirectToEarn(0)}
                    className="sd-btn-primary sd-sheen inline-flex h-10 items-center gap-2 rounded-xl px-5 text-sm font-extrabold"
                  >
                    <Coins className="h-4 w-4" />
                    <span>{ar ? 'نقاط مجانية الآن' : 'Get Free Points'}</span>
                  </button>
                  {onNavigate && (
                    <button
                      type="button"
                      onClick={() => onNavigate('browse')}
                      className="sd-btn-secondary inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-sm font-bold"
                    >
                      <span>{ar ? 'تصفح الحسابات' : 'Explore Accounts'}</span>
                      <ArrowRight className="h-4 w-4 rtl:rotate-180" />
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </ScrollReveal>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((p, idx) => {
            const notEnough = user.points < p.pricePoints;
            return (
              <div
                key={p.id}
                style={{ animationDelay: `${idx * 45}ms` }}
                className="sd-fade-up sd-card-lift sd-surface flex flex-col overflow-hidden rounded-2xl"
              >
                <div className={`relative flex h-36 items-center justify-center overflow-hidden bg-gradient-to-br ${p.gradient}`}>
                  {p.imageUrl && (
                    <>
                      <img
                        src={p.imageUrl}
                        alt={p.title}
                        className="absolute inset-0 h-full w-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/35 to-black/20" />
                    </>
                  )}
                  <span className="relative z-10 font-display text-2xl font-black tracking-wider text-white/95 drop-shadow">
                    {p.tag}
                  </span>
                  {!p.inStock && (
                    <div className="absolute inset-x-0 bottom-0 z-10 bg-black/75 py-2 text-center text-xs font-extrabold tracking-widest text-white">
                      {ar ? 'نفذت الكمية' : 'OUT OF STOCK'}
                    </div>
                  )}
                </div>
                <div className="flex flex-1 flex-col p-4">
                  <h2 className="line-clamp-2 font-display text-base font-bold text-slate-900 dark:text-white">
                    {p.title}
                  </h2>
                  <button
                    type="button"
                    onClick={() => (notEnough ? redirectToEarn(p.pricePoints, p.title) : undefined)}
                    className={`mt-1 w-fit font-mono text-sm font-extrabold ${
                      notEnough ? 'text-amber-500 hover:underline dark:text-[#F5B731]' : 'text-[#0D9488] dark:text-[#45E6C6]'
                    }`}
                  >
                    {p.pricePoints} pts
                  </button>
                  <p className={`mt-1 text-xs font-semibold ${p.inStock ? 'text-emerald-500 dark:text-emerald-400' : 'text-red-400'}`}>
                    {p.inStock
                      ? ar
                        ? `${p.stockCount} متوفر`
                        : `${p.stockCount} in stock`
                      : ar
                      ? 'نفذت الكمية'
                      : 'Out of stock'}
                  </p>
                  <div className="mt-1.5 flex items-center gap-0.5 text-[#F5B731]">
                    {[1, 2, 3, 4, 5].map((i) => (
                      <Star key={i} className={`h-3.5 w-3.5 ${i <= Math.round(p.rating) ? 'fill-current' : 'text-slate-400/50 dark:text-slate-600'}`} />
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={!p.inStock}
                    onClick={() => handleBuy(p)}
                    className={`sd-press mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-extrabold disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400 ${
                      p.inStock && notEnough
                        ? 'bg-[#F5B731] text-[#0B1120] hover:bg-amber-300'
                        : 'sd-btn-primary'
                    }`}
                  >
                    {!p.inStock ? (
                      ar ? 'غير متوفر' : 'Out of Stock'
                    ) : notEnough ? (
                      <>
                        <Coins className="h-3.5 w-3.5" />
                        {ar ? 'نقاط مجانية للشراء' : 'Free Points to Buy'}
                      </>
                    ) : ar ? (
                      'شراء بالنقاط'
                    ) : (
                      'Redeem with Points'
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
