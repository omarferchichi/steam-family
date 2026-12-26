import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Plus,
  ShieldCheck,
  Megaphone,
  AlertTriangle,
  Crown,
  ArrowRight,
  Disc3,
  X,
  Sparkles,
  Users,
  ShoppingBag,
  User,
} from 'lucide-react';
import { AppPage, AuthUser, DropItem, Lang } from '../types/steamdrop';
import { TRANSLATIONS } from '../i18n/translations';
import { DropCard } from '../components/DropCard';
import { isOwnerEmail, type CloudAppConfig } from '../lib/firebase';
import { ProfileBadgeIcon, ProfileBanner, UserAvatar, getNameTextClass, getNameTextStyle } from '../lib/nameStyles';
import { GamingTile } from '../components/GamingTile';
import { Pagination } from '../components/Pagination';
import { OKX_PROMO_STORAGE_KEY, SiteNewsCard, SiteNewsModal } from '../components/SiteNewsPromo';
import { AnimatedNumber, DropCardSkeleton, ScrollReveal } from '../components/MotionPrimitives';

const DROPS_PER_PAGE = 12;

interface HomePageProps {
  mode?: 'home' | 'browse';
  initialQuery?: string;
  user: AuthUser;
  drops: DropItem[];
  lang: Lang;
  totalMembers: number;
  loading: boolean;
  announcement?: string;
  announcementImageUrl?: string;
  maintenanceMode?: boolean;
  promoConfig?: Partial<CloudAppConfig>;
  onSearch?: (q: string, filter: 'all' | 'free' | 'points' | 'vip') => void;
  onOpenDrop: (id: string) => void;
  onOpenProfile?: (userId: string) => void;
  onToggleLike?: (drop: DropItem) => void;
  onNavigate: (page: AppPage) => void;
}

export function HomePage({
  mode = 'home',
  initialQuery = '',
  user,
  drops,
  lang,
  totalMembers,
  loading,
  announcement,
  announcementImageUrl,
  maintenanceMode,
  promoConfig,
  onOpenDrop,
  onOpenProfile,
  onToggleLike,
  onNavigate,
}: HomePageProps) {
  const t = TRANSLATIONS[lang];
  const ar = lang === 'ar';
  const [query, setQuery] = useState(initialQuery);
  const [activeQuery, setActiveQuery] = useState(initialQuery.trim());
  const [filter, setFilter] = useState<'all' | 'free' | 'points' | 'vip'>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [promoOpen, setPromoOpen] = useState(false);
  const resultsRef = useRef<HTMLElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const isBrowse = mode === 'browse';

  const promoEnabled = promoConfig?.promoEnabled !== false;
  const promoShowPopup = promoConfig?.promoShowPopup !== false;

  useEffect(() => {
    if (isBrowse || !promoEnabled || !promoShowPopup) return;
    try {
      if (window.sessionStorage.getItem(OKX_PROMO_STORAGE_KEY) === '1') return;
    } catch {
      // ignore storage errors
    }
    const timer = window.setTimeout(() => {
      setPromoOpen(true);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [isBrowse, promoEnabled, promoShowPopup]);

  const handleClosePromo = () => {
    setPromoOpen(false);
    try {
      window.sessionStorage.setItem(OKX_PROMO_STORAGE_KEY, '1');
    } catch {
      // ignore storage errors
    }
  };

  const isAdmin = isOwnerEmail(user.email);
  const xpInLevel = user.xp % 100;
  const shownName = user.displayName || user.username;
  const planLabel =
    user.plan === 'pro'
      ? ar
        ? 'خطة Pro'
        : 'Pro Plan'
      : user.plan === 'premium'
      ? 'Premium'
      : ar
      ? 'عضو مجاني'
      : 'Free Plan';

  useEffect(() => {
    if (initialQuery.trim()) {
      setQuery(initialQuery);
      setActiveQuery(initialQuery.trim());
    }
  }, [initialQuery]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setActiveQuery(query.trim());
    }, 120);
    return () => window.clearTimeout(timer);
  }, [query]);

  const handleSubmitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setActiveQuery(query.trim());
    if (!isBrowse) {
      resultsRef.current?.scrollIntoView({ behavior: 'auto', block: 'start' });
    }
  };

  const handleClearSearch = () => {
    setQuery('');
    setActiveQuery('');
    setCurrentPage(1);
  };

  const handleFilter = (next: 'all' | 'free' | 'points' | 'vip') => {
    setFilter(next);
    setCurrentPage(1);
  };

  useEffect(() => {
    setCurrentPage(1);
  }, [activeQuery, mode]);

  const filteredDrops = useMemo(() => {
    const qLower = activeQuery.toLowerCase();
    return drops.filter((d) => {
      if (filter === 'free' && (d.access === 'vip' || (d.pointsCost ?? 0) > 0)) return false;
      if (filter === 'points' && (d.access === 'vip' || (d.pointsCost ?? 0) === 0)) return false;
      if (filter === 'vip' && d.access !== 'vip') return false;
      if (qLower) {
        const hit =
          (d.title || '').toLowerCase().includes(qLower) ||
          (d.description || '').toLowerCase().includes(qLower) ||
          (Array.isArray(d.games) && d.games.some((g) => (g || '').toLowerCase().includes(qLower))) ||
          (d.steamPersonaName || '').toLowerCase().includes(qLower) ||
          (d.publisherName || '').toLowerCase().includes(qLower) ||
          (d.publisherDisplayName || '').toLowerCase().includes(qLower);
        if (!hit) return false;
      }
      return true;
    });
  }, [drops, filter, activeQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredDrops.length / DROPS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const pagedDrops = filteredDrops.slice((safePage - 1) * DROPS_PER_PAGE, safePage * DROPS_PER_PAGE);

  const handlePageChange = (nextPage: number) => {
    setCurrentPage(nextPage);
    resultsRef.current?.scrollIntoView({ behavior: 'auto', block: 'start' });
  };



  return (
    <div className="mx-auto w-full max-w-7xl min-w-0 space-y-5 overflow-x-clip px-3 pb-6 pt-3.5 sm:space-y-6 sm:px-6 sm:pt-6">
      {!isBrowse && (
        <>
          {/* 1. Hero + Player Card */}
          <div className="grid gap-4 lg:grid-cols-12 lg:items-stretch lg:gap-5">
            {/* Typographic Gaming Hero — ONE dominant primary CTA, zero images */}
            <section className="sd-fade-up relative flex min-w-0 flex-col justify-center overflow-hidden rounded-2xl border border-slate-200 bg-gradient-to-br from-white via-[#F0FDFA] to-[#F5F3FF] p-4 shadow-sm dark:border-[#A78BFA]/20 dark:from-[#111B2E] dark:via-[#0D1525] dark:to-[#131229] dark:shadow-[0_22px_54px_-24px_rgba(0,0,0,0.88)] sm:p-8 lg:col-span-8 lg:p-10">
              {/* Subtle ambient accents (pre-softened gradients, zero GPU blur filters) */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full"
                style={{ background: 'radial-gradient(circle, rgba(20, 200, 165, 0.16) 0%, transparent 70%)' }}
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-24 left-1/4 h-64 w-64 rounded-full"
                style={{ background: 'radial-gradient(circle, rgba(139, 92, 246, 0.15) 0%, transparent 70%)' }}
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#14C8A5] via-[#8B5CF6] to-transparent"
              />

              <div className="relative z-10 space-y-4 sm:space-y-5">
                <div className="inline-flex items-center gap-2 rounded-full border border-[#14C8A5]/35 bg-[#14C8A5]/10 px-3 py-1 text-xs font-bold text-[#0D9488] dark:border-[#14C8A5]/35 dark:bg-[#14C8A5]/12 dark:text-[#5CF2D6]">
                  <Users className="h-3.5 w-3.5" strokeWidth={2.2} />
                  <AnimatedNumber value={totalMembers} />
                  <span>{ar ? 'عضو مسجل' : 'members'}</span>
                </div>

                <div className="space-y-2">
                  <h1 className="max-w-2xl font-display text-balance text-2xl font-extrabold leading-tight tracking-tight text-slate-900 dark:text-white sm:text-4xl lg:text-[42px] lg:leading-[1.12]">
                    {t.welcomePrefix}{' '}
                    <span className="inline-block whitespace-nowrap bg-gradient-to-r from-[#14C8A5] via-[#38BDF8] to-[#A78BFA] bg-clip-text text-transparent">
                      {t.brand}
                    </span>
                  </h1>
                  <p className="max-w-xl text-sm leading-relaxed text-slate-600 dark:text-slate-300/90 sm:text-[15px]">
                    {t.heroDesc}
                  </p>
                </div>

                {/* Single dominant primary button + subtle text links */}
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => onNavigate('submit')}
                    className="sd-btn-primary sd-sheen sd-press inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl px-6 text-sm font-extrabold sm:w-auto"
                  >
                    <Plus className="h-4 w-4" strokeWidth={2.6} />
                    <span>{t.submitAccount}</span>
                  </button>

                  <div className="flex w-full items-center justify-center gap-4 text-xs font-semibold text-slate-600 dark:text-slate-300 sm:w-auto sm:justify-start">
                    <button
                      type="button"
                      onClick={() => onNavigate('wheel')}
                      className="inline-flex items-center gap-1.5 transition-colors hover:text-[#F5B731]"
                    >
                      <Disc3 className="h-4 w-4 text-[#F5B731]" strokeWidth={2} />
                      <span>{t.luckyWheel}</span>
                    </button>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                    <button
                      type="button"
                      onClick={() => onNavigate('premium')}
                      className="inline-flex items-center gap-1.5 transition-colors hover:text-[#F5B731]"
                    >
                      <Crown className="h-4 w-4 text-[#F5B731]" strokeWidth={2} />
                      <span>{t.premium}</span>
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* Compact Player Summary Card (with Profile Banner + overlapping Avatar on Desktop) */}
            <aside className="sd-fade-up sd-surface relative flex flex-col justify-between overflow-hidden rounded-2xl p-5 lg:col-span-4 lg:p-0">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#8B5CF6] via-[#14C8A5] to-transparent lg:hidden"
              />

              {/* Desktop Profile Banner at top of card */}
              <div className="hidden lg:block">
                <ProfileBanner
                  bannerUrl={user.bannerUrl}
                  bannerStyle={user.bannerStyle}
                  isVip={user.plan !== 'free'}
                  className="h-24"
                >
                  {user.plan !== 'free' && (
                    <span className="absolute end-3 top-2.5 inline-flex items-center gap-1 rounded-full border border-[#F5B731]/55 bg-black/45 px-2 py-0.5 text-[10px] font-extrabold text-[#FFD166] backdrop-blur-sm">
                      <Crown className="h-3 w-3" />
                      <span>{user.plan === 'pro' ? 'PRO' : 'VIP'}</span>
                    </span>
                  )}
                </ProfileBanner>
              </div>

              <div className="flex flex-1 flex-col justify-between lg:px-5 lg:pb-5">
                <button
                  type="button"
                  onClick={() => onNavigate('profile')}
                  className="group w-full text-start lg:text-center"
                >
                  {/* Mobile / Tablet compact horizontal header */}
                  <div className="flex items-center gap-4 lg:hidden">
                    <div
                      className={`inline-flex shrink-0 items-center justify-center rounded-full transition-transform duration-200 group-hover:scale-105 ${
                        user.plan !== 'free' && user.avatarFrame
                          ? 'p-1'
                          : 'bg-gradient-to-br from-[#14C8A5] via-[#8B5CF6] to-[#F5B731] p-[2px]'
                      }`}
                    >
                      <UserAvatar
                        name={shownName}
                        avatarUrl={user.avatarUrl}
                        avatarFrame={user.plan !== 'free' ? user.avatarFrame : undefined}
                        sizeClass="h-12 w-12 text-base"
                        className={
                          user.plan !== 'free' && user.avatarFrame
                            ? ''
                            : 'ring-2 ring-white dark:ring-[#0F1624]'
                        }
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1.5 truncate font-display text-base font-extrabold text-slate-900 dark:text-white">
                        <span
                          key={user.nameColor}
                          className={`truncate ${getNameTextClass(user.nameColor)}`}
                          style={getNameTextStyle(user.nameColor)}
                        >
                          {shownName}
                        </span>
                        {user.plan !== 'free' ? (
                          <Crown className="h-4 w-4 shrink-0 text-[#F5B731]" strokeWidth={2.1} />
                        ) : (
                          <ProfileBadgeIcon badge={user.badge} className="h-4 w-4 shrink-0" />
                        )}
                      </p>
                      <p className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                        <span
                          className={
                            user.plan !== 'free'
                              ? 'font-bold text-amber-500 dark:text-[#F5B731]'
                              : ''
                          }
                        >
                          {planLabel}
                        </span>
                        <span>·</span>
                        <span>Lv.{user.level}</span>
                      </p>
                    </div>
                  </div>

                  {/* Desktop overlapping Avatar + centered identity under Banner */}
                  <div className="hidden lg:block">
                    <div className="relative z-10 mx-auto -mt-9 flex h-[72px] w-[72px] items-center justify-center">
                      <div
                        className={`flex h-full w-full items-center justify-center rounded-full transition-transform duration-200 group-hover:scale-105 ${
                          user.plan !== 'free' && user.avatarFrame
                            ? ''
                            : user.plan !== 'free'
                            ? 'bg-gradient-to-br from-[#F5B731] via-[#8B5CF6] to-[#14C8A5] p-[2.5px] shadow-lg'
                            : 'bg-gradient-to-br from-[#14C8A5] to-[#8B5CF6] p-[2.5px] shadow-lg'
                        }`}
                      >
                        <UserAvatar
                          name={shownName}
                          avatarUrl={user.avatarUrl}
                          avatarFrame={user.plan !== 'free' ? user.avatarFrame : undefined}
                          sizeClass="h-full w-full text-xl"
                          className={
                            user.plan !== 'free' && user.avatarFrame
                              ? 'ring-2 ring-white dark:ring-[#0F1624]'
                              : 'ring-2 ring-white dark:ring-[#0F1624]'
                          }
                        />
                      </div>
                      <span className="absolute bottom-0 end-0 z-30 flex h-6 min-w-6 items-center justify-center rounded-full border-2 border-white bg-gradient-to-br from-[#14C8A5] to-[#8B5CF6] px-1 font-mono text-[10px] font-extrabold text-white shadow dark:border-[#0F1624]">
                        {user.level}
                      </span>
                    </div>
                    <p className="mt-2 flex items-center justify-center gap-1.5 truncate font-display text-base font-extrabold text-slate-900 dark:text-white">
                      <span
                        key={user.nameColor}
                        className={`truncate ${getNameTextClass(user.nameColor)}`}
                        style={getNameTextStyle(user.nameColor)}
                      >
                        {shownName}
                      </span>
                      {user.plan !== 'free' ? (
                        <Crown className="h-4 w-4 shrink-0 text-[#F5B731]" strokeWidth={2.1} />
                      ) : (
                        <ProfileBadgeIcon badge={user.badge} className="h-4 w-4 shrink-0" />
                      )}
                    </p>
                    <p className="mt-0.5 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <span
                        className={
                          user.plan !== 'free'
                            ? 'font-bold text-amber-500 dark:text-[#F5B731]'
                            : ''
                        }
                      >
                        {planLabel}
                      </span>
                      <span>·</span>
                      <span>Lv.{user.level}</span>
                    </p>
                  </div>

                  {/* Animated Points & XP KPI row */}
                  <div className="mt-4 grid grid-cols-2 gap-2.5 text-start lg:mt-3.5">
                    <div className="rounded-xl border border-amber-200/80 bg-amber-50/75 p-2.5 dark:border-[#F5B731]/22 dark:bg-[#F5B731]/[0.08]">
                      <p className="text-[11px] font-semibold text-amber-700 dark:text-[#FFD166]">
                        {ar ? 'النقاط' : 'Points'}
                      </p>
                      <p className="mt-0.5 font-mono text-lg font-extrabold text-slate-900 dark:text-white">
                        <AnimatedNumber value={user.points} />
                      </p>
                    </div>
                    <div className="rounded-xl border border-violet-200/80 bg-violet-50/75 p-2.5 dark:border-[#8B5CF6]/25 dark:bg-[#8B5CF6]/[0.1]">
                      <p className="text-[11px] font-semibold text-violet-700 dark:text-[#C4B5FD]">
                        {ar ? 'الخبرة' : 'XP'}
                      </p>
                      <p className="mt-0.5 font-mono text-lg font-extrabold text-slate-900 dark:text-white">
                        <AnimatedNumber value={user.xp} />
                      </p>
                    </div>
                  </div>

                  {/* Animated XP Bar */}
                  <div className="mt-3.5 space-y-1.5 text-start">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      <span>
                        {ar ? `المستوى ${user.level + 1}` : `Level ${user.level + 1}`}
                      </span>
                      <span className="font-mono text-[#0D9488] tabular-nums dark:text-[#45E6C6]">
                        {xpInLevel}/100 XP
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/[0.08]">
                      <div
                        className="sd-xp-bar h-full rounded-full transition-all duration-700 ease-out"
                        style={{ width: `${Math.max(6, xpInLevel)}%` }}
                      />
                    </div>
                  </div>
                </button>

                <div className="mt-4 grid grid-cols-2 gap-2 lg:mt-3.5">
                  <button
                    type="button"
                    onClick={() => onNavigate('profile')}
                    className="sd-btn-secondary inline-flex h-9 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold"
                  >
                    <User className="h-3.5 w-3.5 text-[#14C8A5]" strokeWidth={2.2} />
                    <span>{t.viewProfile}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('store')}
                    className="sd-btn-secondary inline-flex h-9 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold"
                  >
                    <ShoppingBag className="h-3.5 w-3.5 text-[#A78BFA]" strokeWidth={2.2} />
                    <span>{t.store}</span>
                  </button>
                </div>
              </div>
            </aside>
          </div>

          {/* 2. Dedicated Clean Search Bar */}
          <form onSubmit={handleSubmitSearch} className="sd-fade-up flex items-center gap-2">
            <div className="flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 shadow-sm transition-all focus-within:border-[#14C8A5] focus-within:shadow-[0_0_0_3px_rgba(20,200,165,0.16)] dark:border-[#A78BFA]/20 dark:bg-[#0F1624]">
              <Search className="h-4 w-4 shrink-0 text-[#14C8A5]" strokeWidth={2} />
              <input
                ref={searchInputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t.searchPlaceholder}
                className="min-w-0 w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 outline-none dark:text-white"
              />
              {!query && (
                <kbd className="hidden shrink-0 rounded-md border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 dark:border-white/15 dark:bg-white/[0.06] dark:text-slate-300 sm:inline-flex">
                  Ctrl K
                </kbd>
              )}
              {query && (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  aria-label="Clear search"
                  className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="sd-btn-secondary h-11 shrink-0 rounded-xl px-4 text-sm font-bold sm:px-5"
            >
              {t.searchBtn}
            </button>
          </form>

          {maintenanceMode && (
            <div className="sd-fade-up flex items-center gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/12 px-4 py-3 text-sm font-medium text-amber-600 dark:text-amber-300">
              <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={2} />
              <span>
                {ar
                  ? 'الموقع في وضع الصيانة المؤقتة — قد تتأخر بعض العمليات.'
                  : 'Maintenance mode is currently active — some actions may be delayed.'}
              </span>
            </div>
          )}

          {(announcement || announcementImageUrl) && (
            <div
              className={`sd-fade-up relative flex items-center gap-3 overflow-hidden rounded-xl border border-[#14C8A5]/30 px-4 py-3.5 text-sm font-medium ${
                announcementImageUrl
                  ? 'min-h-[72px] text-white'
                  : 'bg-gradient-to-r from-[#14C8A5]/10 to-[#8B5CF6]/10 text-slate-900 dark:text-slate-100'
              }`}
            >
              {announcementImageUrl && (
                <>
                  <img
                    src={announcementImageUrl}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/70 to-black/50" />
                </>
              )}
              <Megaphone className="relative z-10 h-4 w-4 shrink-0 text-[#14C8A5]" strokeWidth={2} />
              {announcement && <span className="relative z-10">{announcement}</span>}
            </div>
          )}


        </>
      )}

      {isBrowse && (
        <div className="sd-fade-up sd-surface space-y-4 rounded-2xl p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                {t.exploreAccounts}
              </h1>
              <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
                {ar ? 'ابحث وفلتر جميع الحسابات المتاحة' : 'Search and filter verified Steam accounts'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('submit')}
              className="sd-btn-primary sd-sheen inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-extrabold"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2.5} />
              <span>{t.submitAccount}</span>
            </button>
          </div>
          <form onSubmit={handleSubmitSearch} className="flex items-center gap-2">
            <div className="flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 transition-all focus-within:border-[#14C8A5] focus-within:shadow-[0_0_0_3px_rgba(20,200,165,0.16)] dark:border-[#A78BFA]/20 dark:bg-[#080D16]">
              <Search className="h-4 w-4 shrink-0 text-[#14C8A5]" strokeWidth={2} />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t.searchPlaceholder}
                className="min-w-0 w-full bg-transparent text-sm outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  aria-label="Clear search"
                  className="rounded-md p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="sd-btn-primary h-11 shrink-0 rounded-xl px-5 text-sm font-extrabold"
            >
              {t.searchBtn}
            </button>
          </form>
        </div>
      )}

      {/* 4. Featured Site News */}
      {!isBrowse && !activeQuery && promoEnabled && (
        <ScrollReveal>
          <SiteNewsCard onOpenModal={() => setPromoOpen(true)} config={promoConfig} />
        </ScrollReveal>
      )}

      {/* 5. Latest Accounts Feed */}
      <ScrollReveal>
        <section ref={resultsRef} className="scroll-mt-20 space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 className="font-display text-xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
              {activeQuery
                ? ar
                  ? `نتائج البحث عن "${activeQuery}" (${filteredDrops.length})`
                  : `Results for "${activeQuery}" (${filteredDrops.length})`
                : ar
                ? 'أحدث حسابات ستيم'
                : 'Latest Steam Accounts'}
            </h2>

            <div className="flex w-full max-w-full flex-wrap items-center justify-between gap-2.5 sm:w-auto sm:justify-end">
              <div className="inline-flex max-w-full items-center overflow-x-auto rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-[#A78BFA]/18 dark:bg-[#0F1624]">
                {(
                  [
                    { id: 'all', label: ar ? 'الكل' : 'All' },
                    { id: 'free', label: ar ? 'مجاني' : 'Free' },
                    { id: 'points', label: ar ? 'نقاط' : 'Points' },
                    { id: 'vip', label: 'VIP' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleFilter(tab.id)}
                    className={`sd-press shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-bold transition-all sm:px-3 ${
                      filter === tab.id
                        ? tab.id === 'vip'
                          ? 'bg-[#F5B731] text-[#0B1120] shadow-[0_4px_12px_-4px_rgba(245,183,49,0.7)]'
                          : 'bg-gradient-to-r from-[#14C8A5] to-[#0DB8D3] text-[#051318] shadow-[0_4px_12px_-4px_rgba(20,200,165,0.65)]'
                        : 'text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {activeQuery ? (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-rose-400 hover:underline"
                >
                  <X className="h-3.5 w-3.5" />
                  {ar ? 'مسح البحث' : 'Clear'}
                </button>
              ) : (
                !isBrowse && (
                  <button
                    type="button"
                    onClick={() => onNavigate('browse')}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#0D9488] transition-colors hover:text-[#8B5CF6] dark:text-[#45E6C6] dark:hover:text-[#C4B5FD]"
                  >
                    <span>{ar ? 'تصفح الكل' : 'Explore All'}</span>
                    <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" strokeWidth={2.2} />
                  </button>
                )
              )}
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <DropCardSkeleton key={n} />
              ))}
            </div>
          ) : filteredDrops.length === 0 ? (
            <div className="sd-surface rounded-2xl p-8 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#14C8A5]/18 to-[#8B5CF6]/18 text-[#14C8A5] ring-1 ring-[#14C8A5]/35">
                {activeQuery ? (
                  <Search className="h-6 w-6" strokeWidth={2} />
                ) : (
                  <ShieldCheck className="h-6 w-6" strokeWidth={2} />
                )}
              </div>
              <h3 className="mt-4 font-display text-lg font-bold text-slate-900 dark:text-white">
                {activeQuery
                  ? ar
                    ? `لا توجد نتائج مطابقة لـ "${activeQuery}"`
                    : `No results matching "${activeQuery}"`
                  : filter === 'points'
                  ? ar
                    ? 'لا توجد حسابات معروضة بالنقاط بعد'
                    : 'No Points Accounts Listed Yet'
                  : filter === 'free'
                  ? ar
                    ? 'لا توجد حسابات مجانية بعد'
                    : 'No Free Accounts Listed Yet'
                  : filter === 'vip'
                  ? ar
                    ? 'لا توجد حسابات VIP بعد'
                    : 'No VIP Accounts Listed Yet'
                  : ar
                  ? 'لا توجد حسابات منشورة بعد'
                  : 'No Steam Accounts Listed Yet'}
              </h3>
              <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
                {activeQuery
                  ? ar
                    ? 'جرّب البحث باسم لعبة مختلفة أو امسح البحث لعرض جميع الحسابات.'
                    : 'Try another game title or clear the search to see all listings.'
                  : ar
                  ? 'انشر حساباً موثقاً ليظهر هنا فوراً ويمنحك نقاطاً و 50 XP.'
                  : 'Submit a verified Steam account to list it here immediately and earn 50 XP.'}
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                {activeQuery ? (
                  <button
                    type="button"
                    onClick={handleClearSearch}
                    className="sd-btn-secondary inline-flex h-10 items-center gap-2 rounded-xl px-5 text-sm font-bold"
                  >
                    <X className="h-4 w-4" />
                    <span>{ar ? 'إظهار جميع الحسابات' : 'Show All Accounts'}</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => onNavigate('submit')}
                      className="sd-btn-primary sd-sheen inline-flex h-10 items-center gap-2 rounded-xl px-5 text-sm font-extrabold"
                    >
                      <Plus className="h-4 w-4" strokeWidth={2.5} />
                      <span>{t.uploadAccount} (+50 XP)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('wheel')}
                      className="sd-btn-secondary inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-bold"
                    >
                      <Sparkles className="h-4 w-4 text-[#F5B731]" />
                      <span>{ar ? 'نقاط مجانية' : 'Free Points'}</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 items-stretch gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                {pagedDrops.map((drop) => (
                  <div
                    key={drop.id}
                    className="sd-fade-up sd-content-auto h-full min-w-0"
                  >
                    <DropCard
                      drop={drop}
                      onOpen={onOpenDrop}
                      onOpenProfile={onOpenProfile}
                      onToggleLike={onToggleLike}
                    />
                  </div>
                ))}
              </div>
              <Pagination
                currentPage={safePage}
                totalPages={totalPages}
                onPageChange={handlePageChange}
                lang={lang}
              />
            </>
          )}
        </section>
      </ScrollReveal>

      <SiteNewsModal open={promoOpen} onClose={handleClosePromo} config={promoConfig} />
    </div>
  );
}
