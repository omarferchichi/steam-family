import { useState, type CSSProperties, type ReactNode } from 'react';
import { Award, Crown, Flame, Gem, Shield, Sparkles, Star, Zap } from 'lucide-react';

export interface NameColorSwatch {
  id: string;
  label: string;
  animated?: boolean;
  textClass?: string;
  style: CSSProperties;
  textStyle: CSSProperties;
}

export const NAME_COLOR_SWATCHES: NameColorSwatch[] = [
  { id: '#993333', label: 'Crimson', style: { backgroundColor: '#993333' }, textStyle: { color: '#DC5B5B' } },
  { id: '#9C5221', label: 'Amber', style: { backgroundColor: '#9C5221' }, textStyle: { color: '#E07A3A' } },
  { id: '#947A1B', label: 'Gold', style: { backgroundColor: '#947A1B' }, textStyle: { color: '#E6BD32' } },
  { id: '#2E7D4F', label: 'Emerald', style: { backgroundColor: '#2E7D4F' }, textStyle: { color: '#3FC275' } },
  { id: '#3B6CB7', label: 'Royal', style: { backgroundColor: '#3B6CB7' }, textStyle: { color: '#6198F0' } },
  { id: '#6E4BB0', label: 'Violet', style: { backgroundColor: '#6E4BB0' }, textStyle: { color: '#9D73EC' } },
  { id: '#963B70', label: 'Berry', style: { backgroundColor: '#963B70' }, textStyle: { color: '#DC63AA' } },
  { id: '#1C7C96', label: 'Cyan', style: { backgroundColor: '#1C7C96' }, textStyle: { color: '#32C5E9' } },
  { id: '#9CA3AF', label: 'Silver', style: { backgroundColor: '#9CA3AF' }, textStyle: { color: '#CBD5E1' } },
  { id: '#64748B', label: 'Slate', style: { backgroundColor: '#64748B' }, textStyle: { color: '#94A3B8' } },
  {
    id: 'grad-rainbow',
    label: 'Rainbow',
    animated: true,
    textClass: 'sd-name-gradient',
    style: {
      backgroundImage: 'linear-gradient(120deg, #22C55E, #38BDF8, #A855F7, #F59E0B, #22C55E)',
    },
    textStyle: {
      backgroundImage: 'linear-gradient(90deg, #4ADE80, #38BDF8, #C084FC, #FBBF24, #4ADE80)',
    },
  },
  {
    id: 'grad-sunset',
    label: 'Sunset',
    animated: true,
    textClass: 'sd-name-gradient',
    style: {
      backgroundImage: 'linear-gradient(120deg, #EF4444, #F59E0B, #10B981, #EF4444)',
    },
    textStyle: {
      backgroundImage: 'linear-gradient(90deg, #F87171, #FBBF24, #34D399, #F87171)',
    },
  },
  {
    id: 'grad-teal',
    label: 'Ocean',
    animated: true,
    textClass: 'sd-name-gradient',
    style: {
      backgroundImage: 'linear-gradient(120deg, #0EA5E9, #14C8A5, #6366F1, #0EA5E9)',
    },
    textStyle: {
      backgroundImage: 'linear-gradient(90deg, #38BDF8, #14C8A5, #818CF8, #38BDF8)',
    },
  },
  {
    id: 'grad-violet',
    label: 'Nebula',
    animated: true,
    textClass: 'sd-name-gradient',
    style: {
      backgroundImage: 'linear-gradient(120deg, #6366F1, #EC4899, #A855F7, #6366F1)',
    },
    textStyle: {
      backgroundImage: 'linear-gradient(90deg, #818CF8, #F472B6, #C084FC, #818CF8)',
    },
  },
  {
    id: '#22C55E',
    label: 'Neon Green',
    textClass: 'sd-name-neon-green',
    style: { backgroundColor: '#22C55E', boxShadow: '0 0 12px rgba(34,197,94,0.55)' },
    textStyle: { color: '#4ADE80' },
  },
  {
    id: 'grad-gold',
    label: 'Gold Shine',
    animated: true,
    textClass: 'sd-name-gradient',
    style: {
      backgroundImage: 'linear-gradient(120deg, #B45309, #FDE047, #F59E0B, #FEF08A, #B45309)',
    },
    textStyle: {
      backgroundImage: 'linear-gradient(90deg, #F59E0B, #FEF08A, #FBBF24, #FEF08A, #F59E0B)',
    },
  },
];

export const BADGE_OPTIONS = [
  { id: 'gold', label: 'Gold', color: 'text-amber-400', Icon: Award },
  { id: 'star', label: 'Star', color: 'text-yellow-400', Icon: Star },
  { id: 'vip', label: 'VIP', color: 'text-purple-400', Icon: Gem },
  { id: 'crown', label: 'Crown', color: 'text-amber-400', Icon: Crown },
  { id: 'fire', label: 'Fire', color: 'text-orange-400', Icon: Flame },
  { id: 'shield', label: 'Shield', color: 'text-sky-400', Icon: Shield },
  { id: 'diamond', label: 'Diamond', color: 'text-cyan-400', Icon: Sparkles },
  { id: 'bolt', label: 'Bolt', color: 'text-yellow-300', Icon: Zap },
] as const;

export function getNameTextClass(nameColor?: string): string {
  if (!nameColor || nameColor === '#E2E8F0') return '';
  const swatch = NAME_COLOR_SWATCHES.find((s) => s.id === nameColor);
  return swatch?.textClass || '';
}

export function getNameTextStyle(nameColor?: string): CSSProperties | undefined {
  if (!nameColor || nameColor === '#E2E8F0') return undefined;
  const swatch = NAME_COLOR_SWATCHES.find((s) => s.id === nameColor);
  if (swatch) return swatch.textStyle;
  return { color: nameColor };
}

export function ProfileBadgeIcon({ badge, className = 'h-4 w-4' }: { badge?: string; className?: string }) {
  if (!badge) return null;
  if (badge === 'medal') {
    return <Award className={`${className} text-amber-400`} />;
  }
  const found = BADGE_OPTIONS.find((b) => b.id === badge);
  if (!found) return null;
  const { Icon, color } = found;
  return <Icon className={`${className} ${color}`} />;
}

function isSafeAvatarSrc(url?: string): boolean {
  if (!url) return false;
  if (/^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/]+=*$/.test(url)) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function UserAvatar({
  name,
  avatarUrl,
  sizeClass = 'h-10 w-10 text-xs',
  className = '',
}: {
  name: string;
  avatarUrl?: string;
  sizeClass?: string;
  className?: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const initials = (name || 'U').slice(0, 2).toUpperCase();
  const safeUrl = isSafeAvatarSrc(avatarUrl) && avatarUrl !== failedSrc ? avatarUrl : null;
  if (safeUrl) {
    return (
      <img
        src={safeUrl}
        alt={name}
        referrerPolicy="no-referrer"
        className={`${sizeClass} shrink-0 rounded-full object-cover ${className}`}
        onError={() => setFailedSrc(safeUrl)}
      />
    );
  }
  return (
    <span
      className={`flex shrink-0 items-center justify-center rounded-full bg-[#253042] font-extrabold text-slate-200 ${sizeClass} ${className}`}
    >
      {initials}
    </span>
  );
}

export interface BannerPreset {
  id: string;
  labelEn: string;
  labelAr: string;
  animated?: boolean;
  className?: string;
  style?: CSSProperties;
}

export const STATIC_BANNER_PRESETS: BannerPreset[] = [
  {
    id: '',
    labelEn: 'Default',
    labelAr: 'الافتراضي',
    style: {
      backgroundImage:
        'linear-gradient(90deg, rgba(20, 200, 165, 0.28) 0%, rgba(139, 92, 246, 0.24) 52%, rgba(245, 183, 49, 0.18) 100%)',
    },
  },
  {
    id: 'teal-slate',
    labelEn: 'Teal',
    labelAr: 'تركوازي',
    style: { backgroundImage: 'linear-gradient(135deg, #0D3B46 0%, #0F766E 55%, #134E4A 100%)' },
  },
  {
    id: 'midnight-violet',
    labelEn: 'Violet',
    labelAr: 'بنفسجي',
    style: { backgroundImage: 'linear-gradient(135deg, #1E1B4B 0%, #5B21B6 55%, #0F172A 100%)' },
  },
  {
    id: 'obsidian',
    labelEn: 'Obsidian',
    labelAr: 'داكن',
    style: { backgroundImage: 'linear-gradient(135deg, #0B1120 0%, #1E293B 55%, #334155 100%)' },
  },
  {
    id: 'ocean-depth',
    labelEn: 'Ocean',
    labelAr: 'محيطي',
    style: { backgroundImage: 'linear-gradient(135deg, #0C4A6E 0%, #0E7490 50%, #1E3A8A 100%)' },
  },
  {
    id: 'royal-indigo',
    labelEn: 'Indigo',
    labelAr: 'نيلي',
    style: { backgroundImage: 'linear-gradient(135deg, #1E1B4B 0%, #3730A3 52%, #0F766E 100%)' },
  },
  {
    id: 'ember-dusk',
    labelEn: 'Dusk',
    labelAr: 'غسق',
    style: { backgroundImage: 'linear-gradient(135deg, #3B0764 0%, #831843 58%, #1F2937 100%)' },
  },
];

export const VIP_ANIMATED_BANNER_PRESETS: BannerPreset[] = [
  {
    id: 'vip-aurora',
    labelEn: 'Aurora',
    labelAr: 'شفق',
    animated: true,
    className: 'sd-banner-vip-animated sd-banner-vip-aurora',
  },
  {
    id: 'vip-cyber',
    labelEn: 'Cyber Grid',
    labelAr: 'سايبر',
    animated: true,
    className: 'sd-banner-vip-animated sd-banner-vip-cyber',
  },
  {
    id: 'vip-gold',
    labelEn: 'Royal Gold',
    labelAr: 'ذهبي ملكي',
    animated: true,
    className: 'sd-banner-vip-animated sd-banner-vip-gold',
  },
  {
    id: 'vip-nebula',
    labelEn: 'Nebula',
    labelAr: 'سديم',
    animated: true,
    className: 'sd-banner-vip-animated sd-banner-vip-nebula',
  },
  {
    id: 'vip-plasma',
    labelEn: 'Plasma',
    labelAr: 'بلازما',
    animated: true,
    className: 'sd-banner-vip-animated sd-banner-vip-plasma',
  },
  {
    id: 'vip-inferno',
    labelEn: 'Inferno',
    labelAr: 'جحيم',
    animated: true,
    className: 'sd-banner-vip-animated sd-banner-vip-inferno',
  },
];

export function isSharePageMediaUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'tenor.com' ||
      host === 'www.tenor.com' ||
      host === 'giphy.com' ||
      host === 'www.giphy.com' ||
      host === 'imgur.com' ||
      host === 'www.imgur.com'
    );
  } catch {
    return false;
  }
}

export function isAnimatedBannerUrl(url?: string): boolean {
  if (!url) return false;
  const trimmed = url.trim().toLowerCase();
  if (trimmed.startsWith('data:image/gif;base64,')) return true;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'tenor.com' ||
      host === 'www.tenor.com' ||
      host === 'giphy.com' ||
      host === 'www.giphy.com'
    ) {
      return true;
    }
    return parsed.pathname.endsWith('.gif');
  } catch {
    return false;
  }
}

export function isSafeBannerSrc(url?: string, allowAnimated = true): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (isSharePageMediaUrl(trimmed)) return false;
  if (!allowAnimated && isAnimatedBannerUrl(trimmed)) return false;
  return isSafeAvatarSrc(trimmed);
}

export function ProfileBanner({
  bannerUrl,
  bannerStyle,
  isVip,
  className = 'h-28 sm:h-36',
  children,
}: {
  bannerUrl?: string;
  bannerStyle?: string;
  isVip: boolean;
  className?: string;
  children?: ReactNode;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const safeImg = isVip && isSafeBannerSrc(bannerUrl, true) && bannerUrl !== failedSrc ? bannerUrl?.trim() : null;
  const vipPreset = isVip
    ? VIP_ANIMATED_BANNER_PRESETS.find((p) => p.id === bannerStyle)
    : undefined;
  const staticPreset =
    STATIC_BANNER_PRESETS.find((p) => p.id === bannerStyle) || STATIC_BANNER_PRESETS[0];

  if (safeImg) {
    return (
      <div className={`relative w-full overflow-hidden bg-slate-900 ${className}`}>
        <img
          src={safeImg}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover object-center"
          onError={() => setFailedSrc(safeImg)}
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-black/15" />
        {children}
      </div>
    );
  }

  if (vipPreset) {
    return (
      <div className={`relative w-full overflow-hidden ${vipPreset.className || ''} ${className}`}>
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/30 via-transparent to-transparent" />
        {children}
      </div>
    );
  }

  return (
    <div
      className={`relative w-full overflow-hidden ${className}`}
      style={staticPreset.style}
    >
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/20 via-transparent to-transparent" />
      {children}
    </div>
  );
}
