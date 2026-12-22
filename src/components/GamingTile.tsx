import {
  Home,
  LayoutGrid,
  Coins,
  ShoppingBag,
  Trophy,
  Gift,
  Crown,
  ShieldCheck,
  KeyRound,
  UserPlus,
  MessageSquare,
} from 'lucide-react';
import { AppPage } from '../types/steamdrop';

export type GamingTileVariant = 'teal' | 'cyan' | 'indigo' | 'gold' | 'admin';

interface VariantTheme {
  frameOuter: string;
  frameInner: string;
  flareColor: string;
  bgStart: string;
  bgEnd: string;
  shadow: string;
  activeShadow: string;
  iconColor: string;
  iconHalo: string;
  labelColor: string;
}

const THEMES: Record<GamingTileVariant, VariantTheme> = {
  teal: {
    frameOuter: '#22D3EE',
    frameInner: '#0F766E',
    flareColor: '#67E8F9',
    bgStart: '#145863',
    bgEnd: '#09242D',
    shadow: '0 6px 18px rgba(20, 200, 165, 0.24), inset 0 1px 0 rgba(103, 232, 249, 0.28)',
    activeShadow: '0 0 22px rgba(34, 211, 238, 0.5), inset 0 0 18px rgba(34, 211, 238, 0.18)',
    iconColor: '#67E8F9',
    iconHalo: 'rgba(34, 211, 238, 0.32)',
    labelColor: 'text-white',
  },
  cyan: {
    frameOuter: '#38BDF8',
    frameInner: '#1E4E6E',
    flareColor: '#7DD3FC',
    bgStart: '#143149',
    bgEnd: '#0A1826',
    shadow: '0 6px 16px rgba(56, 189, 248, 0.18), inset 0 1px 0 rgba(125, 211, 252, 0.22)',
    activeShadow: '0 0 20px rgba(56, 189, 248, 0.48), inset 0 0 18px rgba(56, 189, 248, 0.16)',
    iconColor: '#7DD3FC',
    iconHalo: 'rgba(56, 189, 248, 0.3)',
    labelColor: 'text-white',
  },
  indigo: {
    frameOuter: '#60A5FA',
    frameInner: '#2B3E6D',
    flareColor: '#93C5FD',
    bgStart: '#1B2A4E',
    bgEnd: '#0C1428',
    shadow: '0 6px 16px rgba(96, 165, 250, 0.18), inset 0 1px 0 rgba(147, 197, 253, 0.22)',
    activeShadow: '0 0 20px rgba(96, 165, 250, 0.48), inset 0 0 18px rgba(96, 165, 250, 0.16)',
    iconColor: '#93C5FD',
    iconHalo: 'rgba(96, 165, 250, 0.28)',
    labelColor: 'text-white',
  },
  gold: {
    frameOuter: '#F5C451',
    frameInner: '#9A6F1C',
    flareColor: '#FEF08A',
    bgStart: '#5E4B1E',
    bgEnd: '#251D0C',
    shadow: '0 6px 18px rgba(245, 185, 66, 0.24), inset 0 1px 0 rgba(254, 240, 138, 0.3)',
    activeShadow: '0 0 22px rgba(245, 196, 81, 0.52), inset 0 0 18px rgba(245, 196, 81, 0.2)',
    iconColor: '#FDE047',
    iconHalo: 'rgba(245, 196, 81, 0.34)',
    labelColor: 'text-amber-50',
  },
  admin: {
    frameOuter: '#38BDF8',
    frameInner: '#1D5670',
    flareColor: '#7DD3FC',
    bgStart: '#14384E',
    bgEnd: '#0A1A28',
    shadow: '0 6px 18px rgba(56, 189, 248, 0.2), inset 0 1px 0 rgba(125, 211, 252, 0.24)',
    activeShadow: '0 0 22px rgba(56, 189, 248, 0.48), inset 0 0 18px rgba(245, 196, 81, 0.16)',
    iconColor: '#FCD34D',
    iconHalo: 'rgba(245, 196, 81, 0.3)',
    labelColor: 'text-white',
  },
};

export function getTileVariantForPage(page: AppPage): GamingTileVariant {
  switch (page) {
    case 'home':
    case 'giveaways':
    case 'submit':
      return 'teal';
    case 'browse':
    case 'detail':
      return 'cyan';
    case 'store':
    case 'messages':
      return 'indigo';
    case 'wheel':
    case 'leaderboard':
    case 'premium':
    case 'owner-codes':
      return 'gold';
    case 'admin':
      return 'admin';
    default:
      return 'cyan';
  }
}

export function renderTileIcon(page: AppPage, className = 'h-6 w-6') {
  switch (page) {
    case 'home':
      return <Home className={className} strokeWidth={2.1} />;
    case 'browse':
    case 'detail':
      return <LayoutGrid className={className} strokeWidth={2.1} />;
    case 'wheel':
      return <Coins className={className} strokeWidth={2.1} />;
    case 'store':
      return <ShoppingBag className={className} strokeWidth={2.1} />;
    case 'leaderboard':
      return <Trophy className={className} strokeWidth={2.1} />;
    case 'giveaways':
      return <Gift className={className} strokeWidth={2.1} />;
    case 'premium':
      return <Crown className={className} strokeWidth={2.1} />;
    case 'admin':
      return <ShieldCheck className={className} strokeWidth={2.1} />;
    case 'owner-codes':
      return <KeyRound className={className} strokeWidth={2.1} />;
    case 'submit':
      return <UserPlus className={className} strokeWidth={2.1} />;
    case 'messages':
      return <MessageSquare className={className} strokeWidth={2.1} />;
    default:
      return <LayoutGrid className={className} strokeWidth={2.1} />;
  }
}

interface GamingTileProps {
  page: AppPage;
  label: string;
  active?: boolean;
  size?: 'drawer' | 'home';
  onClick: () => void;
  animationDelay?: string;
}

export function GamingTile({
  page,
  label,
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
      style={{
        animationDelay,
        background: `linear-gradient(155deg, ${theme.bgStart} 0%, ${theme.bgEnd} 100%)`,
        boxShadow: active ? theme.activeShadow : theme.shadow,
      }}
      className={`sd-press group relative flex w-full min-w-0 flex-col items-center justify-center overflow-hidden rounded-[14px] text-center transition-all duration-200 hover:-translate-y-0.5 ${
        isDrawer
          ? 'min-h-[76px] gap-1 px-1.5 py-2.5'
          : 'sd-fade-up min-h-[86px] gap-1.5 px-2 py-3 sm:min-h-[104px] sm:gap-2 sm:py-3.5 lg:min-h-[112px]'
      } ${active ? 'ring-1 ring-white/40' : ''}`}
    >
      {/* Top-right diagonal glass sheen + radial icon halo (zero CSS filter passes for Android Chrome stability) */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background: `radial-gradient(circle at 50% 42%, ${theme.iconHalo} 0%, transparent 56%), linear-gradient(125deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0.05) 36%, transparent 37%, transparent 100%)`,
        }}
      />

      {/* Top & bottom center neon light flares using box-shadow instead of filter: blur() */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-1/2 h-[2px] w-10 -translate-x-1/2 rounded-full opacity-95 transition-all duration-200 group-hover:w-14"
        style={{
          backgroundColor: theme.flareColor,
          boxShadow: `0 0 8px 1px ${theme.frameOuter}`,
        }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 left-1/2 h-[2px] w-10 -translate-x-1/2 rounded-full opacity-90 transition-all duration-200 group-hover:w-14"
        style={{
          backgroundColor: theme.flareColor,
          boxShadow: `0 0 8px 1px ${theme.frameOuter}`,
        }}
      />

      {/* Subtle notched double-bevel sci-fi frame */}
      <svg
        aria-hidden="true"
        viewBox="0 0 120 84"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        <path
          d="M10 1.5 H36 L40 4 H80 L84 1.5 H110 Q118.5 1.5 118.5 10 V74 Q118.5 82.5 110 82.5 H84 L80 80 H40 L36 82.5 H10 Q1.5 82.5 1.5 74 V10 Q1.5 1.5 10 1.5 Z"
          fill="none"
          stroke={theme.frameOuter}
          strokeWidth={active ? '2.4' : '1.9'}
          strokeOpacity={active ? '0.98' : '0.82'}
        />
        <path
          d="M12 6 H108 Q114 6 114 12 V72 Q114 78 108 78 H12 Q6 78 6 72 V12 Q6 6 12 6 Z"
          fill="none"
          stroke={theme.frameInner}
          strokeWidth="1.2"
          strokeOpacity="0.85"
        />
      </svg>

      {/* Glowing icon (no CSS filter: drop-shadow) */}
      <span
        className="relative z-10 transition-transform duration-200 group-hover:scale-110"
        style={{ color: theme.iconColor }}
      >
        {renderTileIcon(page, isDrawer ? 'h-6 w-6' : 'h-7 w-7 sm:h-8 sm:w-8')}
      </span>

      {/* Label (text-shadow instead of filter: drop-shadow) */}
      <span
        className={`relative z-10 line-clamp-2 max-w-full font-display font-extrabold uppercase tracking-wide [text-shadow:0_1px_2px_rgba(0,0,0,0.65)] ${theme.labelColor} ${
          isDrawer
            ? 'text-[9px] leading-tight'
            : 'text-[10px] leading-tight sm:text-[11px]'
        }`}
      >
        {label}
      </span>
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
      style={{
        background: `linear-gradient(155deg, ${theme.bgStart} 0%, ${theme.bgEnd} 100%)`,
        borderColor: active ? theme.frameOuter : theme.frameInner,
        boxShadow: active
          ? `0 0 12px ${theme.frameOuter}66, inset 0 1px 0 ${theme.flareColor}55`
          : `0 2px 8px rgba(0,0,0,0.35), inset 0 1px 0 ${theme.flareColor}38`,
      }}
      className="relative flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-[9px] border transition-transform duration-150 group-hover:scale-105"
    >
      {/* Subtle diagonal glass sheen + radial glow (no CSS filter/blur) */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background: `radial-gradient(circle at 50% 50%, ${theme.iconHalo} 0%, transparent 72%), linear-gradient(130deg, rgba(255,255,255,0.2) 0%, rgba(255,255,255,0.04) 42%, transparent 43%)`,
        }}
      />
      {/* Subtle top flare */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-1/2 h-[2px] w-4 -translate-x-1/2 rounded-full opacity-90"
        style={{
          backgroundColor: theme.flareColor,
          boxShadow: `0 0 5px ${theme.frameOuter}`,
        }}
      />
      <span className="relative z-10" style={{ color: theme.iconColor }}>
        {renderTileIcon(page, 'h-4 w-4')}
      </span>
    </span>
  );
}
