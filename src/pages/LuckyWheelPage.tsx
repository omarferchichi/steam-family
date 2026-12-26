import { useEffect, useState } from 'react';
import {
  Coins,
  Disc3,
  PlayCircle,
  Sparkles,
  Trophy,
  Clock,
  ArrowRight,
  Users,
  Gift,
  Copy,
  Check,
  Share2,
  Loader2,
} from 'lucide-react';
import { AuthUser, Lang } from '../types/steamdrop';
import { ApiError, apiRequest, timeAgo } from '../lib/api';
import {
  loadInviterReferralsFromFirestore,
  recordReferralInFirestore,
  recordReferralNotificationInFirestore,
  saveNotificationToFirestore,
} from '../lib/firebase';
import { RewardedAdModal } from '../components/RewardedAdModal';
import {
  StylizedLuckyWheel,
  WHEEL_SEGMENTS,
} from '../components/StylizedLuckyWheel';

interface ReferralItem {
  id: string;
  inviteeName: string;
  rewardPts: number;
  createdAt: string;
}

interface ReferralStatus {
  referralCode: string;
  shareUrl: string;
  referralsCount: number;
  referralPointsEarned: number;
  inviterRewardPts: number;
  inviterRewardXp: number;
  inviteeRewardPts: number;
  inviteeRewardXp: number;
  referredByName: string | null;
  canClaimCode: boolean;
  recentReferrals: ReferralItem[];
  user?: AuthUser;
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
  const [loadingMode, setLoadingMode] = useState<'wheel' | 'store' | null>(null);

  // Referral state
  const [refStatus, setRefStatus] = useState<ReferralStatus>({
    referralCode: user.referralCode || '',
    shareUrl:
      typeof window !== 'undefined' && user.referralCode
        ? `${window.location.origin}/?ref=${encodeURIComponent(user.referralCode)}`
        : '',
    referralsCount: user.referralsCount ?? 0,
    referralPointsEarned: user.referralPointsEarned ?? 0,
    inviterRewardPts: 15,
    inviterRewardXp: 25,
    inviteeRewardPts: 10,
    inviteeRewardXp: 15,
    referredByName: null,
    canClaimCode: false,
    recentReferrals: [],
  });
  const [copiedType, setCopiedType] = useState<'link' | 'code' | null>(null);
  const [claimCode, setClaimCode] = useState('');
  const [claimingRef, setClaimingRef] = useState(false);
  const [refNotice, setRefNotice] = useState<string | null>(null);
  const [refError, setRefError] = useState<string | null>(null);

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

    Promise.all([
      apiRequest<ReferralStatus>('/api/referrals/status').catch(() => null),
      loadInviterReferralsFromFirestore(user.id).catch(() => [] as ReferralItem[]),
    ]).then(([srv, cloudRefs]) => {
      if (srv) {
        const seen = new Set(srv.recentReferrals.map((r) => r.id));
        const mergedRefs = [
          ...srv.recentReferrals,
          ...cloudRefs.filter((r) => !seen.has(r.id)),
        ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        const totalCount = Math.max(srv.referralsCount, mergedRefs.length);
        const totalPts = Math.max(
          srv.referralPointsEarned,
          mergedRefs.reduce((s, r) => s + r.rewardPts, 0)
        );
        setRefStatus({
          ...srv,
          referralsCount: totalCount,
          referralPointsEarned: totalPts,
          recentReferrals: mergedRefs.slice(0, 20),
        });
        if (srv.user && (srv.user.points > user.points || srv.user.xp > user.xp)) {
          onUserUpdated({
            ...user,
            points: Math.max(user.points, srv.user.points),
            xp: Math.max(user.xp, srv.user.xp),
            level: Math.max(user.level, srv.user.level),
            referralCode: srv.referralCode,
            referralsCount: totalCount,
            referralPointsEarned: totalPts,
          });
        }
      } else if (cloudRefs.length > 0) {
        setRefStatus((prev) => ({
          ...prev,
          referralsCount: Math.max(prev.referralsCount, cloudRefs.length),
          referralPointsEarned: Math.max(
            prev.referralPointsEarned,
            cloudRefs.reduce((s, r) => s + r.rewardPts, 0)
          ),
          recentReferrals: cloudRefs.slice(0, 20),
        }));
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id]);

  const handleCopyRef = async (text: string, type: 'link' | 'code') => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedType(type);
    window.setTimeout(() => setCopiedType((cur) => (cur === type ? null : cur)), 2000);
  };

  const handleShareRef = async () => {
    if (!refStatus.shareUrl) return;
    const shareText = ar
      ? `سجّل في Steam Family عبر رابطي واحصل على +${refStatus.inviteeRewardPts} نقطة مجانية فوراً!`
      : `Join Steam Family using my invite link and get +${refStatus.inviteeRewardPts} free points instantly!`;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: 'Steam Family', text: shareText, url: refStatus.shareUrl });
        return;
      } catch {
        // user cancelled or unsupported — fall back to copy
      }
    }
    await handleCopyRef(refStatus.shareUrl, 'link');
  };

  const handleClaimReferral = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = claimCode.trim();
    if (!trimmed) return;
    setRefError(null);
    setRefNotice(null);
    setClaimingRef(true);
    try {
      const res = await apiRequest<{
        ok: boolean;
        inviterUid: string;
        inviterName: string;
        referralCode: string;
        ptsEarned: number;
        xpEarned: number;
        user: AuthUser;
      }>('/api/referrals/claim', {
        method: 'POST',
        body: JSON.stringify({ code: trimmed }),
      });
      onUserUpdated(res.user);
      void recordReferralInFirestore({
        inviterUid: res.inviterUid,
        inviteeUid: res.user.id,
        referralCode: res.referralCode,
        inviteeName: res.user.displayName || res.user.username,
      }).then(() =>
        recordReferralNotificationInFirestore({
          inviterUid: res.inviterUid,
          inviterName: res.inviterName,
          inviteeUid: res.user.id,
          inviteeName: res.user.displayName || res.user.username,
          inviterPts: 15,
          inviteePts: res.ptsEarned,
        })
      );
      setRefStatus((prev) => ({
        ...prev,
        canClaimCode: false,
        referredByName: res.inviterName,
      }));
      setClaimCode('');
      setRefNotice(
        ar
          ? `تم التفعيل! ربحت +${res.ptsEarned} نقطة و +${res.xpEarned} XP من دعوة ${res.inviterName}!`
          : `Claimed! You earned +${res.ptsEarned} pts & +${res.xpEarned} XP from ${res.inviterName}'s invite!`
      );
    } catch (err) {
      setRefError(
        err instanceof Error
          ? err.message
          : ar
          ? 'تعذّر تفعيل كود الإحالة.'
          : 'Could not claim referral code.'
      );
    } finally {
      setClaimingRef(false);
    }
  };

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
      const res = await apiRequest<{ sessionId: string }>('/api/ads/session', {
        method: 'POST',
        body: JSON.stringify({ purpose: mode }),
      });
      setAdSessionId(res.sessionId);
      setAdMode(mode);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      const msg = err instanceof Error ? err.message : ar ? 'تعذّر بدء الإعلان.' : 'Unable to start ad session.';
      if (mode === 'wheel') setWheelError(msg);
      else setAdError(msg);
    } finally {
      setLoadingMode(null);
    }
  };

  const handleAdGranted = async () => {
    const mode = adMode;
    const sessionId = adSessionId;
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
          body: JSON.stringify({ sessionId, adGranted: true }),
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
        if (err instanceof ApiError && err.status === 401) return;
        setAdError(err instanceof Error ? err.message : 'Failed to claim reward.');
      } finally {
        setAdSessionId(null);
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
        body: JSON.stringify({ sessionId, adGranted: true }),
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
      setWheelError(err instanceof Error ? err.message : 'Spin failed.');
    }
  };

  return (
    <div className="mx-auto w-full max-w-3xl min-w-0 space-y-5 overflow-x-clip px-3 py-4 sm:space-y-6 sm:px-4 sm:py-6">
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
                ? 'شاهد الإعلانات، أدر عجلة الحظ، أو ادعُ أصدقاءك لجمع النقاط'
                : 'Watch ads, spin the Lucky Wheel, or invite friends to earn points & XP'}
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
                {ar ? 'شاهد إعلان واربح نقاط' : 'Watch Ad & Earn Points'}
              </h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                {ar
                  ? 'احصل على +1 نقطة و +5 XP عن كل إعلان مكتمل (8 ثوانٍ فقط — بدون حد يومي).'
                  : 'Get +1 point and +5 XP per completed ad (8s wait — unlimited).'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 rounded-xl border border-[#14C8A5]/40 bg-[#14C8A5]/10 px-3 py-1.5 text-xs font-extrabold text-[#14C8A5]">
            <Sparkles className="h-3.5 w-3.5" />
            <span>
              {ar ? 'غير محدود · 8 ثوانٍ' : 'Unlimited · 8s'}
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
            ? 'شاهد إعلان واربح +1 نقطة'
            : 'Watch Ad (+1 pt & +5 XP)'}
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
                  ? 'شاهد إعلان مكافأة وأدر العجلة لربح 1–4 نقاط و +5 XP.'
                  : 'Watch a rewarded ad to spin and win 1–4 points + 5 XP.'}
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
            ? 'شاهد إعلان وأدر العجلة'
            : 'Watch Ad & Spin Wheel'}
        </button>

        <p className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-400">
          <Sparkles className="h-3.5 w-3.5 text-[#14C8A5]" />
          {ar
            ? 'النتيجة تُحسب عشوائياً على السيرفر بنسبة 80% للرقم 1.'
            : 'Outcome is rolled server-side with CSPRNG (exact 80% chance for 1).'}
        </p>
      </section>

      {/* Section 3: Referral Program (Invite Friends & Earn Points) */}
      <section className="sd-fade-up sd-glass min-w-0 overflow-hidden rounded-[24px] border border-sky-500/35 bg-white p-4 sm:p-6 dark:bg-[#101D30]/80">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-400 ring-1 ring-sky-500/30">
              <Users className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-sky-400">
                {ar ? 'نظام الإحالة والدعوات' : 'Referral Program'}
              </p>
              <h2 className="mt-0.5 font-display text-lg font-extrabold text-slate-900 dark:text-white">
                {ar ? 'ادعُ صديقاً واربحا نقاطاً معاً' : 'Invite Friends & Earn Together'}
              </h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                {ar
                  ? `شارك رابطك: تحصل أنت على +${refStatus.inviterRewardPts} نقطة (+${refStatus.inviterRewardXp} XP) وصديقك يحصل على +${refStatus.inviteeRewardPts} نقطة (+${refStatus.inviteeRewardXp} XP) عند التسجيل!`
                  : `Share your link: you earn +${refStatus.inviterRewardPts} pts (+${refStatus.inviterRewardXp} XP) and your friend gets +${refStatus.inviteeRewardPts} pts (+${refStatus.inviteeRewardXp} XP) when they sign up!`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 rounded-xl border border-[#F5B942]/40 bg-[#F5B942]/10 px-3 py-1.5 text-xs font-extrabold text-[#F5B942]">
            <Gift className="h-3.5 w-3.5" />
            <span>
              +{refStatus.inviterRewardPts} / +{refStatus.inviteeRewardPts} pts
            </span>
          </div>
        </div>

        {/* Invite link + Copy & Share */}
        <div className="mt-4 space-y-2.5">
          <label className="block">
            <span className="mb-1 block text-[11px] font-bold text-slate-500 dark:text-slate-400">
              {ar ? 'رابط الدعوة الخاص بك' : 'Your Personal Invite Link'}
            </span>
            <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
              <input
                readOnly
                value={refStatus.shareUrl}
                onClick={(e) => (e.currentTarget as HTMLInputElement).select()}
                className="w-full min-w-0 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 font-mono text-xs text-slate-800 outline-none dark:border-slate-700 dark:bg-[#0B1525] dark:text-slate-200 sm:flex-1"
              />
              <button
                type="button"
                onClick={() => void handleCopyRef(refStatus.shareUrl, 'link')}
                className="sd-press inline-flex flex-1 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-sky-500 px-4 py-2.5 text-xs font-extrabold text-[#07101C] hover:bg-sky-400 sm:flex-initial"
              >
                {copiedType === 'link' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copiedType === 'link'
                  ? ar
                    ? 'تم النسخ'
                    : 'Copied!'
                  : ar
                  ? 'نسخ الرابط'
                  : 'Copy Link'}
              </button>
              <button
                type="button"
                onClick={() => void handleShareRef()}
                className="sd-press inline-flex flex-1 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#14C8A5]/45 bg-[#14C8A5]/15 px-4 py-2.5 text-xs font-extrabold text-[#14C8A5] hover:bg-[#14C8A5]/25 sm:flex-initial"
              >
                <Share2 className="h-4 w-4" />
                {ar ? 'مشاركة' : 'Share'}
              </button>
            </div>
          </label>

          {/* Short code pill */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-700/70 dark:bg-[#0B1525]/80">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold text-slate-500 dark:text-slate-400">
                {ar ? 'كود الإحالة:' : 'Referral Code:'}
              </span>
              <span className="font-mono text-sm font-extrabold tracking-wider text-[#F5B942]">
                {refStatus.referralCode || '—'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyRef(refStatus.referralCode, 'code')}
              className="sd-press inline-flex items-center gap-1 rounded-lg border border-[#F5B942]/40 bg-[#F5B942]/10 px-2.5 py-1 text-[11px] font-extrabold text-[#F5B942] hover:bg-[#F5B942]/20"
            >
              {copiedType === 'code' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedType === 'code' ? (ar ? 'تم النسخ' : 'Copied') : ar ? 'نسخ الكود' : 'Copy Code'}
            </button>
          </div>
        </div>

        {/* Referral stats */}
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-center dark:border-slate-700/70 dark:bg-[#0B1525]">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {ar ? 'الأصدقاء المدعوون' : 'Friends Invited'}
            </p>
            <p className="mt-1 font-display text-2xl font-extrabold text-sky-400 tabular-nums">
              {refStatus.referralsCount.toLocaleString()}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-center dark:border-slate-700/70 dark:bg-[#0B1525]">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {ar ? 'نقاط من الدعوات' : 'Points Earned'}
            </p>
            <p className="mt-1 font-display text-2xl font-extrabold text-[#F5B942] tabular-nums">
              +{refStatus.referralPointsEarned.toLocaleString()}
            </p>
          </div>
        </div>

        {/* Optional claim code input for new accounts */}
        {refStatus.canClaimCode && (
          <form
            onSubmit={handleClaimReferral}
            className="mt-4 rounded-xl border border-[#F5B942]/35 bg-[#F5B942]/10 p-3.5"
          >
            <p className="mb-2 text-xs font-extrabold text-[#F5B942]">
              {ar
                ? `هل لديك كود صديق؟ أدخله هنا واحصل على +${refStatus.inviteeRewardPts} نقطة`
                : `Have a friend's referral code? Enter it for +${refStatus.inviteeRewardPts} pts`}
            </p>
            <div className="flex items-center gap-2">
              <input
                value={claimCode}
                onChange={(e) => setClaimCode(e.target.value.toUpperCase().slice(0, 32))}
                placeholder={ar ? 'أدخل كود الإحالة...' : 'Enter referral code...'}
                className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs uppercase outline-none focus:border-[#F5B942] dark:border-slate-700 dark:bg-[#0B1525]"
              />
              <button
                type="submit"
                disabled={claimingRef || claimCode.trim().length < 3}
                className="sd-press inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#F5B942] px-4 py-2 text-xs font-extrabold text-[#0B1120] hover:bg-amber-300 disabled:opacity-50"
              >
                {claimingRef && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {ar ? 'تفعيل' : 'Claim'}
              </button>
            </div>
          </form>
        )}

        {refStatus.referredByName && !refNotice && (
          <p className="mt-3 text-[11px] font-semibold text-emerald-400">
            {ar
              ? `تم تسجيلك عن طريق دعوة: ${refStatus.referredByName}`
              : `Joined via invite from: ${refStatus.referredByName}`}
          </p>
        )}

        {refNotice && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-extrabold text-emerald-400">
            <Trophy className="h-4 w-4 shrink-0 text-[#F5B942]" />
            <span>{refNotice}</span>
          </div>
        )}
        {refError && (
          <div className="mt-3 rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs font-bold text-red-400">
            {refError}
          </div>
        )}

        {/* Recent invited friends */}
        {refStatus.recentReferrals.length > 0 && (
          <div className="mt-4 space-y-2 border-t border-slate-200 pt-4 dark:border-slate-700/70">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {ar ? 'آخر الدعوات الناجحة' : 'Recent Referrals'}
            </p>
            <div className="space-y-1.5">
              {refStatus.recentReferrals.slice(0, 6).map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700/60 dark:bg-[#0B1525]"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-bold text-slate-900 dark:text-white">
                      {item.inviteeName}
                    </span>
                    <span className="shrink-0 text-[10px] text-slate-400">
                      {timeAgo(item.createdAt)}
                    </span>
                  </div>
                  <span className="shrink-0 font-mono text-xs font-extrabold text-[#14C8A5]">
                    +{item.rewardPts} pts
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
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
        }}
      />
    </div>
  );
}
