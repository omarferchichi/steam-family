import type { CSSProperties } from 'react';

export type WheelPrizeValue = 1 | 2 | 3 | 4;

export interface WheelPrizeMeta {
  value: WheelPrizeValue;
  chance: string;
  swatch: string;
  ring: string;
  text: string;
  labelGradId: string;
}

// Visual slices are 12 equal 30° wedges (3 per prize value) matching the user's artwork.
// Actual server-side odds remain exact: 1 = 80%, 2 = 12%, 3 = 5%, 4 = 3%.
export const WHEEL_PRIZE_META: WheelPrizeMeta[] = [
  {
    value: 1,
    chance: '80%',
    swatch: 'linear-gradient(135deg, #22D3EE 0%, #0891B2 100%)',
    ring: '#67E8F9',
    text: '#ECFEFF',
    labelGradId: 'wl-cyan',
  },
  {
    value: 2,
    chance: '12%',
    swatch: 'linear-gradient(135deg, #A855F7 0%, #6D28D9 100%)',
    ring: '#D8B4FE',
    text: '#F5F3FF',
    labelGradId: 'wl-purple',
  },
  {
    value: 3,
    chance: '5%',
    swatch: 'linear-gradient(135deg, #FDE047 0%, #F59E0B 100%)',
    ring: '#FEF08A',
    text: '#451A03',
    labelGradId: 'wl-gold',
  },
  {
    value: 4,
    chance: '3%',
    swatch: 'linear-gradient(135deg, #1E3A5F 0%, #0B1528 100%)',
    ring: '#38BDF8',
    text: '#FDE047',
    labelGradId: 'wl-navy',
  },
];

export interface WheelSegment {
  index: number;
  value: WheelPrizeValue;
  startAngle: number;
  endAngle: number;
  gradId: string;
  chevronColor: string;
  emblem: 'coin' | 'star';
  textColor: string;
  accentStroke: string;
}

// Repeating 4-color sequence from the artwork: Cyan (+1) -> Gold (+3) -> Dark Navy (+4) -> Purple (+2)
const CYCLE: Array<Pick<WheelSegment, 'value' | 'gradId' | 'chevronColor' | 'emblem' | 'textColor' | 'accentStroke'>> = [
  {
    value: 1,
    gradId: 'wl-cyan',
    chevronColor: '#A5F3FC',
    emblem: 'coin',
    textColor: '#052E3C',
    accentStroke: '#22D3EE',
  },
  {
    value: 3,
    gradId: 'wl-gold',
    chevronColor: '#FEF08A',
    emblem: 'star',
    textColor: '#451A03',
    accentStroke: '#FDE047',
  },
  {
    value: 4,
    gradId: 'wl-navy',
    chevronColor: '#38BDF8',
    emblem: 'coin',
    textColor: '#FDE047',
    accentStroke: '#38BDF8',
  },
  {
    value: 2,
    gradId: 'wl-purple',
    chevronColor: '#E9D5FF',
    emblem: 'star',
    textColor: '#FAF5FF',
    accentStroke: '#C084FC',
  },
];

export const WHEEL_SEGMENTS: WheelSegment[] = Array.from({ length: 12 }, (_, i) => {
  const tpl = CYCLE[i % CYCLE.length];
  return {
    index: i,
    startAngle: i * 30,
    endAngle: (i + 1) * 30,
    ...tpl,
  };
});

function polar(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function slicePath(cx: number, cy: number, r: number, startAngle: number, endAngle: number) {
  const s = polar(cx, cy, r, endAngle);
  const e = polar(cx, cy, r, startAngle);
  return `M ${cx} ${cy} L ${s.x} ${s.y} A ${r} ${r} 0 0 0 ${e.x} ${e.y} Z`;
}

// 4-point sparkle star path centered at (0, 0)
function star4Path(outerR: number, innerR: number) {
  return `M 0 ${-outerR} Q ${innerR} ${-innerR} ${outerR} 0 Q ${innerR} ${innerR} 0 ${outerR} Q ${-innerR} ${innerR} ${-outerR} 0 Q ${-innerR} ${-innerR} 0 ${-outerR} Z`;
}

// Decorative floating ember sparks
const SPARKS: Array<{
  top: string;
  left: string;
  size: number;
  color: string;
  dx: string;
  dy: string;
  delay: string;
  dur: string;
}> = [
  { top: '14%', left: '14%', size: 6, color: '#FDE047', dx: '-10px', dy: '-24px', delay: '0s', dur: '2.6s' },
  { top: '10%', left: '66%', size: 7, color: '#FBBF24', dx: '14px', dy: '-22px', delay: '0.5s', dur: '2.9s' },
  { top: '26%', left: '88%', size: 5, color: '#67E8F9', dx: '18px', dy: '-18px', delay: '1.1s', dur: '2.4s' },
  { top: '42%', left: '6%', size: 6, color: '#FDE047', dx: '-16px', dy: '-20px', delay: '0.8s', dur: '3.0s' },
  { top: '76%', left: '86%', size: 7, color: '#F59E0B', dx: '16px', dy: '-26px', delay: '0.3s', dur: '2.7s' },
  { top: '82%', left: '22%', size: 5, color: '#67E8F9', dx: '-14px', dy: '-22px', delay: '1.4s', dur: '2.5s' },
  { top: '60%', left: '92%', size: 5, color: '#C084FC', dx: '12px', dy: '-24px', delay: '1.9s', dur: '3.2s' },
  { top: '22%', left: '26%', size: 4, color: '#FDE047', dx: '-8px', dy: '-20px', delay: '1.6s', dur: '2.3s' },
];

// Outer rim diamond rivets (8 balanced around 360°)
const RIVETS = [22.5, 67.5, 112.5, 157.5, 202.5, 247.5, 292.5, 337.5];

interface StylizedLuckyWheelProps {
  rotation: number;
  spinning: boolean;
  lastPrize: number | null;
}

export function StylizedLuckyWheel({ rotation, spinning, lastPrize }: StylizedLuckyWheelProps) {
  const showWinBurst = !spinning && lastPrize !== null;

  return (
    <div className="relative isolate mx-auto mt-4 flex h-[min(288px,76vw)] w-[min(288px,76vw)] max-w-full select-none items-center justify-center overflow-hidden rounded-full [contain:layout_paint] sm:h-[344px] sm:w-[344px]">
      {/* Soft ambient aura glow (radial-gradient instead of GPU-heavy blur-2xl) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-full transition-opacity duration-500"
        style={{
          background: spinning
            ? 'radial-gradient(circle, rgba(34,211,238,0.28) 0%, rgba(168,85,247,0.18) 46%, rgba(245,185,66,0.12) 66%, transparent 74%)'
            : showWinBurst
            ? 'radial-gradient(circle, rgba(245,185,66,0.34) 0%, rgba(34,211,238,0.2) 50%, rgba(168,85,247,0.12) 66%, transparent 74%)'
            : 'radial-gradient(circle, rgba(34,211,238,0.16) 0%, rgba(109,40,217,0.12) 48%, transparent 72%)',
        }}
      />

      {/* Win shockwave pulse ring */}
      {showWinBurst && (
        <div
          key={`win-ring-${lastPrize}-${Math.round(rotation)}`}
          aria-hidden="true"
          className="sd-wheel-win-ring pointer-events-none absolute inset-8 rounded-full border-4 border-[#FDE047]"
        />
      )}

      {/* Drifting smoke clouds + curved tire-track drift streaks */}
      <svg
        aria-hidden="true"
        viewBox="0 0 360 360"
        className="pointer-events-none absolute inset-0 h-full w-full overflow-hidden"
      >
        <defs>
          <radialGradient id="wl-smoke-l" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#94A3B8" stopOpacity="0.45" />
            <stop offset="65%" stopColor="#64748B" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#334155" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="wl-tread-grad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#1E293B" stopOpacity="0.92" />
            <stop offset="55%" stopColor="#0F172A" stopOpacity="0.82" />
            <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.22" />
          </linearGradient>
        </defs>

        {/* Billowing soft smoke puffs */}
        <g className={spinning ? 'sd-wheel-smoke-fast' : 'sd-wheel-smoke'}>
          <circle cx="56" cy="212" r="34" fill="url(#wl-smoke-l)" />
          <circle cx="72" cy="252" r="28" fill="url(#wl-smoke-l)" />
          <circle cx="298" cy="112" r="32" fill="url(#wl-smoke-l)" />
          <circle cx="312" cy="236" r="30" fill="url(#wl-smoke-l)" />
          <circle cx="268" cy="296" r="28" fill="url(#wl-smoke-l)" />
        </g>

        {/* Outer curved drift tread strokes (rotating gently when idle, fast when spinning) */}
        <g className={spinning ? 'sd-wheel-arc-fast' : 'sd-wheel-arc-slow'}>
          <path
            d="M 294 64 A 150 150 0 0 1 322 238"
            fill="none"
            stroke="url(#wl-tread-grad)"
            strokeWidth="12"
            strokeDasharray="6 6"
            strokeLinecap="butt"
            opacity="0.72"
          />
          <path
            d="M 66 296 A 150 150 0 0 1 36 164"
            fill="none"
            stroke="url(#wl-tread-grad)"
            strokeWidth="11"
            strokeDasharray="5 6"
            strokeLinecap="butt"
            opacity="0.64"
          />
          {/* Electric cyan speed streak */}
          <path
            d="M 102 42 A 156 156 0 0 1 174 24"
            fill="none"
            stroke="#22D3EE"
            strokeWidth="3"
            strokeLinecap="round"
            opacity="0.88"
          />
        </g>

        <g className={spinning ? 'sd-wheel-arc-rev-fast' : 'sd-wheel-arc-rev-slow'}>
          <path
            d="M 258 318 A 156 156 0 0 1 112 316"
            fill="none"
            stroke="#F5B942"
            strokeWidth="2.5"
            strokeLinecap="round"
            opacity="0.72"
          />
          <path
            d="M 304 282 A 164 164 0 0 1 334 196"
            fill="none"
            stroke="#22D3EE"
            strokeWidth="2.5"
            strokeLinecap="round"
            opacity="0.75"
          />
        </g>
      </svg>

      {/* Floating golden & cyan spark particles */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-full">
        {SPARKS.map((sp, i) => (
          <span
            key={i}
            className="sd-wheel-spark absolute rounded-full"
            style={
              {
                top: sp.top,
                left: sp.left,
                width: `${sp.size}px`,
                height: `${sp.size}px`,
                background: `radial-gradient(circle, #FFF 0%, ${sp.color} 65%, transparent 100%)`,
                animationDelay: sp.delay,
                '--spark-x': sp.dx,
                '--spark-y': sp.dy,
                '--spark-dur': spinning ? '0.9s' : sp.dur,
              } as CSSProperties
            }
          />
        ))}
      </div>

      {/* Main Wheel Container */}
      <div className="relative h-[238px] w-[238px] sm:h-[282px] sm:w-[282px]">
        {/* Static outer metallic bezel ring (stays crisp while slices spin) */}
        <svg
          aria-hidden="true"
          viewBox="0 0 280 280"
          className="pointer-events-none absolute inset-0 z-10 h-full w-full"
        >
          <defs>
            <linearGradient id="wl-bezel" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#22D3EE" />
              <stop offset="30%" stopColor="#0F172A" />
              <stop offset="68%" stopColor="#38BDF8" />
              <stop offset="100%" stopColor="#0B1120" />
            </linearGradient>
          </defs>
          <circle cx="140" cy="140" r="136" fill="none" stroke="url(#wl-bezel)" strokeWidth="7" />
          <circle cx="140" cy="140" r="127" fill="none" stroke="#0B1120" strokeWidth="9" />
          <circle cx="140" cy="140" r="122" fill="none" stroke="#38BDF8" strokeOpacity="0.4" strokeWidth="1.5" />
          {/* Gold diamond rivets around bezel */}
          {RIVETS.map((ang) => {
            const p = polar(140, 140, 127.5, ang);
            return (
              <g key={ang} transform={`translate(${p.x} ${p.y}) rotate(45)`}>
                <rect
                  x="-3"
                  y="-3"
                  width="6"
                  height="6"
                  rx="0.8"
                  fill={ang % 90 === 22.5 ? '#FDE047' : '#67E8F9'}
                  stroke="#0B1120"
                  strokeWidth="0.9"
                />
              </g>
            );
          })}
        </svg>

        {/* Rotating 12-wedge glossy SVG wheel */}
        <svg
          viewBox="0 0 280 280"
          className="h-full w-full"
          style={{
            transform: `rotate(${rotation}deg)`,
            transition: spinning
              ? 'transform 3.8s cubic-bezier(0.14, 0.72, 0.12, 1)'
              : 'transform 0.35s ease-out',
            willChange: spinning ? 'transform' : 'auto',
            backfaceVisibility: 'hidden',
          }}
        >
          <defs>
            <linearGradient id="wl-cyan" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#22D3EE" />
              <stop offset="55%" stopColor="#06B6D4" />
              <stop offset="100%" stopColor="#0E7490" />
            </linearGradient>
            <linearGradient id="wl-gold" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#FEF08A" />
              <stop offset="48%" stopColor="#F5B942" />
              <stop offset="100%" stopColor="#D97706" />
            </linearGradient>
            <linearGradient id="wl-purple" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#A855F7" />
              <stop offset="55%" stopColor="#7C3AED" />
              <stop offset="100%" stopColor="#4C1D95" />
            </linearGradient>
            <linearGradient id="wl-navy" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#1E3A5F" />
              <stop offset="55%" stopColor="#111C33" />
              <stop offset="100%" stopColor="#091020" />
            </linearGradient>
            <radialGradient id="wl-coin" cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#FEF9C3" />
              <stop offset="50%" stopColor="#FACC15" />
              <stop offset="100%" stopColor="#CA8A04" />
            </radialGradient>
            <radialGradient id="wl-gloss" cx="35%" cy="22%" r="75%">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.22" />
              <stop offset="48%" stopColor="#FFFFFF" stopOpacity="0.03" />
              <stop offset="100%" stopColor="#000000" stopOpacity="0.18" />
            </radialGradient>
          </defs>

          <circle cx="140" cy="140" r="122" fill="#0B1120" />

          {WHEEL_SEGMENTS.map((seg) => {
            const mid = (seg.startAngle + seg.endAngle) / 2;
            const numPos = polar(140, 140, 74, mid);
            const emblemPos = polar(140, 140, 99, mid);
            const chevPos = polar(140, 140, 114, mid);

            return (
              <g key={seg.index}>
                <path
                  d={slicePath(140, 140, 120, seg.startAngle, seg.endAngle)}
                  fill={`url(#${seg.gradId})`}
                  stroke="#0B1120"
                  strokeWidth="2.4"
                />

                {/* Outer rim glowing chevron arrow */}
                <g transform={`translate(${chevPos.x} ${chevPos.y}) rotate(${mid})`}>
                  <path
                    d="M -4.2 -3.4 L 4.2 -3.4 L 0 3.2 Z"
                    fill={seg.chevronColor}
                    opacity="0.92"
                  />
                </g>

                {/* Coin or 4-point sparkle emblem */}
                <g transform={`translate(${emblemPos.x} ${emblemPos.y})`}>
                  {seg.emblem === 'coin' ? (
                    <>
                      <circle r="7.5" fill="url(#wl-coin)" stroke="#92400E" strokeWidth="1" />
                      <circle r="4.6" fill="none" stroke="#FEF08A" strokeWidth="0.9" opacity="0.85" />
                    </>
                  ) : (
                    <path
                      d={star4Path(6.8, 1.8)}
                      fill={seg.value === 2 ? '#FEF08A' : '#FFFFFF'}
                      opacity="0.95"
                    />
                  )}
                </g>

                {/* Bold prize number */}
                <text
                  x={numPos.x}
                  y={numPos.y}
                  fill={seg.textColor}
                  fontSize="16"
                  fontWeight="900"
                  textAnchor="middle"
                  dominantBaseline="central"
                  transform={`rotate(${mid} ${numPos.x} ${numPos.y})`}
                  style={{ fontVariantNumeric: 'tabular-nums' }}
                >
                  {seg.value}
                </text>
              </g>
            );
          })}

          {/* Subtle glossy sphere overlay across the spinning disk */}
          <circle cx="140" cy="140" r="120" fill="url(#wl-gloss)" pointerEvents="none" />
        </svg>

        {/* Center Metallic Compass-Star Hub (static centering wrapper keeps pulse transform clean) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-1/2 z-20 h-[78px] w-[78px] -translate-x-1/2 -translate-y-1/2 sm:h-[92px] sm:w-[92px]"
        >
          {/* Soft radial glow halo instead of animated drop-shadow filter */}
          <span
            className="sd-wheel-hub-pulse absolute -inset-2 rounded-full"
            style={{
              background:
                'radial-gradient(circle, rgba(103,232,249,0.42) 0%, rgba(56,189,248,0.18) 45%, transparent 72%)',
            }}
          />
          <svg viewBox="0 0 120 120" className="relative h-full w-full">
            <defs>
              <linearGradient id="wl-hub-ring" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#67E8F9" />
                <stop offset="50%" stopColor="#A855F7" />
                <stop offset="100%" stopColor="#38BDF8" />
              </linearGradient>
              <radialGradient id="wl-hub-gem" cx="35%" cy="30%" r="70%">
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="38%" stopColor="#67E8F9" />
                <stop offset="78%" stopColor="#0EA5E9" />
                <stop offset="100%" stopColor="#4C1D95" />
              </radialGradient>
              <linearGradient id="wl-needle" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#E2E8F0" />
                <stop offset="50%" stopColor="#FFFFFF" />
                <stop offset="100%" stopColor="#64748B" />
              </linearGradient>
            </defs>

            {/* Outer metallic base */}
            <circle cx="60" cy="60" r="36" fill="#0F172A" stroke="url(#wl-hub-ring)" strokeWidth="4" />
            <circle cx="60" cy="60" r="28" fill="#1E293B" stroke="#38BDF8" strokeOpacity="0.45" strokeWidth="1.2" />

            {/* 8 compass spikes */}
            {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
              <g key={a} transform={`translate(60 60) rotate(${a})`}>
                <path
                  d={a === 0 ? 'M -7 -10 L 0 -54 L 7 -10 Z' : 'M -4.5 -16 L 0 -27 L 4.5 -16 Z'}
                  fill={a === 0 ? 'url(#wl-needle)' : '#67E8F9'}
                  stroke="#0F172A"
                  strokeWidth="1.2"
                />
              </g>
            ))}

            {/* Glowing cyan/violet center gem */}
            <circle cx="60" cy="60" r="14" fill="url(#wl-hub-gem)" stroke="#0F172A" strokeWidth="2.5" />
            <circle cx="55.5" cy="55.5" r="3.5" fill="#FFFFFF" opacity="0.8" />
          </svg>
        </div>

        {/* Top Faceted Gold/Cyan Pointer (ticks while spinning, zero SVG drop-shadow filter) */}
        <svg
          aria-hidden="true"
          viewBox="0 0 48 44"
          className={`pointer-events-none absolute -top-4 left-1/2 z-30 h-10 w-10 sm:-top-5 sm:h-12 sm:w-12 ${
            spinning ? 'sd-wheel-pointer-tick' : '-translate-x-1/2'
          }`}
        >
          <defs>
            <linearGradient id="wl-ptr-outer" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#67E8F9" />
              <stop offset="50%" stopColor="#0E7490" />
              <stop offset="100%" stopColor="#0F172A" />
            </linearGradient>
            <linearGradient id="wl-ptr-gold" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FEF9C3" />
              <stop offset="55%" stopColor="#F5B942" />
              <stop offset="100%" stopColor="#B45309" />
            </linearGradient>
          </defs>
          <path d="M 4 6 L 44 6 L 24 41 Z" fill="url(#wl-ptr-outer)" stroke="#0B1120" strokeWidth="2" />
          <path d="M 11 10 L 37 10 L 24 34 Z" fill="url(#wl-ptr-gold)" />
          <path d="M 16 12 L 24 12 L 24 29 Z" fill="#FEF9C3" opacity="0.65" />
        </svg>
      </div>
    </div>
  );
}
