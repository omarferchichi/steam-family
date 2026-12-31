import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  Coins,
  Disc3,
  PlayCircle,
  Sparkles,
  Timer,
  Trophy,
} from 'lucide-react';
import { AuthUser, Lang } from '../types/steamdrop';
import { ApiError, apiRequest } from '../lib/api';
import { saveNotificationToFirestore, syncUserStatsToFirestore } from '../lib/firebase';
import {
  StylizedLuckyWheel,
  WHEEL_SEGMENTS,
} from '../components/StylizedLuckyWheel';

// Rewards are unlocked through a local in-app sponsored break instead of a third-party ad network.
const REQUIRED_STAY_SECONDS = 5;
const REQUIRED_STAY_MS = REQUIRED_STAY_SECONDS * 1000;
const PENDING_AD_STORAGE_KEY = 'sd_pending_ad_visit_v2';

type AdMode = 'wheel' | 'store';

interface PendingAdVisit {
  mode: AdMode;
  sessionId: string | null;
  adToken: string | null;
  clickedAt: number;
  leftAt: number | null;
}

interface RewardCelebration {
  id: number;
  points: number;
  xp: number;
  source: AdMode;
}

interface WheelStatus {
  spinsUsedToday: number;
  spinsLimit: number;
  spinsRemaining: number;
  storeAdsToday?: number;
}

interface LuckyWheelPageProps {
  lang: Lang;
  user: AuthUser;
  notice?: string | null;
  onClearNotice?: () => void;
  onUserUpdated: (user: AuthUser) => void;
}

const CONFETTI_PIECES = [
  { left: '8%', delay: '0ms', color: '#14C8A5', size: 'h-2.5 w-2.5' },
  { left: '16%', delay: '90ms', color: '#F5B942', size: 'h-3 w-2' },
  { left: '25%', delay: '40ms', color: '#38BDF8', size: 'h-2.5 w-2.5' },
  { left: '34%', delay: '140ms', color: '#4ADE80', size: 'h-2 w-3' },
  { left: '43%', delay: '70ms', color: '#F5B942', size: 'h-2.5 w-2.5' },
  { left: '52%', delay: '20ms', color: '#14C8A5', size: 'h-3 w-2' },
  { left: '61%', delay: '110ms', color: '#FB7185', size: 'h-2.5 w-2.5' },
  { left: '70%', delay: '50ms', color: '#F5B942', size: 'h-2 w-3' },
  { left: '79%', delay: '130ms', color: '#38BDF8', size: 'h-2.5 w-2.5' },
  { left: '88%', delay: '80ms', color: '#14C8A5', size: 'h-3 w-2' },
  { left: '94%', delay: '30ms', color: '#4ADE80', size: 'h-2.5 w-2.5' },
];

function readPendingVisit(): PendingAdVisit | null {
  try {
    const raw = window.sessionStorage.getItem(PENDING_AD_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingAdVisit>;
    if (
      (parsed.mode !== 'wheel' && parsed.mode !== 'store') ||
      typeof parsed.clickedAt !== 'number'
    ) {
      return null;
    }
    return {
      mode: parsed.mode,
      sessionId: typeof parsed.sessionId === 'string' ? parsed.sessionId : null,
      adToken: typeof parsed.adToken === 'string' ? parsed.adToken : null,
      clickedAt: parsed.clickedAt,
      leftAt: typeof parsed.leftAt === 'number' ? parsed.leftAt : null,
    };
  } catch {
    return null;
  }
}

function writePendingVisit(visit: PendingAdVisit | null) {
  try {
    if (!visit) {
      window.sessionStorage.removeItem(PENDING_AD_STORAGE_KEY);
    } else {
      window.sessionStorage.setItem(PENDING_AD_STORAGE_KEY, JSON.stringify(visit));
    }
  } catch {
    // ignore storage errors
  }
}

// Visual wheel uses 12 equal 30° wedges (3 per prize); server odds remain 1=80%, 2=12%, 3=5%, 4=3%.

export function LuckyWheelPage({
  lang,
  user,
  notice,
  onClearNotice,
  onUserUpdated,
}: LuckyWheelPageProps) {
  const ar = lang === 'ar';

  const [status, setStatus] = useState<{
    spinsUsedToday: number;
    spinsLimit: number;
    spinsRemaining: number;
    storeAdsToday: number;
  }>({
    spinsUsedToday: user.spinsToday ?? 0,
    spinsLimit: 5,
    spinsRemaining: Math.max(0, 5 - (user.spinsToday ?? 0)),
    storeAdsToday: user.storeAdsToday ?? 0,
  });

  // Wheel state
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [lastPrize, setLastPrize] = useState<number | null>(null);
  const [wheelError, setWheelError] = useState<string | null>(null);
  const [wheelWarning, setWheelWarning] = useState<string | null>(null);

  // Instant +1 pt Ad state
  const [adNotice, setAdNotice] = useState<string | null>(null);
  const [adError, setAdError] = useState<string | null>(null);
  const [adWarning, setAdWarning] = useState<string | null>(null);

  // Sponsored break tracking state
  const [waitingMode, setWaitingMode] = useState<AdMode | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [claimingMode, setClaimingMode] = useState<AdMode | null>(null);

  // Celebratory reward popup animation
  const [celebration, setCelebration] = useState<RewardCelebration | null>(null);

  const pendingRef = useRef<PendingAdVisit | null>(null);
  const settlingRef = useRef(false);
  const viewedMsRef = useRef(0);
  const lastTickRef = useRef(0);
  const sessionsRef = useRef<{
    store: { sessionId: string; adToken: string | null } | null;
    wheel: { sessionId: string; adToken: string | null } | null;
  }>({ store: null, wheel: null });

  const triggerCelebration = useCallback((points: number, xp: number, source: AdMode) => {
    setCelebration({ id: Date.now(), points, xp, source });
  }, []);

  useEffect(() => {
    if (!celebration) return;
    const t = window.setTimeout(() => {
      setCelebration((prev) => (prev?.id === celebration.id ? null : prev));
    }, 3200);
    return () => window.clearTimeout(t);
  }, [celebration]);

  const ensureSession = useCallback(async (mode: AdMode) => {
    try {
      const res = await apiRequest<{ sessionId: string; adToken?: string }>('/api/ads/session', {
        method: 'POST',
        body: JSON.stringify({ purpose: mode }),
      });
      const entry = { sessionId: res.sessionId, adToken: res.adToken ?? null };
      sessionsRef.current[mode] = entry;
      return entry;
    } catch {
      return null;
    }
  }, []);

  // Load wheel status and pre-warm server ad sessions
  useEffect(() => {
    apiRequest<WheelStatus>('/api/wheel/status')
      .then((d) => {
        setStatus((prev) => ({
          spinsUsedToday: d.spinsUsedToday,
          spinsLimit: d.spinsLimit,
          spinsRemaining: d.spinsRemaining,
          storeAdsToday: d.storeAdsToday ?? prev.storeAdsToday,
        }));
        void ensureSession('store');
        if (d.spinsRemaining > 0) {
          void ensureSession('wheel');
        }
      })
      .catch(() => {
        void ensureSession('store');
      });
  }, [user.id, ensureSession]);

  const claimRewardForMode = useCallback(
    async (mode: AdMode, savedSessionId: string | null, savedAdToken: string | null) => {
      if (settlingRef.current) return;
      settlingRef.current = true;
      setClaimingMode(mode);
      setWaitingMode(null);
      setElapsedSec(0);
      pendingRef.current = null;
      viewedMsRef.current = 0;
      writePendingVisit(null);

      try {
        let sessionId = savedSessionId || sessionsRef.current[mode]?.sessionId || null;
        let adToken = savedAdToken ?? sessionsRef.current[mode]?.adToken ?? null;
        sessionsRef.current[mode] = null;

        if (!sessionId) {
          const fresh = await ensureSession(mode);
          if (!fresh) {
            throw new Error(
              ar
                ? 'تعذّر بدء جلسة الإعلان، حاول مرة أخرى.'
                : 'Unable to start ad session. Please try again.'
            );
          }
          sessionId = fresh.sessionId;
          adToken = fresh.adToken;
        }

        if (mode === 'store') {
          const res = await apiRequest<{
            rewardPts: number;
            storeAdsToday?: number;
            user: AuthUser;
          }>('/api/store/claim-ad-reward', {
            method: 'POST',
            body: JSON.stringify({ sessionId, adToken, adGranted: true }),
          });
          onUserUpdated(res.user);
          setStatus((prev) => ({
            ...prev,
            storeAdsToday: res.storeAdsToday ?? prev.storeAdsToday + 1,
          }));
          setAdWarning(null);
          setAdError(null);
          setAdNotice(
            ar
              ? `تمت إضافة +${res.rewardPts} نقطة و +5 XP لحسابك!`
              : `Added +${res.rewardPts} pt and +5 XP to your account!`
          );
          triggerCelebration(res.rewardPts, 5, 'store');
          void saveNotificationToFirestore({
            recipientUid: res.user.id,
            actorUid: res.user.id,
            actorName: res.user.displayName || res.user.username,
            type: 'ad_reward',
            title: `+${res.rewardPts} pt Earned!`,
            body: `Rewarded ad completed (#${res.storeAdsToday ?? status.storeAdsToday + 1} today) — +${res.rewardPts} pt & +5 XP.`,
            pointsDelta: res.rewardPts,
          });
          void ensureSession('store');
          return;
        }

        // Lucky Wheel spin — automatically rotates as soon as user returns after 5s!
        setSpinning(true);
        setWheelWarning(null);
        setWheelError(null);
        const res = await apiRequest<{
          prize: 1 | 2 | 3 | 4;
          spinsUsedToday: number;
          spinsLimit: number;
          spinsRemaining: number;
          user: AuthUser;
        }>('/api/wheel/spin', {
          method: 'POST',
          body: JSON.stringify({ sessionId, adToken, adGranted: true }),
        });

        // Persist updated points & XP immediately so nothing is lost on early navigation
        void syncUserStatsToFirestore(res.user.id, {
          xp: res.user.xp,
          level: res.user.level,
          points: res.user.points,
        });

        const matching = WHEEL_SEGMENTS.filter((s) => s.value === res.prize);
        const seg =
          matching[Math.floor(Math.random() * matching.length)] || WHEEL_SEGMENTS[0];
        const mid = (seg.startAngle + seg.endAngle) / 2;
        const targetAngle = 360 * 7 + (360 - mid);
        setRotation((prev) => prev + targetAngle - (prev % 360));

        window.setTimeout(() => {
          setSpinning(false);
          setLastPrize(res.prize);
          setStatus((prev) => ({
            ...prev,
            spinsUsedToday: res.spinsUsedToday,
            spinsLimit: res.spinsLimit,
            spinsRemaining: res.spinsRemaining,
          }));
          onUserUpdated(res.user);
          triggerCelebration(res.prize, 5, 'wheel');
          void saveNotificationToFirestore({
            recipientUid: res.user.id,
            actorUid: res.user.id,
            actorName: res.user.displayName || res.user.username,
            type: 'wheel_win',
            title: `Lucky Wheel: +${res.prize} pt${res.prize > 1 ? 's' : ''}!`,
            body: `Spin ${res.spinsUsedToday}/${res.spinsLimit} awarded +${res.prize} point${res.prize > 1 ? 's' : ''} and +5 XP.`,
            pointsDelta: res.prize,
          });
          if (res.spinsRemaining > 0) {
            void ensureSession('wheel');
          }
        }, 3900);
      } catch (err) {
        setSpinning(false);
        const msg =
          err instanceof ApiError && err.status === 401
            ? ar
              ? 'تعذّر التحقق من الجلسة، حاول مرة أخرى.'
              : 'Session verification failed — please try again.'
            : err instanceof Error
            ? err.message
            : ar
            ? 'تعذّر احتساب المكافأة.'
            : 'Failed to claim reward.';
        if (mode === 'store') setAdError(msg);
        else setWheelError(msg);
        void ensureSession(mode);
      } finally {
        setClaimingMode(null);
        settlingRef.current = false;
      }
    },
    [ar, ensureSession, onUserUpdated, status.storeAdsToday, triggerCelebration]
  );

  const showEarlyReturnWarning = useCallback(
    (mode: AdMode, stayedMs: number) => {
      const stayedSec = Math.max(0, Math.floor(stayedMs / 1000));
      const msg = ar
        ? `رجعت قبل مرور 5 ثوانٍ! بقيت ${stayedSec} ثانية فقط — يجب البقاء داخل الإعلان لمدة 5 ثوانٍ كاملة للحصول على المكافأة.`
        : `You returned before 5 seconds! You only stayed ${stayedSec}s — you must stay in the ad for a full 5 seconds to get your reward.`;
      setWaitingMode(null);
      setElapsedSec(0);
      pendingRef.current = null;
      viewedMsRef.current = 0;
      writePendingVisit(null);
      if (mode === 'store') {
        setAdNotice(null);
        setAdError(null);
        setAdWarning(msg);
      } else {
        setLastPrize(null);
        setWheelError(null);
        setWheelWarning(msg);
      }
    },
    [ar]
  );

  // Resume check if the user returned via full-page navigation (e.g. Android back button)
  useEffect(() => {
    const saved = readPendingVisit();
    if (!saved) return;
    if (Date.now() - saved.clickedAt > 10 * 60 * 1000) {
      writePendingVisit(null);
      return;
    }
    const departedAt = saved.leftAt ?? saved.clickedAt;
    const stayedMs = Date.now() - departedAt;
    if (stayedMs < REQUIRED_STAY_MS) {
      showEarlyReturnWarning(saved.mode, stayedMs);
    } else {
      void claimRewardForMode(saved.mode, saved.sessionId, saved.adToken);
    }
  }, [claimRewardForMode, showEarlyReturnWarning]);

  // Count only visible, focused time inside the sponsored break; reward unlocks after 5 seconds.
  useEffect(() => {
    if (!waitingMode) return;
    viewedMsRef.current = 0;
    lastTickRef.current = performance.now();

    const syncClock = () => {
      lastTickRef.current = performance.now();
    };

    const timer = window.setInterval(() => {
      const p = pendingRef.current;
      if (!p) return;
      const now = performance.now();
      const delta = now - lastTickRef.current;
      lastTickRef.current = now;
      if (document.visibilityState === 'visible' && document.hasFocus()) {
        viewedMsRef.current += delta;
        setElapsedSec(viewedMsRef.current / 1000);
        if (viewedMsRef.current >= REQUIRED_STAY_MS) {
          void claimRewardForMode(p.mode, p.sessionId, p.adToken);
        }
      }
    }, 200);

    document.addEventListener('visibilitychange', syncClock);
    window.addEventListener('blur', syncClock);
    window.addEventListener('focus', syncClock);

    return () => {
      document.removeEventListener('visibilitychange', syncClock);
      window.removeEventListener('blur', syncClock);
      window.removeEventListener('focus', syncClock);
      window.clearInterval(timer);
      lastTickRef.current = performance.now();
    };
  }, [waitingMode, claimRewardForMode]);

  const cancelAdBreak = () => {
    const p = pendingRef.current;
    if (!p) {
      setWaitingMode(null);
      return;
    }
    if (viewedMsRef.current < REQUIRED_STAY_MS) {
      showEarlyReturnWarning(p.mode, viewedMsRef.current);
    } else {
      void claimRewardForMode(p.mode, p.sessionId, p.adToken);
    }
  };

  const handleDirectAdClick = (mode: AdMode) => {
    if (mode === 'wheel') {
      setWheelError(null);
      setWheelWarning(null);
      setLastPrize(null);
    } else {
      setAdError(null);
      setAdWarning(null);
      setAdNotice(null);
    }

    const session = sessionsRef.current[mode];
    const visit: PendingAdVisit = {
      mode,
      sessionId: session?.sessionId ?? null,
      adToken: session?.adToken ?? null,
      clickedAt: Date.now(),
      leftAt: null,
    };
    pendingRef.current = visit;
    writePendingVisit(visit);
    viewedMsRef.current = 0;
    lastTickRef.current = performance.now();
    setWaitingMode(mode);
    setElapsedSec(0);

    if (!session) {
      void ensureSession(mode).then((fresh) => {
        if (fresh && pendingRef.current && pendingRef.current.mode === mode) {
          pendingRef.current.sessionId = fresh.sessionId;
          pendingRef.current.adToken = fresh.adToken;
          writePendingVisit(pendingRef.current);
        }
      });
    }
  };

  const remainingSec = Math.max(0, Math.ceil(REQUIRED_STAY_SECONDS - elapsedSec));
  const storeDisabled = claimingMode === 'store' || spinning;
  const wheelDisabled = spinning || claimingMode === 'wheel' || status.spinsRemaining <= 0;

  return (
    <div className="mx-auto w-full max-w-4xl min-w-0 space-y-5 overflow-x-clip px-3 py-4 sm:space-y-6 sm:px-6 sm:py-6">
      {/* Header + Current Points Balance */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#14C8A5]/15 text-[#14C8A5] ring-1 ring-[#14C8A5]/30 sm:h-12 sm:w-12">
            <Coins className="h-5 w-5 text-[#F5B942] sm:h-6 sm:w-6" />
          </span>
          <div className="min-w-0">
            <h1 className="font-display text-xl font-extrabold text-slate-900 dark:text-white sm:text-2xl">
              {ar ? 'نقاط مجانية' : 'Free Points'}
            </h1>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {ar
                ? 'اضغط للدخول إلى الإعلان وابقَ 5 ثوانٍ ثم ارجع لجمع النقاط'
                : 'Tap to enter the ad, stay 5 seconds, and return for points'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-[#F5B942]/40 bg-[#F5B942]/10 px-4 py-2 text-sm font-extrabold text-[#F5B942]">
          <Coins className="h-4 w-4" />
          <span>{user.points.toLocaleString()} pts</span>
        </div>
      </div>

      {/* Insufficient-points redirect banner */}
      {notice && (
        <div className="sd-fade-up flex items-center justify-between gap-3 rounded-2xl border border-[#F5B942]/45 bg-[#F5B942]/12 px-4 py-3 text-xs font-bold text-[#F5B942]">
          <span className="flex items-center gap-2">
            <ArrowRight className="h-4 w-4 shrink-0 rtl:rotate-180" />
            <span>{notice}</span>
          </span>
          {onClearNotice && (
            <button
              type="button"
              onClick={onClearNotice}
              className="shrink-0 rounded-lg px-2 py-1 text-[11px] font-extrabold text-[#F5B942]/80 hover:bg-[#F5B942]/15 hover:text-[#F5B942]"
            >
              {ar ? 'إخفاء' : 'Dismiss'}
            </button>
          )}
        </div>
      )}

      {/* Section 1: Open Ad for Instant Points (+1 pt & +5 XP) */}
      <section className="sd-fade-up sd-glass-teal isolate min-w-0 overflow-hidden rounded-[24px] border border-[#14C8A5]/35 bg-white p-4 [contain:layout_paint] sm:p-6 dark:bg-[#101D30]/80">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#14C8A5]/15 text-[#14C8A5] ring-1 ring-[#14C8A5]/30">
              <PlayCircle className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#14C8A5]">
                {ar ? 'مكافأة سريعة ومباشرة' : 'Instant Reward'}
              </p>
              <h2 className="mt-0.5 font-display text-lg font-extrabold text-slate-900 dark:text-white">
                {ar ? 'شاهد إعلان واحصل على نقطة' : 'Watch Ad & Earn Points'}
              </h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                {ar
                  ? 'اضغط للدخول إلى الإعلان وابقَ داخله 5 ثوانٍ ثم عُد لتحصل فوراً على +1 نقطة و +5 XP (بدون حد يومي).'
                  : 'Tap to enter the ad, stay 5 seconds, and return to instantly receive +1 point and +5 XP (unlimited).'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 rounded-xl border border-[#14C8A5]/40 bg-[#14C8A5]/10 px-3 py-1.5 text-xs font-extrabold text-[#14C8A5]">
            <Sparkles className="h-3.5 w-3.5" />
            <span>{ar ? 'غير محدود · إعلانات' : 'Unlimited · Ads'}</span>
          </div>
        </div>

        {adNotice && (
          <div className="sd-pop-in mt-4 flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs font-extrabold text-emerald-400">
            <Trophy className="h-4 w-4 shrink-0 text-[#F5B942]" />
            <span>{adNotice}</span>
          </div>
        )}
        {adWarning && (
          <div className="sd-pop-in mt-4 flex items-start gap-2 rounded-xl border border-amber-500/45 bg-amber-500/10 px-4 py-3 text-xs font-bold text-amber-300">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <span>{adWarning}</span>
          </div>
        )}
        {adError && (
          <div className="mt-4 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs font-bold text-red-400">
            {adError}
          </div>
        )}
        {storeDisabled ? (
          <button
            type="button"
            disabled
            className="mt-4 inline-flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#14C8A5] to-[#0EA587] py-3 text-sm font-extrabold text-[#07101C] opacity-45"
          >
            <PlayCircle className="h-5 w-5" />
            {claimingMode === 'store'
              ? ar
                ? 'جاري إضافة النقطة...'
                : 'Adding point...'
              : ar
              ? 'افتح إعلان واربح +1 نقطة'
              : 'Open Ad (+1 pt & +5 XP)'}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => handleDirectAdClick('store')}
            className="sd-press sd-sheen mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#14C8A5] to-[#0EA587] py-3 text-sm font-extrabold text-[#07101C] shadow-[0_6px_22px_rgba(20,200,165,0.28)] hover:brightness-105"
          >
            <PlayCircle className="h-5 w-5" />
            <span>{ar ? 'افتح إعلان واربح +1 نقطة' : 'Open Ad (+1 pt & +5 XP)'}</span>
          </button>
        )}
      </section>

      {/* Section 2: Lucky Wheel */}
      <section className="sd-fade-up sd-glass isolate flex min-w-0 flex-col items-center overflow-hidden rounded-[24px] border border-[#F5B942]/30 bg-white p-4 [contain:layout_paint] sm:p-6 dark:bg-[#101D30]/80">
        <div className="flex w-full flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#F5B942]/15 text-[#F5B942] ring-1 ring-[#F5B942]/30">
              <Disc3 className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#F5B942]">
                {ar ? 'اربح حتى 4 نقاط باللفة' : 'Win Up to 4 pts Per Spin'}
              </p>
              <h2 className="mt-0.5 font-display text-lg font-extrabold text-slate-900 dark:text-white">
                {ar ? 'عجلة الحظ' : 'Lucky Wheel'}
              </h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                {ar
                  ? 'اضغط الزر تحت العجلة للدخول إلى الإعلان وابقَ 5 ثوانٍ ثم عُد لتدور العجلة تلقائياً (1–4 نقاط و +5 XP).'
                  : 'Tap below to enter the ad, stay 5 seconds, and return to spin automatically (1–4 pts + 5 XP).'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-extrabold text-slate-800 dark:border-slate-700 dark:bg-[#0B1525] dark:text-white">
            <Clock className="h-3.5 w-3.5 text-[#F5B942]" />
            <span>
              {status.spinsRemaining} / {status.spinsLimit}{' '}
              {ar ? 'متبقية' : 'left'}
            </span>
          </div>
        </div>

        {/* Stylized Animated Wheel */}
        <StylizedLuckyWheel rotation={rotation} spinning={spinning} lastPrize={lastPrize} />

        {lastPrize !== null && (
          <div className="sd-pop-in mt-5 flex w-full items-center justify-center gap-2 rounded-2xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-3 text-sm font-extrabold text-emerald-300">
            <Trophy className="h-5 w-5 text-[#F5B942]" />
            <span>
              {ar
                ? `مبروك! ربحت +${lastPrize} نقطة و +5 XP`
                : `You won +${lastPrize} point${lastPrize > 1 ? 's' : ''} and +5 XP!`}
            </span>
          </div>
        )}

        {wheelWarning && (
          <div className="sd-pop-in mt-4 flex w-full items-start gap-2 rounded-xl border border-amber-500/45 bg-amber-500/10 px-4 py-3 text-xs font-bold text-amber-300">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <span>{wheelWarning}</span>
          </div>
        )}

        {wheelError && (
          <div className="mt-4 w-full rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-center text-xs font-semibold text-red-400">
            {wheelError}
          </div>
        )}

        {wheelDisabled ? (
          <button
            type="button"
            disabled
            className="mt-6 inline-flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#F5B942] to-[#E59D1A] py-3.5 text-sm font-extrabold text-[#0B1120] opacity-45"
          >
            <Disc3 className={`h-5 w-5 ${spinning ? 'animate-spin' : ''}`} />
            {spinning
              ? ar
                ? 'جاري الدوران...'
                : 'Spinning...'
              : claimingMode === 'wheel'
              ? ar
                ? 'جاري التحقق...'
                : 'Verifying...'
              : ar
              ? `انتهت لفّات اليوم (${status.spinsLimit}/${status.spinsLimit})`
              : `Daily Limit Reached (${status.spinsLimit}/${status.spinsLimit})`}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => handleDirectAdClick('wheel')}
            className="sd-press mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#F5B942] to-[#E59D1A] py-3.5 text-sm font-extrabold text-[#0B1120] shadow-[0_6px_22px_rgba(245,185,66,0.28)] hover:brightness-105"
          >
            <Disc3 className="h-5 w-5" />
            <span>{ar ? 'افتح إعلان وأدر العجلة' : 'Open Ad & Spin Wheel'}</span>
          </button>
        )}

        <p className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-400">
          <Sparkles className="h-3.5 w-3.5 text-[#14C8A5]" />
          {ar
            ? 'النتيجة تُحسب عشوائياً على السيرفر بنسبة 80% للرقم 1.'
            : 'Outcome is rolled server-side with CSPRNG (exact 80% chance for 1).'}
        </p>
      </section>

      {/* In-app Sponsored Break (replaces third-party ad redirects) */}
      {waitingMode &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={ar ? 'استراحة إعلانية' : 'Sponsored break'}
            className="sd-backdrop-in fixed inset-0 z-[105] flex items-center justify-center bg-black/75 p-4 backdrop-blur-[3px]"
          >
            <div className="sd-pop-in relative w-full max-w-sm overflow-hidden rounded-[26px] border border-[#14C8A5]/35 bg-gradient-to-b from-[#162740] to-[#0A1322] p-6 text-center text-white shadow-[0_0_50px_rgba(20,200,165,0.25)]">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F5B942]/40 bg-[#F5B942]/10 px-3 py-1 text-[10px] font-extrabold uppercase tracking-widest text-[#F5B942]">
                <Sparkles className="h-3.5 w-3.5" />
                {ar ? 'إعلان' : 'Sponsored'}
              </span>
              <h3 className="mt-4 font-display text-xl font-extrabold">
                {ar ? 'استراحة إعلانية قصيرة' : 'Short Sponsored Break'}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-300">
                {ar
                  ? waitingMode === 'wheel'
                    ? 'ابقَ هنا 5 ثوانٍ ثم ستدور العجلة تلقائياً.'
                    : 'ابقَ هنا 5 ثوانٍ ثم ستُضاف النقطة تلقائياً.'
                  : waitingMode === 'wheel'
                  ? 'Stay on this screen for 5 seconds and the wheel will spin automatically.'
                  : 'Stay on this screen for 5 seconds and your point will be added automatically.'}
              </p>
              <div className="mt-5 flex items-center justify-center gap-3">
                <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border-2 border-[#14C8A5]/50 bg-[#14C8A5]/10 font-display text-2xl font-black text-[#45E6C6]">
                  {remainingSec}
                </span>
                <div className="min-w-0 text-start">
                  <p className="flex items-center gap-1.5 text-xs font-bold text-[#F5B942]">
                    <Timer className="h-4 w-4 shrink-0" />
                    {waitingMode === 'wheel'
                      ? ar
                        ? 'لفة عجلة الحظ'
                        : 'Lucky Wheel spin'
                      : ar
                      ? '+1 نقطة و +5 XP'
                      : '+1 pt & +5 XP'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {claimingMode
                      ? ar
                        ? 'جاري احتساب المكافأة...'
                        : 'Claiming reward...'
                      : ar
                      ? 'لا تغلق هذه النافذة للحصول على المكافأة.'
                      : 'Keep this open to claim your reward.'}
                  </p>
                </div>
              </div>
              <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-[#14C8A5] transition-[width] duration-200"
                  style={{
                    width: `${Math.min(100, Math.max(0, (elapsedSec / REQUIRED_STAY_SECONDS) * 100))}%`,
                  }}
                />
              </div>
              <button
                type="button"
                onClick={cancelAdBreak}
                disabled={claimingMode !== null}
                className="mt-5 w-full rounded-xl border border-white/10 bg-white/[0.04] py-2.5 text-xs font-bold text-slate-300 hover:bg-white/[0.08] disabled:opacity-50"
              >
                {ar ? 'إلغاء' : 'Cancel'}
              </button>
            </div>
          </div>,
          document.body
        )}

      {/* Celebratory Animated Points Award Popup */}
      {celebration &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="status"
            aria-live="polite"
            onClick={() => setCelebration(null)}
            className="sd-backdrop-in fixed inset-0 z-[110] flex items-center justify-center bg-black/55 p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="sd-pop-in relative w-full max-w-xs overflow-hidden rounded-[26px] border border-[#F5B942]/50 bg-gradient-to-b from-[#162740] to-[#0A1322] px-6 py-7 text-center text-white shadow-[0_0_50px_rgba(245,185,66,0.28)]"
            >
              {/* Confetti burst */}
              <div className="pointer-events-none absolute inset-x-0 top-0 h-full overflow-hidden">
                {CONFETTI_PIECES.map((c, idx) => (
                  <span
                    key={idx}
                    className={`sd-confetti-piece absolute -top-2 rounded-sm ${c.size}`}
                    style={{
                      left: c.left,
                      backgroundColor: c.color,
                      animationDelay: c.delay,
                    }}
                  />
                ))}
              </div>

              {/* Pulsing badge */}
              <div className="relative mx-auto flex h-16 w-16 items-center justify-center">
                <span className="sd-glow-pulse absolute inset-0 rounded-full bg-[#F5B942]/25" />
                <span className="sd-heart-pop relative flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-[#F5B942] to-[#E59D1A] text-[#0B1120] shadow-lg">
                  {celebration.source === 'wheel' ? (
                    <Trophy className="h-8 w-8" />
                  ) : (
                    <Coins className="h-8 w-8" />
                  )}
                </span>
              </div>

              <p className="relative mt-4 text-xs font-extrabold uppercase tracking-widest text-[#14C8A5]">
                {celebration.source === 'wheel'
                  ? ar
                    ? 'جائزة عجلة الحظ'
                    : 'Lucky Wheel Prize'
                  : ar
                  ? 'مكافأة الإعلان'
                  : 'Ad Reward Earned'}
              </p>

              <p className="relative mt-1 font-display text-4xl font-black tracking-tight text-[#F5B942]">
                +{celebration.points} {ar ? 'نقطة' : celebration.points > 1 ? 'pts' : 'pt'}
              </p>

              <div className="relative mt-2 inline-flex items-center gap-1.5 rounded-full border border-[#14C8A5]/40 bg-[#14C8A5]/15 px-3 py-1 text-xs font-extrabold text-[#45E6C6]">
                <Sparkles className="h-3.5 w-3.5" />
                <span>+{celebration.xp} XP</span>
              </div>

              <button
                type="button"
                onClick={() => setCelebration(null)}
                className="sd-press relative mt-5 w-full rounded-xl bg-[#14C8A5] py-2.5 text-sm font-extrabold text-[#051318] hover:bg-[#0EA587]"
              >
                {ar ? 'رائع!' : 'Awesome!'}
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
