import {
  Home,
  LayoutGrid,
  Disc3,
  ShoppingBag,
  Trophy,
  Gift,
  Crown,
  ShieldCheck,
  KeyRound,
  Plus,
  MessageSquare,
  ArrowUpRight,
} from 'lucide-react';
import { AppPage } from '../types/steamdrop';

export type GamingTileVariant = 'teal' | 'sky' | 'gold' | 'violet' | 'emerald' | 'admin';

interface VariantTheme {
  frameOuter: string;
  frameInner: string;
  flareColor: string;
  bgStart: string;
  bgEnd: string;
  tileBgClass: string;
  topAccentClass: string;
  iconBgClass: string;
  iconColorClass: string;
  borderClass: string;
  glowHoverClass: string;
  iconColor: string;
  iconHalo: string;
}

const THEMES: Record<GamingTileVariant, VariantTheme> = {
  teal: {
    frameOuter: '#14C8A5',
    frameInner: '#0D9488',
    flareColor: '#5EEAD4',
    bgStart: '#0D262B',
    bgEnd: '#0D1624',
    tileBgClass:
      'bg-gradient-to-br from-teal-50/90 via-white to-white dark:from-[#102630] dark:via-[#0F1728] dark:to-[#0C1320]',
    topAccentClass: 'from-transparent via-[#14C8A5] to-transparent',
    iconBgClass:
      'bg-[#14C8A5]/15 ring-1 ring-[#14C8A5]/40',
    iconColorClass: 'text-[#0D9488] dark:text-[#45E6C6]',
    borderClass: 'border-teal-200/80 dark:border-[#14C8A5]/25 hover:border-[#14C8A5]/65',
    glowHoverClass: 'hover:shadow-[0_12px_26px_-14px_rgba(20,200,165,0.48)]',
    iconColor: '#14C8A5',
    iconHalo: 'rgba(20, 200, 165, 0.22)',
  },
  sky: {
    frameOuter: '#8B5CF6',
    frameInner: '#6D28D9',
    flareColor: '#C4B5FD',
    bgStart: '#1D1838',
    bgEnd: '#0D1624',
    tileBgClass:
      'bg-gradient-to-br from-violet-50/90 via-white to-white dark:from-[#1A1835] dark:via-[#0F1728] dark:to-[#0C1320]',
    topAccentClass: 'from-transparent via-[#8B5CF6] to-transparent',
    iconBgClass:
      'bg-[#8B5CF6]/15 ring-1 ring-[#8B5CF6]/40',
    iconColorClass: 'text-violet-600 dark:text-[#C4B5FD]',
    borderClass: 'border-violet-200/80 dark:border-[#8B5CF6]/25 hover:border-[#A78BFA]/65',
    glowHoverClass: 'hover:shadow-[0_12px_26px_-14px_rgba(139,92,246,0.48)]',
    iconColor: '#8B5CF6',
    iconHalo: 'rgba(139, 92, 246, 0.22)',
  },
  gold: {
    frameOuter: '#F5B731',
    frameInner: '#B45309',
    flareColor: '#FDE047',
    bgStart: '#2A210F',
    bgEnd: '#0D1624',
    tileBgClass:
      'bg-gradient-to-br from-amber-50/90 via-white to-white dark:from-[#261F12] dark:via-[#111726] dark:to-[#0C1320]',
    topAccentClass: 'from-transparent via-[#F5B731] to-transparent',
    iconBgClass:
      'bg-[#F5B731]/16 ring-1 ring-[#F5B731]/42',
    iconColorClass: 'text-amber-600 dark:text-[#FFD166]',
    borderClass: 'border-amber-200/80 dark:border-[#F5B731]/28 hover:border-[#F5B731]/70',
    glowHoverClass: 'hover:shadow-[0_12px_26px_-14px_rgba(245,183,49,0.46)]',
    iconColor: '#F5B731',
    iconHalo: 'rgba(245, 183, 49, 0.22)',
  },
  violet: {
    frameOuter: '#A78BFA',
    frameInner: '#7C3AED',
    flareColor: '#DDD6FE',
    bgStart: '#22183B',
    bgEnd: '#0D1624',
    tileBgClass:
      'bg-gradient-to-br from-purple-50/90 via-white to-white dark:from-[#20183A] dark:via-[#101728] dark:to-[#0C1320]',
    topAccentClass: 'from-transparent via-[#A78BFA] to-transparent',
    iconBgClass:
      'bg-[#A78BFA]/16 ring-1 ring-[#A78BFA]/40',
    iconColorClass: 'text-purple-600 dark:text-[#DDD6FE]',
    borderClass: 'border-purple-200/80 dark:border-[#A78BFA]/26 hover:border-[#A78BFA]/68',
    glowHoverClass: 'hover:shadow-[0_12px_26px_-14px_rgba(167,139,250,0.46)]',
    iconColor: '#A78BFA',
    iconHalo: 'rgba(167, 139, 250, 0.22)',
  },
  emerald: {
    frameOuter: '#14C8A5',
    frameInner: '#059669',
    flareColor: '#6EE7B7',
    bgStart: '#0E2823',
    bgEnd: '#0D1624',
    tileBgClass:
      'bg-gradient-to-br from-emerald-50/90 via-white to-white dark:from-[#0F2623] dark:via-[#0F1728] dark:to-[#0C1320]',
    topAccentClass: 'from-transparent via-[#14C8A5] to-transparent',
    iconBgClass:
      'bg-[#14C8A5]/15 ring-1 ring-[#14C8A5]/40',
    iconColorClass: 'text-emerald-600 dark:text-[#5EE9B5]',
    borderClass: 'border-emerald-200/80 dark:border-[#14C8A5]/25 hover:border-[#14C8A5]/65',
    glowHoverClass: 'hover:shadow-[0_12px_26px_-14px_rgba(20,200,165,0.44)]',
    iconColor: '#14C8A5',
    iconHalo: 'rgba(20, 200, 165, 0.22)',
  },
  admin: {
    frameOuter: '#F5B731',
    frameInner: '#B45309',
    flareColor: '#FDE68A',
    bgStart: '#231E15',
    bgEnd: '#0D1624',
    tileBgClass:
      'bg-gradient-to-br from-amber-50/90 via-white to-white dark:from-[#211D15] dark:via-[#101728] dark:to-[#0C1320]',
    topAccentClass: 'from-transparent via-[#F5B731] to-transparent',
    iconBgClass:
      'bg-[#F5B731]/16 ring-1 ring-[#F5B731]/42',
    iconColorClass: 'text-amber-600 dark:text-[#FFD166]',
    borderClass: 'border-amber-200/80 dark:border-[#F5B731]/28 hover:border-[#F5B731]/70',
    glowHoverClass: 'hover:shadow-[0_12px_26px_-14px_rgba(245,183,49,0.46)]',
    iconColor: '#F5B731',
    iconHalo: 'rgba(245, 183, 49, 0.22)',
  },
};

export function getTileVariantForPage(page: AppPage): GamingTileVariant {
  switch (page) {
    case 'wheel':
    case 'premium':
    case 'owner-codes':
      return 'gold';
    case 'store':
    case 'browse':
    case 'detail':
      return 'sky';
    case 'giveaways':
      return 'violet';
    case 'leaderboard':
      return 'emerald';
    case 'admin':
      return 'admin';
    case 'messages':
    case 'submit':
    case 'home':
    default:
      return 'teal';
  }
}

export function renderTileIcon(page: AppPage, className = 'h-5 w-5') {
  const sw = 2;
  switch (page) {
    case 'home':
      return <Home className={className} strokeWidth={sw} />;
    case 'browse':
    case 'detail':
      return <LayoutGrid className={className} strokeWidth={sw} />;
    case 'wheel':
      return <Disc3 className={className} strokeWidth={sw} />;
    case 'store':
      return <ShoppingBag className={className} strokeWidth={sw} />;
    case 'leaderboard':
      return <Trophy className={className} strokeWidth={sw} />;
    case 'giveaways':
      return <Gift className={className} strokeWidth={sw} />;
    case 'premium':
      return <Crown className={className} strokeWidth={sw} />;
    case 'admin':
      return <ShieldCheck className={className} strokeWidth={sw} />;
    case 'owner-codes':
      return <KeyRound className={className} strokeWidth={sw} />;
    case 'submit':
      return <Plus className={className} strokeWidth={2.25} />;
    case 'messages':
      return <MessageSquare className={className} strokeWidth={sw} />;
    default:
      return <LayoutGrid className={className} strokeWidth={sw} />;
  }
}

interface GamingTileProps {
  page: AppPage;
  label: string;
  subtitle?: string;
  active?: boolean;
  size?: 'drawer' | 'home';
  onClick: () => void;
  animationDelay?: string;
}

export function GamingTile({
  page,
  label,
  subtitle,
  active = false,
  size = 'home',
  onClick,
  animationDelay,
}: GamingTileProps) {
  const variant = getTileVariantForPage(page);
  const theme = THEMES[variant];
  const isDrawer = size === 'drawer';

  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      style={{ animationDelay }}
      className={`sd-card-lift sd-hover-sheen group relative flex w-full min-w-0 flex-col justify-between overflow-hidden rounded-2xl border text-start ${
        theme.tileBgClass
      } ${
        active
          ? 'border-[#14C8A5]/70 ring-1 ring-[#14C8A5]/30'
          : `${theme.borderClass} ${theme.glowHoverClass}`
      } ${
        isDrawer
          ? 'min-h-[76px] gap-2 px-3 py-2.5'
          : 'sd-fade-up min-h-[96px] gap-3 p-3.5 sm:min-h-[108px] sm:p-4'
      }`}
    >
      {/* Luminous top edge highlight */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r opacity-75 transition-opacity duration-200 group-hover:opacity-100 ${theme.topAccentClass}`}
      />

      <div className="relative z-10 flex w-full items-center justify-between gap-2">
        <span
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-3 ${theme.iconBgClass} ${theme.iconColorClass}`}
        >
          {renderTileIcon(page, 'h-[19px] w-[19px]')}
        </span>
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-black/[0.04] text-slate-400 transition-all duration-200 group-hover:bg-white/10 group-hover:text-white dark:bg-white/[0.04]">
          <ArrowUpRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 rtl:-rotate-90 rtl:group-hover:-translate-x-0.5" />
        </span>
      </div>

      <div className="relative z-10 min-w-0">
        <span className="block truncate font-display text-[14px] font-bold tracking-tight text-slate-900 dark:text-white sm:text-[15px]">
          {label}
        </span>
        {subtitle && (
          <span className="mt-0.5 block truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {subtitle}
          </span>
        )}
      </div>
    </button>
  );
}

export function getTileAccent(page: AppPage) {
  return THEMES[getTileVariantForPage(page)];
}

export function GamingIconBadge({
  page,
  active = false,
}: {
  page: AppPage;
  active?: boolean;
}) {
  const theme = getTileAccent(page);
  return (
    <span
      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-all duration-200 ${
        active
          ? 'bg-gradient-to-br from-[#14C8A5]/30 to-[#1A9FFF]/20 text-[#45E6C6] ring-1 ring-[#14C8A5]/45 shadow-[0_4px_12px_-4px_rgba(20,200,165,0.5)]'
          : `${theme.iconBgClass} ${theme.iconColorClass}`
      }`}
    >
      {renderTileIcon(page, 'h-4 w-4')}
    </span>
  );
}
