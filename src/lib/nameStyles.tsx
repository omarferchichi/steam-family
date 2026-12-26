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

export function isSafeAvatarSrc(url?: string): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (/^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/]+=*$/.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export interface AvatarFramePreset {
  id: string;
  labelEn: string;
  labelAr: string;
  kind: 'color' | 'shape' | 'design';
  accentColor: string;
}

export const VIP_AVATAR_FRAMES: AvatarFramePreset[] = [
  { id: 'frame:gold-royal', labelEn: 'Royal Crown', labelAr: 'تاج ملكي', kind: 'shape', accentColor: '#F5B731' },
  { id: 'frame:cyber-hud', labelEn: 'Cyber HUD', labelAr: 'سايبر تقني', kind: 'design', accentColor: '#14C8A5' },
  { id: 'frame:rainbow-prism', labelEn: 'Rainbow Glow', labelAr: 'طيف ألوان', kind: 'color', accentColor: '#38BDF8' },
  { id: 'frame:inferno', labelEn: 'Inferno Flame', labelAr: 'لهب ناري', kind: 'shape', accentColor: '#F97316' },
  { id: 'frame:plasma-volt', labelEn: 'Plasma Volt', labelAr: 'صاعقة بلازما', kind: 'design', accentColor: '#22D3EE' },
  { id: 'frame:nebula-crown', labelEn: 'Nebula Stars', labelAr: 'نجوم السديم', kind: 'design', accentColor: '#C084FC' },
  { id: 'frame:emerald-dragon', labelEn: 'Winged Crest', labelAr: 'أجنحة الزمرد', kind: 'shape', accentColor: '#10B981' },
  { id: 'frame:crimson-rose', labelEn: 'Ruby Ornate', labelAr: 'ياقوت مزخرف', kind: 'design', accentColor: '#F43F5E' },
  { id: 'frame:diamond-frost', labelEn: 'Frost Crystal', labelAr: 'كريستال جليدي', kind: 'shape', accentColor: '#7DD3FC' },
  { id: 'frame:shadow-eclipse', labelEn: 'Shadow Eclipse', labelAr: 'كسوف داكن', kind: 'color', accentColor: '#8B5CF6' },
];

export const VIP_AVATAR_FRAME_IDS = VIP_AVATAR_FRAMES.map((f) => f.id);

export function findAvatarFramePreset(frame?: string): AvatarFramePreset | undefined {
  const trimmed = (frame || '').trim();
  if (!trimmed) return undefined;
  return VIP_AVATAR_FRAMES.find((f) => f.id === trimmed);
}

export function isBuiltinAvatarFrame(frame?: string): boolean {
  return Boolean(findAvatarFramePreset(frame));
}

export function isSafeAvatarFrameSrc(frame?: string): boolean {
  if (!frame) return false;
  const trimmed = frame.trim();
  if (isBuiltinAvatarFrame(trimmed)) return true;
  if (isSharePageMediaUrl(trimmed)) return false;
  return isSafeAvatarSrc(trimmed);
}

function BuiltinAvatarFrameOverlay({ frameId }: { frameId: string }) {
  const uid = frameId.replace(/[^a-z0-9]/gi, '');
  switch (frameId) {
    case 'frame:gold-royal':
      return (
        <svg
          viewBox="0 0 100 100"
          aria-hidden="true"
          className="sd-frame-pulse pointer-events-none absolute -inset-[14%] z-20 h-[128%] w-[128%] overflow-visible select-none"
        >
          <defs>
            <linearGradient id={`g-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FEF08A" />
              <stop offset="45%" stopColor="#F5B731" />
              <stop offset="100%" stopColor="#B45309" />
            </linearGradient>
          </defs>
          <circle cx="50" cy="50" r="41" fill="none" stroke={`url(#g-${uid})`} strokeWidth="4.2" />
          <circle cx="50" cy="50" r="44.2" fill="none" stroke="#FDE68A" strokeWidth="1" strokeDasharray="4 4" className="sd-frame-spin" />
          {/* Royal Crown perched at top rim */}
          <path
            d="M35 12 L39 3 L45 8 L50 1 L55 8 L61 3 L65 12 Z"
            fill={`url(#g-${uid})`}
            stroke="#FFFBEB"
            strokeWidth="0.9"
            strokeLinejoin="round"
          />
          <circle cx="50" cy="8.5" r="1.4" fill="#EF4444" />
          <circle cx="42" cy="9.5" r="1.1" fill="#38BDF8" />
          <circle cx="58" cy="9.5" r="1.1" fill="#38BDF8" />
          {/* Bottom filigree gem */}
          <polygon points="50,87 53.5,91 50,95 46.5,91" fill="#FDE047" stroke="#78350F" strokeWidth="0.8" />
        </svg>
      );

    case 'frame:cyber-hud':
      return (
        <svg
          viewBox="0 0 100 100"
          aria-hidden="true"
          className="pointer-events-none absolute -inset-[13%] z-20 h-[126%] w-[126%] overflow-visible select-none"
          style={{ filter: 'drop-shadow(0 0 5px rgba(20, 200, 165, 0.72))' }}
        >
          <defs>
            <linearGradient id={`g-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#14C8A5" />
              <stop offset="50%" stopColor="#38BDF8" />
              <stop offset="100%" stopColor="#8B5CF6" />
            </linearGradient>
          </defs>
          <circle cx="50" cy="50" r="41.2" fill="none" stroke={`url(#g-${uid})`} strokeWidth="3.6" />
          <circle cx="50" cy="50" r="45.5" fill="none" stroke="#5CF2D6" strokeWidth="1.4" strokeDasharray="14 6 4 6" className="sd-frame-spin" />
          {/* HUD corner brackets */}
          <path d="M12 28 V14 H26 M74 14 H88 V28 M12 72 V86 H26 M74 86 H88 V72" fill="none" stroke="#5CF2D6" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="50" cy="7.5" r="1.6" fill="#5CF2D6" />
          <circle cx="50" cy="92.5" r="1.6" fill="#A78BFA" />
        </svg>
      );

    case 'frame:rainbow-prism':
      return (
        <svg
          viewBox="0 0 100 100"
          aria-hidden="true"
          className="pointer-events-none absolute -inset-[12%] z-20 h-[124%] w-[124%] overflow-visible select-none"
          style={{ filter: 'drop-shadow(0 0 6px rgba(56, 189, 248, 0.65))' }}
        >
          <defs>
            <linearGradient id={`g-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#F43F5E" />
              <stop offset="22%" stopColor="#F59E0B" />
              <stop offset="48%" stopColor="#10B981" />
              <stop offset="74%" stopColor="#38BDF8" />
              <stop offset="100%" stopColor="#A855F7" />
            </linearGradient>
          </defs>
          <circle cx="50" cy="50" r="41.8" fill="none" stroke={`url(#g-${uid})`} strokeWidth="4.4" className="sd-frame-spin" />
          <circle cx="50" cy="50" r="45.2" fill="none" stroke="#FFFFFF" strokeOpacity="0.6" strokeWidth="1" strokeDasharray="3 9" className="sd-frame-spin-reverse" />
          {/* 4-point prism glints */}
          <path d="M18 16 L19.5 19.5 L23 21 L19.5 22.5 L18 26 L16.5 22.5 L13 21 L16.5 19.5 Z" fill="#FFFFFF" />
          <path d="M82 74 L83.5 77.5 L87 79 L83.5 80.5 L82 84 L80.5 80.5 L77 79 L80.5 77.5 Z" fill="#FEF08A" />
        </svg>
      );

    case 'frame:inferno':
      return (
        <svg
          viewBox="0 0 100 100"
          aria-hidden="true"
          className="sd-frame-flicker pointer-events-none absolute -inset-[14%] z-20 h-[128%] w-[128%] overflow-visible select-none"
        >
          <defs>
            <linearGradient id={`g-${uid}`} x1="0%" y1="100%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#991B1B" />
              <stop offset="45%" stopColor="#EF4444" />
              <stop offset="80%" stopColor="#F97316" />
              <stop offset="100%" stopColor="#FDE047" />
            </linearGradient>
          </defs>
          <circle cx="50" cy="50" r="41" fill="none" stroke={`url(#g-${uid})`} strokeWidth="4.4" />
          {/* Flame tongues around rim */}
          <path
            d="M44 10 C46 3 50 1 50 1 C52 5 55 3 56 10 C52 8 48 8 44 10 Z"
            fill="#FDE047"
            stroke="#EA580C"
            strokeWidth="0.9"
          />
          <path d="M8 54 C3 47 7 38 11 35 C10 43 12 48 8 54 Z" fill="#FB923C" />
          <path d="M92 54 C97 47 93 38 89 35 C90 43 88 48 92 54 Z" fill="#FB923C" />
          <circle cx="24" cy="18" r="1.7" fill="#FDE047" />
          <circle cx="77" cy="20" r="1.5" fill="#FB923C" />
          <circle cx="50" cy="91.5" r="2" fill="#EF4444" />
        </svg>
      );

    case 'frame:plasma-volt':
      return (
        <svg
          viewBox="0 0 100 100"
          aria-hidden="true"
          className="pointer-events-none absolute -inset-[13%] z-20 h-[126%] w-[126%] overflow-visible select-none"
          style={{ filter: 'drop-shadow(0 0 6px rgba(34, 211, 238, 0.8))' }}
        >
          <defs>
            <linearGradient id={`g-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#67E8F9" />
              <stop offset="50%" stopColor="#0EA5E9" />
              <stop offset="100%" stopColor="#6366F1" />
            </linearGradient>
          </defs>
          <circle cx="50" cy="50" r="41" fill="none" stroke={`url(#g-${uid})`} strokeWidth="3.8" />
          <circle cx="50" cy="50" r="44.8" fill="none" stroke="#67E8F9" strokeWidth="1.3" strokeDasharray="10 8" className="sd-frame-spin-reverse" />
          {/* Twin lightning bolts on sides */}
          <polygon points="10,41 5,50 10,50 7,59 14,49 9,49" fill="#FEF08A" stroke="#0284C7" strokeWidth="0.7" />
          <polygon points="90,41 86,49 91,49 88,59 95,50 90,50" fill="#FEF08A" stroke="#0284C7" strokeWidth="0.7" />
        </svg>
      );

    case 'frame:nebula-crown':
      return (
        <svg
          viewBox="0 0 100 100"
          aria-hidden="true"
          className="pointer-events-none absolute -inset-[13%] z-20 h-[126%] w-[126%] overflow-visible select-none"
          style={{ filter: 'drop-shadow(0 0 6px rgba(192, 132, 252, 0.72))' }}
        >
          <defs>
            <linearGradient id={`g-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#F472B6" />
              <stop offset="50%" stopColor="#A855F7" />
              <stop offset="100%" stopColor="#38BDF8" />
            </linearGradient>
          </defs>
          <circle cx="50" cy="50" r="41" fill="none" stroke={`url(#g-${uid})`} strokeWidth="4" />
          <circle cx="50" cy="50" r="45.2" fill="none" stroke="#F9A8D4" strokeWidth="1.1" strokeDasharray="2 7" className="sd-frame-spin" />
          {/* Stars & cosmic gem */}
          <path d="M50 3 L51.8 7.5 L56.5 9 L51.8 10.5 L50 15 L48.2 10.5 L43.5 9 L48.2 7.5 Z" fill="#FEF08A" />
          <circle cx="20" cy="24" r="1.8" fill="#F9A8D4" />
          <circle cx="81" cy="27" r="1.6" fill="#7DD3FC" />
          <circle cx="22" cy="78" r="1.6" fill="#C084FC" />
          <circle cx="79" cy="76" r="1.9" fill="#FEF08A" />
        </svg>
      );

    case 'frame:emerald-dragon':
      return (
        <svg
          viewBox="0 0 100 100"
          aria-hidden="true"
          className="pointer-events-none absolute -inset-[15%] z-20 h-[130%] w-[130%] overflow-visible select-none"
          style={{ filter: 'drop-shadow(0 0 5px rgba(16, 185, 129, 0.72))' }}
        >
          <defs>
            <linearGradient id={`g-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#6EE7B7" />
              <stop offset="50%" stopColor="#10B981" />
              <stop offset="100%" stopColor="#047857" />
            </linearGradient>
          </defs>
          <circle cx="50" cy="50" r="40.5" fill="none" stroke={`url(#g-${uid})`} strokeWidth="4" />
          {/* Wing blades on left & right perimeter */}
          <path d="M12 40 L2 32 L7 45 L3 51 L9 54 L6 62 L13 58" fill={`url(#g-${uid})`} stroke="#ECFDF5" strokeWidth="0.7" strokeLinejoin="round" />
          <path d="M88 40 L98 32 L93 45 L97 51 L91 54 L94 62 L87 58" fill={`url(#g-${uid})`} stroke="#ECFDF5" strokeWidth="0.7" strokeLinejoin="round" />
          <polygon points="50,5 54,10.5 50,14 46,10.5" fill="#6EE7B7" stroke="#064E3B" strokeWidth="0.8" />
        </svg>
      );

    case 'frame:crimson-rose':
      return (
        <svg
          viewBox="0 0 100 100"
          aria-hidden="true"
          className="pointer-events-none absolute -inset-[13%] z-20 h-[126%] w-[126%] overflow-visible select-none"
          style={{ filter: 'drop-shadow(0 0 5px rgba(244, 63, 94, 0.7))' }}
        >
          <defs>
            <linearGradient id={`g-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FDA4AF" />
              <stop offset="50%" stopColor="#E11D48" />
              <stop offset="100%" stopColor="#881337" />
            </linearGradient>
          </defs>
          <circle cx="50" cy="50" r="41" fill="none" stroke={`url(#g-${uid})`} strokeWidth="4" />
          <circle cx="50" cy="50" r="44.2" fill="none" stroke="#FB7185" strokeWidth="1.2" strokeDasharray="6 4" />
          {/* Ornate top & bottom ruby petals */}
          <path d="M40 11 C43 6 48 6 50 3 C52 6 57 6 60 11 C55 12 45 12 40 11 Z" fill="#F43F5E" stroke="#FFE4E6" strokeWidth="0.8" />
          <path d="M40 89 C43 94 48 94 50 97 C52 94 57 94 60 89 C55 88 45 88 40 89 Z" fill="#F43F5E" stroke="#FFE4E6" strokeWidth="0.8" />
        </svg>
      );

    case 'frame:diamond-frost':
      return (
        <svg
          viewBox="0 0 100 100"
          aria-hidden="true"
          className="pointer-events-none absolute -inset-[14%] z-20 h-[128%] w-[128%] overflow-visible select-none"
          style={{ filter: 'drop-shadow(0 0 6px rgba(125, 211, 252, 0.78))' }}
        >
          <defs>
            <linearGradient id={`g-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#F0F9FF" />
              <stop offset="50%" stopColor="#38BDF8" />
              <stop offset="100%" stopColor="#0284C7" />
            </linearGradient>
          </defs>
          <circle cx="50" cy="50" r="40.8" fill="none" stroke={`url(#g-${uid})`} strokeWidth="3.8" />
          {/* Cardinal crystal shards */}
          <polygon points="50,2 53.5,9 50,13 46.5,9" fill="#E0F2FE" stroke="#0EA5E9" strokeWidth="0.7" />
          <polygon points="50,98 53.5,91 50,87 46.5,91" fill="#E0F2FE" stroke="#0EA5E9" strokeWidth="0.7" />
          <polygon points="2,50 9,46.5 13,50 9,53.5" fill="#E0F2FE" stroke="#0EA5E9" strokeWidth="0.7" />
          <polygon points="98,50 91,46.5 87,50 91,53.5" fill="#E0F2FE" stroke="#0EA5E9" strokeWidth="0.7" />
        </svg>
      );

    case 'frame:shadow-eclipse':
      return (
        <svg
          viewBox="0 0 100 100"
          aria-hidden="true"
          className="pointer-events-none absolute -inset-[14%] z-20 h-[128%] w-[128%] overflow-visible select-none"
          style={{ filter: 'drop-shadow(0 0 7px rgba(139, 92, 246, 0.8))' }}
        >
          <defs>
            <linearGradient id={`g-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#C4B5FD" />
              <stop offset="45%" stopColor="#7C3AED" />
              <stop offset="100%" stopColor="#1E1B4B" />
            </linearGradient>
          </defs>
          <circle cx="50" cy="50" r="41" fill="none" stroke={`url(#g-${uid})`} strokeWidth="4.2" className="sd-frame-spin" />
          {/* Crescent horns curving inward from top corners */}
          <path d="M26 14 C18 9 14 14 14 22 C18 17 22 15 26 14 Z" fill="#C4B5FD" />
          <path d="M74 14 C82 9 86 14 86 22 C82 17 78 15 74 14 Z" fill="#C4B5FD" />
          <circle cx="50" cy="91.5" r="2.2" fill="#A78BFA" />
        </svg>
      );

    default:
      return null;
  }
}

export function UserAvatar({
  name,
  avatarUrl,
  avatarFrame,
  sizeClass = 'h-10 w-10 text-xs',
  className = '',
}: {
  name: string;
  avatarUrl?: string;
  avatarFrame?: string;
  sizeClass?: string;
  className?: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [failedFrameSrc, setFailedFrameSrc] = useState<string | null>(null);
  const initials = (name || 'U').slice(0, 2).toUpperCase();
  const safeUrl =
    !isSharePageMediaUrl(avatarUrl) && isSafeAvatarSrc(avatarUrl) && avatarUrl !== failedSrc
      ? avatarUrl?.trim()
      : null;

  const trimmedFrame = avatarFrame?.trim() || '';
  const builtinFrame = findAvatarFramePreset(trimmedFrame);
  const externalFrameUrl =
    !builtinFrame && isSafeAvatarFrameSrc(trimmedFrame) && trimmedFrame !== failedFrameSrc
      ? trimmedFrame
      : null;

  const core = safeUrl ? (
    <span className={`flex h-full w-full items-center justify-center overflow-hidden rounded-full ${className}`}>
      <img
        src={safeUrl}
        alt={name}
        referrerPolicy="no-referrer"
        className="h-full w-full rounded-full object-cover object-center"
        onError={() => setFailedSrc(safeUrl)}
      />
    </span>
  ) : (
    <span
      className={`flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-[#253042] font-extrabold text-slate-200 ${className}`}
    >
      {initials}
    </span>
  );

  if (!builtinFrame && !externalFrameUrl) {
    return (
      <span className={`relative inline-flex shrink-0 items-center justify-center rounded-full ${sizeClass}`}>
        {core}
      </span>
    );
  }

  return (
    <span className={`relative inline-flex shrink-0 items-center justify-center rounded-full ${sizeClass}`}>
      {core}
      {builtinFrame && <BuiltinAvatarFrameOverlay frameId={builtinFrame.id} />}
      {externalFrameUrl && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -inset-[15%] z-20 block h-[130%] w-[130%] overflow-hidden rounded-full select-none"
          style={{
            WebkitMaskImage:
              'radial-gradient(circle closest-side, transparent 0%, transparent 72%, rgba(0,0,0,0.92) 75%, #000 77%, #000 98.5%, transparent 100%)',
            maskImage:
              'radial-gradient(circle closest-side, transparent 0%, transparent 72%, rgba(0,0,0,0.92) 75%, #000 77%, #000 98.5%, transparent 100%)',
          }}
        >
          <img
            src={externalFrameUrl}
            alt=""
            referrerPolicy="no-referrer"
            className="h-full w-full rounded-full object-cover object-center"
            onError={() => setFailedFrameSrc(externalFrameUrl)}
          />
        </span>
      )}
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
