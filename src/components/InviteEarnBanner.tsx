import { useState } from 'react';
import { X } from 'lucide-react';
import type { Lang } from '../types/steamdrop';

const DISMISS_KEY = 'sd_invite_banner_v5_dismissed';

interface InviteEarnBannerProps {
  lang: Lang;
  onOpenInvite: () => void;
}

function CoinsNetworkArtwork() {
  return (
    <div className="sd-invite-coins relative h-[76px] w-[104px] shrink-0 select-none sm:h-[96px] sm:w-[136px]">
      {/* Warm animated golden halo */}
      <div
        aria-hidden="true"
        className="sd-glow-pulse pointer-events-none absolute inset-1 rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(245, 183, 49, 0.42) 0%, rgba(56, 189, 248, 0.14) 52%, transparent 76%)',
        }}
      />
      <svg
        viewBox="0 0 140 104"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="relative z-10 h-full w-full overflow-visible drop-shadow-[0_8px_16px_rgba(245,183,49,0.28)]"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="sdGoldCoinFace" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FEF08A" />
            <stop offset="45%" stopColor="#F5B731" />
            <stop offset="100%" stopColor="#B45309" />
          </linearGradient>
          <linearGradient id="sdGoldRim" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FDE68A" />
            <stop offset="100%" stopColor="#92400E" />
          </linearGradient>
          <linearGradient id="sdGoldLine" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stopColor="#F5B731" stopOpacity="0.3" />
            <stop offset="50%" stopColor="#FEF08A" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.7" />
          </linearGradient>
        </defs>

        {/* Glowing referral connector lines */}
        <path
          d="M33 38 L70 20 L107 38 M33 38 L52 54 M107 38 L88 54 M70 20 L70 46"
          stroke="url(#sdGoldLine)"
          strokeWidth="1.6"
          strokeLinecap="round"
        />

        {/* User network nodes */}
        <g className="sd-invite-node" style={{ animationDelay: '0s' }}>
          <circle cx="70" cy="18" r="11.5" fill="#17253B" stroke="#FDE047" strokeWidth="1.7" />
          <circle cx="70" cy="15" r="3.4" fill="#FEF08A" />
          <path d="M63.5 23.5c1.1-3 3.7-4.5 6.5-4.5s5.4 1.5 6.5 4.5" stroke="#FEF08A" strokeWidth="1.8" strokeLinecap="round" />
        </g>
        <g className="sd-invite-node" style={{ animationDelay: '0.7s' }}>
          <circle cx="31" cy="37" r="9.5" fill="#17253B" stroke="#F5B731" strokeWidth="1.5" />
          <circle cx="31" cy="34.5" r="2.8" fill="#FDE68A" />
          <path d="M25.8 41.6c.9-2.4 2.9-3.6 5.2-3.6s4.3 1.2 5.2 3.6" stroke="#FDE68A" strokeWidth="1.6" strokeLinecap="round" />
        </g>
        <g className="sd-invite-node" style={{ animationDelay: '1.3s' }}>
          <circle cx="109" cy="37" r="9.5" fill="#17253B" stroke="#38BDF8" strokeWidth="1.5" />
          <circle cx="109" cy="34.5" r="2.8" fill="#BAE6FD" />
          <path d="M103.8 41.6c.9-2.4 2.9-3.6 5.2-3.6s4.3 1.2 5.2 3.6" stroke="#BAE6FD" strokeWidth="1.6" strokeLinecap="round" />
        </g>

        {/* Center coin stack */}
        <g>
          <ellipse cx="70" cy="84" rx="22" ry="7.2" fill="#92400E" />
          <rect x="48" y="76" width="44" height="8" fill="url(#sdGoldRim)" />
          <ellipse cx="70" cy="76" rx="22" ry="7.2" fill="url(#sdGoldCoinFace)" stroke="#FEF3C7" strokeWidth="0.9" />

          <rect x="48" y="66" width="44" height="8" fill="url(#sdGoldRim)" />
          <ellipse cx="70" cy="66" rx="22" ry="7.2" fill="url(#sdGoldCoinFace)" stroke="#FEF3C7" strokeWidth="0.9" />

          <rect x="48" y="56" width="44" height="8" fill="url(#sdGoldRim)" />
          <ellipse cx="70" cy="56" rx="22" ry="7.2" fill="url(#sdGoldCoinFace)" stroke="#FEF9C3" strokeWidth="1.2" />
          <text
            x="70"
            y="59.5"
            textAnchor="middle"
            fontSize="10"
            fontWeight="900"
            fill="#78350F"
            fontFamily="ui-sans-serif, system-ui, sans-serif"
          >
            $
          </text>
        </g>

        {/* Left tilted $ coin */}
        <g transform="rotate(-12 42 78)">
          <circle cx="42" cy="78" r="18" fill="url(#sdGoldRim)" />
          <circle cx="42" cy="76" r="16.5" fill="url(#sdGoldCoinFace)" stroke="#FEF9C3" strokeWidth="1.3" />
          <circle cx="42" cy="76" r="12.5" fill="none" stroke="#B45309" strokeOpacity="0.45" strokeWidth="1.2" />
          <text
            x="42"
            y="82"
            textAnchor="middle"
            fontSize="17"
            fontWeight="900"
            fill="#78350F"
            fontFamily="ui-sans-serif, system-ui, sans-serif"
          >
            $
          </text>
        </g>

        {/* Right prominent 5$ coin */}
        <g transform="rotate(9 98 79)">
          <circle cx="98" cy="79" r="19" fill="url(#sdGoldRim)" />
          <circle cx="98" cy="77" r="17.5" fill="url(#sdGoldCoinFace)" stroke="#FEF9C3" strokeWidth="1.5" />
          <circle cx="98" cy="77" r="13.5" fill="none" stroke="#92400E" strokeOpacity="0.5" strokeWidth="1.3" />
          <text
            x="98"
            y="83"
            textAnchor="middle"
            fontSize="14.5"
            fontWeight="900"
            fill="#78350F"
            fontFamily="ui-sans-serif, system-ui, sans-serif"
          >
            5$
          </text>
        </g>

        {/* Animated sparkles */}
        <path
          className="sd-invite-sparkle"
          style={{ animationDelay: '0s' }}
          d="M17 58l1.6 4 4 1.6-4 1.6-1.6 4-1.6-4-4-1.6 4-1.6 1.6-4z"
          fill="#FEF08A"
        />
        <path
          className="sd-invite-sparkle"
          style={{ animationDelay: '0.9s' }}
          d="M124 62l1.8 4.4 4.4 1.8-4.4 1.8-1.8 4.4-1.8-4.4-4.4-1.8 4.4-1.8 1.8-4.4z"
          fill="#7DD3FC"
        />
        <path
          className="sd-invite-sparkle"
          style={{ animationDelay: '1.6s' }}
          d="M52 24l1.2 3 3 1.2-3 1.2-1.2 3-1.2-3-3-1.2 3-1.2 1.2-3z"
          fill="#FDE047"
        />
        <path
          className="sd-invite-sparkle"
          style={{ animationDelay: '0.45s' }}
          d="M92 22l1.2 2.8 2.8 1.2-2.8 1.2-1.2 2.8-1.2-2.8-2.8-1.2 2.8-1.2 1.2-2.8z"
          fill="#FEF9C3"
        />
      </svg>
    </div>
  );
}

export function InviteEarnBanner({ lang, onOpenInvite }: InviteEarnBannerProps) {
  const ar = lang === 'ar';
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });

  if (dismissed) return null;

  const handleDismiss = () => {
    setDismissed(true);
    try {
      window.localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // ignore storage errors
    }
  };

  return (
    <div
      role="region"
      aria-label={ar ? 'عرض ادعُ واكسب 5 دولار' : 'Invite and Earn $5 promotion'}
      className="sd-fade-up sd-invite-border-wrap relative rounded-2xl p-[1.5px] shadow-[0_18px_46px_-22px_rgba(56,189,248,0.55)]"
    >
      <div className="sd-invite-card-bg sd-invite-sweep relative overflow-hidden rounded-[14.5px] px-4 py-3.5 sm:px-6 sm:py-4">
        {/* Drifting multi-color ambient glows */}
        <div
          aria-hidden="true"
          className="sd-invite-orb-drift pointer-events-none absolute -left-16 -top-16 h-44 w-56 rounded-full"
          style={{
            background: 'radial-gradient(circle, rgba(245, 183, 49, 0.22) 0%, transparent 72%)',
          }}
        />
        <div
          aria-hidden="true"
          className="sd-invite-orb-drift pointer-events-none absolute -bottom-16 -right-12 h-44 w-60 rounded-full"
          style={{
            animationDelay: '2.2s',
            background: 'radial-gradient(circle, rgba(56, 189, 248, 0.24) 0%, transparent 72%)',
          }}
        />

        {/* Subtle circuit-board tech traces in corners */}
        <svg
          aria-hidden="true"
          viewBox="0 0 260 110"
          fill="none"
          className="pointer-events-none absolute inset-y-0 start-0 h-full w-auto opacity-30"
        >
          <path d="M0 24H46L62 40H96" stroke="#38BDF8" strokeWidth="1" />
          <path d="M0 84H34L54 64H84" stroke="#14C8A5" strokeWidth="1" />
          <circle cx="96" cy="40" r="2.2" fill="#38BDF8" />
          <circle cx="84" cy="64" r="2.2" fill="#14C8A5" />
          <path d="M24 0V14L38 28" stroke="#F5B731" strokeOpacity="0.6" strokeWidth="1" />
        </svg>
        <svg
          aria-hidden="true"
          viewBox="0 0 260 110"
          fill="none"
          className="pointer-events-none absolute inset-y-0 end-0 h-full w-auto -scale-x-100 opacity-30"
        >
          <path d="M0 20H54L70 36H112" stroke="#38BDF8" strokeWidth="1" />
          <path d="M0 76H40L58 58H92" stroke="#A78BFA" strokeWidth="1" />
          <circle cx="112" cy="36" r="2.2" fill="#38BDF8" />
          <circle cx="92" cy="58" r="2.2" fill="#A78BFA" />
        </svg>

        {/* Close button */}
        <button
          type="button"
          onClick={handleDismiss}
          aria-label={ar ? 'إغلاق الإعلان' : 'Dismiss banner'}
          className="absolute end-2.5 top-2.5 z-20 inline-flex h-7 w-7 items-center justify-center rounded-full border border-white/20 bg-[#0B1626]/80 text-slate-300 backdrop-blur-sm transition hover:border-[#38BDF8]/60 hover:text-white sm:end-3.5 sm:top-3.5 sm:h-8 sm:w-8"
        >
          <X className="h-3.5 w-3.5 sm:h-4 sm:w-4" strokeWidth={2.2} />
        </button>

        {/* Main responsive content */}
        <div className="relative z-10 flex flex-col items-center gap-3 pe-5 sm:flex-row sm:justify-between sm:gap-5 sm:pe-8">
          <div className="flex w-full items-center gap-3 sm:w-auto sm:gap-5">
            <CoinsNetworkArtwork />

            <div className="min-w-0 flex-1 space-y-1 text-start">
              <p className="font-display text-base font-black leading-snug tracking-tight text-white sm:text-xl md:text-2xl">
                {ar ? (
                  <>
                    <span aria-hidden="true" className="me-1.5 inline-block motion-safe:animate-bounce" style={{ animationDuration: '2.6s' }}>
                      💰
                    </span>
                    ادعُ 1000 شخص واكسب{' '}
                    <span className="sd-invite-gold-text inline-block font-black">5$</span>
                  </>
                ) : (
                  <>
                    <span aria-hidden="true" className="me-1.5 inline-block motion-safe:animate-bounce" style={{ animationDuration: '2.6s' }}>
                      💰
                    </span>
                    Invite 1,000 friends &amp; earn{' '}
                    <span className="sd-invite-gold-text inline-block font-black">$5</span>
                  </>
                )}
              </p>
              <p className="text-xs font-medium text-sky-100/80 sm:text-sm">
                {ar
                  ? 'شارك رابطك مع أصدقائك وابدأ بجمع الأرباح فوراً!'
                  : 'Share your link with friends & start earning now!'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenInvite}
            className="sd-invite-cta sd-sheen sd-press inline-flex h-10 w-full shrink-0 items-center justify-center rounded-xl px-6 text-xs font-black text-[#061829] transition hover:brightness-110 sm:h-11 sm:w-auto sm:px-7 sm:text-sm"
          >
            {ar ? 'شوف التفاصيل' : 'View Details'}
          </button>
        </div>
      </div>
    </div>
  );
}
