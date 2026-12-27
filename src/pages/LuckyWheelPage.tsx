import { useEffect, useState } from 'react';
import {
  Coins,
  Disc3,
  PlayCircle,
  Sparkles,
  Trophy,
  Clock,
  ArrowRight,
} from 'lucide-react';
import { AuthUser, Lang } from '../types/steamdrop';
import { ApiError, apiRequest } from '../lib/api';
import { saveNotificationToFirestore, syncUserStatsToFirestore } from '../lib/firebase';
import { RewardedAdModal } from '../components/RewardedAdModal';
import {
  StylizedLuckyWheel,
  WHEEL_SEGMENTS,
} from '../components/StylizedLuckyWheel';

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

  // Watch Ad state
  const [adNotice, setAdNotice] = useState<string | null>(null);
  const [adError, setAdError] = useState<string | null>(null);

  // Shared rewarded ad modal state
  const [adMode, setAdMode] = useState<'wheel' | 'store' | null>(null);
  const [adSessionId, setAdSessionId] = useState<string | null>(null);
  const [adToken, setAdToken] = useState<string | null>(null);
  const [loadingMode, setLoadingMode] = useState<'wheel' | 'store' | null>(null);

  useEffect(() => {
    apiRequest<WheelStatus>('/api/wheel/status')
      .then((d) =>
        setStatus((prev) => ({
          spinsUsedToday: d.spinsUsedToday,
          spinsLimit: d.spinsLimit,
          spinsRemaining: d.spinsRemaining,
          storeAdsToday: d.storeAdsToday ?? prev.storeAdsToday,
        }))
      )
      .catch(() => {});
  }, [user.id]);

  const handleStartAd = async (mode: 'wheel' | 'store') => {
    setWheelError(null);
    setAdError(null);
    setAdNotice(null);
    if (mode === 'wheel') {
      setLastPrize(null);
      if (status.spinsRemaining <= 0) {
        setWheelError(
          ar
            ? `لقد استخدمت جميع لفّات اليوم (${status.spinsLimit}/${status.spinsLimit}). عد غداً!`
            : `You used all ${status.spinsLimit} spins for today. Come back tomorrow!`
        );
        return;
      }
    }

    setLoadingMode(mode);
    try {
      const res = await apiRequest<{ sessionId: string; adToken?: string }>('/api/ads/session', {
        method: 'POST',
        body: JSON.stringify({ purpose: mode }),
      });
      setAdSessionId(res.sessionId);
      setAdToken(res.adToken ?? null);
      setAdMode(mode);
    } catch (err) {
      const msg =
        err instanceof ApiError && err.status === 401
          ? ar
            ? 'انتهت الجلسة، يرجى إعادة المحاولة الآن.'
            : 'Session refreshed — please tap again.'
          : err instanceof Error
          ? err.message
          : ar
          ? 'تعذّر بدء الإعلان.'
          : 'Unable to start ad session.';
      if (mode === 'wheel') setWheelError(msg);
      else setAdError(msg);
    } finally {
      setLoadingMode(null);
    }
  };

  const handleAdGranted = async () => {
    const mode = adMode;
    const sessionId = adSessionId;
    const token = adToken;
    if (!mode || !sessionId) return;
    setAdMode(null);

    if (mode === 'store') {
      try {
        const res = await apiRequest<{
          rewardPts: number;
          storeAdsToday?: number;
          user: AuthUser;
        }>('/api/store/claim-ad-reward', {
          method: 'POST',
          body: JSON.stringify({ sessionId, adToken: token, adGranted: true }),
        });
        onUserUpdated(res.user);
        setStatus((prev) => ({
          ...prev,
          storeAdsToday: res.storeAdsToday ?? prev.storeAdsToday + 1,
        }));
        setAdNotice(
          ar
            ? `تمت إضافة +${res.rewardPts} نقطة و +5 XP لحسابك!`
            : `Added +${res.rewardPts} pt and +5 XP to your account!`
        );
        void saveNotificationToFirestore({
          recipientUid: res.user.id,
          actorUid: res.user.id,
          actorName: res.user.displayName || res.user.username,
          type: 'ad_reward',
          title: `+${res.rewardPts} pt Earned!`,
          body: `Rewarded ad completed (#${res.storeAdsToday ?? status.storeAdsToday + 1} today) — +${res.rewardPts} pt & +5 XP.`,
          pointsDelta: res.rewardPts,
        });
      } catch (err) {
        const msg =
          err instanceof ApiError && err.status === 401
            ? ar
              ? 'تعذّر التحقق من الجلسة، حاول مرة أخرى.'
              : 'Session verification failed — please try again.'
            : err instanceof Error
            ? err.message
            : 'Failed to claim reward.';
        setAdError(msg);
      } finally {
        setAdSessionId(null);
        setAdToken(null);
      }
      return;
    }

    // Lucky Wheel spin
    setSpinning(true);
    setWheelError(null);
    try {
      const res = await apiRequest<{
        prize: 1 | 2 | 3 | 4;
        spinsUsedToday: number;
        spinsLimit: number;
        spinsRemaining: number;
        user: AuthUser;
      }>('/api/wheel/spin', {
        method: 'POST',
        body: JSON.stringify({ sessionId, adToken: token, adGranted: true }),
      });

      // Persist updated points & XP to Firestore immediately so nothing is lost on early navigation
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
        setAdSessionId(null);
        setAdToken(null);
        void saveNotificationToFirestore({
          recipientUid: res.user.id,
          actorUid: res.user.id,
          actorName: res.user.displayName || res.user.username,
          type: 'wheel_win',
          title: `Lucky Wheel: +${res.prize} pt${res.prize > 1 ? 's' : ''}!`,
          body: `Spin ${res.spinsUsedToday}/${res.spinsLimit} awarded +${res.prize} point${res.prize > 1 ? 's' : ''} and +5 XP.`,
          pointsDelta: res.prize,
        });
      }, 3900);
    } catch (err) {
      setSpinning(false);
      setAdSessionId(null);
      setAdToken(null);
      setWheelError(err instanceof Error ? err.message : 'Spin failed.');
    }
  };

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
                ? 'شاهد الإعلانات أو أدر عجلة الحظ لجمع النقاط'
                : 'Watch ads or spin the Lucky Wheel to earn points & XP'}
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

      {/* Section 1: Watch Ad for Instant Points */}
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
                {ar ? 'افتح إعلان واربح نقاط' : 'Open Ad & Earn Points'}
              </h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                {ar
                  ? 'افتح الإعلان وابقَ داخله 5 ثوانٍ ثم عُد لتحصل على +1 نقطة و +5 XP (بدون حد يومي).'
                  : 'Open the ad, stay 5 seconds, and return to get +1 point and +5 XP (unlimited).'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 rounded-xl border border-[#14C8A5]/40 bg-[#14C8A5]/10 px-3 py-1.5 text-xs font-extrabold text-[#14C8A5]">
            <Sparkles className="h-3.5 w-3.5" />
            <span>
              {ar ? 'غير محدود · إعلانات' : 'Unlimited · Ads'}
            </span>
          </div>
        </div>

        {adNotice && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs font-extrabold text-emerald-400">
            <Trophy className="h-4 w-4 text-[#F5B942]" />
            <span>{adNotice}</span>
          </div>
        )}
        {adError && (
          <div className="mt-4 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs font-bold text-red-400">
            {adError}
          </div>
        )}

        <button
          type="button"
          onClick={() => void handleStartAd('store')}
          disabled={loadingMode !== null || spinning}
          className="sd-press sd-sheen mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#14C8A5] to-[#0EA587] py-3 text-sm font-extrabold text-[#07101C] shadow-[0_6px_22px_rgba(20,200,165,0.28)] hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-45"
        >
          <PlayCircle className="h-5 w-5" />
          {loadingMode === 'store'
            ? ar
              ? 'جاري التحضير...'
              : 'Loading ad...'
            : ar
            ? 'افتح إعلان واربح +1 نقطة'
            : 'Open Ad (+1 pt & +5 XP)'}
        </button>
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
                  ? 'افتح إعلاناً وابقَ داخله 5 ثوانٍ ثم عُد لتدوير العجلة وربح 1–4 نقاط و +5 XP.'
                  : 'Open an ad, stay 5 seconds, and return to spin and win 1–4 points + 5 XP.'}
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
          <div className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-3 text-sm font-extrabold text-emerald-300">
            <Trophy className="h-5 w-5 text-[#F5B942]" />
            <span>
              {ar
                ? `مبروك! ربحت +${lastPrize} نقطة و +5 XP`
                : `You won +${lastPrize} point${lastPrize > 1 ? 's' : ''} and +5 XP!`}
            </span>
          </div>
        )}

        {wheelError && (
          <div className="mt-4 w-full rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-center text-xs font-semibold text-red-400">
            {wheelError}
          </div>
        )}

        <button
          type="button"
          onClick={() => void handleStartAd('wheel')}
          disabled={spinning || loadingMode !== null || status.spinsRemaining <= 0}
          className="sd-press mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#F5B942] to-[#E59D1A] py-3.5 text-sm font-extrabold text-[#0B1120] shadow-[0_6px_22px_rgba(245,185,66,0.28)] hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Disc3 className={`h-5 w-5 ${spinning ? 'animate-spin' : ''}`} />
          {spinning
            ? ar
              ? 'جاري الدوران...'
              : 'Spinning...'
            : loadingMode === 'wheel'
            ? ar
              ? 'جاري التحضير...'
              : 'Loading ad...'
            : status.spinsRemaining <= 0
            ? ar
              ? `انتهت لفّات اليوم (${status.spinsLimit}/${status.spinsLimit})`
              : `Daily Limit Reached (${status.spinsLimit}/${status.spinsLimit})`
            : ar
            ? 'افتح إعلان وأدر العجلة'
            : 'Open Ad & Spin Wheel'}
        </button>

        <p className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-400">
          <Sparkles className="h-3.5 w-3.5 text-[#14C8A5]" />
          {ar
            ? 'النتيجة تُحسب عشوائياً على السيرفر بنسبة 80% للرقم 1.'
            : 'Outcome is rolled server-side with CSPRNG (exact 80% chance for 1).'}
        </p>
      </section>

      <RewardedAdModal
        open={adMode !== null}
        lang={lang}
        mode={adMode ?? 'store'}
        rewardLabel={
          adMode === 'store'
            ? ar
              ? '+1 نقطة و +5 XP فورية'
              : '+1 Point & +5 XP'
            : ar
            ? 'لفّة في عجلة الحظ (1–4 نقاط)'
            : '1 Lucky Wheel Spin (1–4 pts)'
        }
        onGranted={() => void handleAdGranted()}
        onClose={() => {
          setAdMode(null);
          setAdSessionId(null);
          setAdToken(null);
        }}
      />
    </div>
  );
}
