import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  MousePointerClick,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Timer,
  X,
} from 'lucide-react';
import { Lang } from '../types/steamdrop';

// HilltopAds Direct Link ad URL used for both Lucky Wheel and Earn Points.
const DIRECT_AD_URL =
  'https://joint-line.com/bR3HVN0.P-3/prvxbOmnVPJjZ/Db0I3-NgzRgz4kNPDOMuzDLzTZcA3NOqDug/0MMhzqcJ';

const REQUIRED_STAY_SECONDS = 5;
const REQUIRED_STAY_MS = REQUIRED_STAY_SECONDS * 1000;

interface RewardedAdModalProps {
  open: boolean;
  lang: Lang;
  mode?: 'wheel' | 'store';
  rewardLabel: string;
  onGranted: () => void;
  onClose: () => void;
}

type ModalStage =
  | 'checking'
  | 'adblock'
  | 'ready'
  | 'waiting'
  | 'returned_early'
  | 'complete';

async function checkCosmeticBaitBlocked(): Promise<boolean> {
  if (typeof document === 'undefined' || !document.body) return false;
  const bait = document.createElement('div');
  bait.className = 'adsbox ad-banner ad_unit text-ad sponsor-banner doubleclick pub_300x250 pub_728x90';
  bait.setAttribute('aria-hidden', 'true');
  bait.style.position = 'absolute';
  bait.style.left = '-9999px';
  bait.style.top = '-9999px';
  bait.style.width = '10px';
  bait.style.height = '10px';
  bait.style.pointerEvents = 'none';
  bait.textContent = ' ';
  document.body.appendChild(bait);

  await new Promise((resolve) => window.setTimeout(resolve, 120));

  let blocked = false;
  try {
    const cs = window.getComputedStyle(bait);
    blocked =
      cs.display === 'none' ||
      cs.visibility === 'hidden' ||
      bait.offsetHeight === 0 ||
      bait.offsetWidth === 0;
  } catch {
    blocked = false;
  } finally {
    bait.remove();
  }
  return blocked;
}

export function RewardedAdModal({
  open,
  lang,
  rewardLabel,
  onGranted,
  onClose,
}: RewardedAdModalProps) {
  const ar = lang === 'ar';
  const [stage, setStage] = useState<ModalStage>('checking');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [stayedOnReturnSec, setStayedOnReturnSec] = useState(0);
  const [hasLeftTab, setHasLeftTab] = useState(false);

  const hasLeftAppRef = useRef(false);
  const leftAtRef = useRef<number | null>(null);
  const grantedRef = useRef(false);
  const cancelledRef = useRef(false);

  const resetTracking = useCallback(() => {
    hasLeftAppRef.current = false;
    leftAtRef.current = null;
    setHasLeftTab(false);
    setElapsedSec(0);
    setStayedOnReturnSec(0);
  }, []);

  const runCheck = useCallback(async () => {
    setStage('checking');
    resetTracking();

    const blocked = await checkCosmeticBaitBlocked();
    if (cancelledRef.current) return;
    if (blocked) {
      setStage('adblock');
      return;
    }
    setStage('ready');
  }, [resetTracking]);

  useEffect(() => {
    if (!open) return;
    cancelledRef.current = false;
    grantedRef.current = false;
    void runCheck();

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      cancelledRef.current = true;
      document.body.style.overflow = prevOverflow;
    };
  }, [open, runCheck]);

  // Enforce staying on the ad page for at least 5 seconds before returning
  useEffect(() => {
    if (!open || stage !== 'waiting') return;

    let settled = false;

    const markLeft = () => {
      if (settled || hasLeftAppRef.current) return;
      hasLeftAppRef.current = true;
      leftAtRef.current = Date.now();
      setHasLeftTab(true);
    };

    const handleReturned = () => {
      if (settled) return;
      if (!hasLeftAppRef.current || leftAtRef.current === null) return;

      const stayedMs = Date.now() - leftAtRef.current;
      settled = true;

      if (stayedMs < REQUIRED_STAY_MS) {
        hasLeftAppRef.current = false;
        leftAtRef.current = null;
        setHasLeftTab(false);
        setElapsedSec(0);
        setStayedOnReturnSec(Math.max(0, Math.floor(stayedMs / 1000)));
        setStage('returned_early');
        return;
      }

      setElapsedSec(REQUIRED_STAY_SECONDS);
      setStage('complete');
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        markLeft();
      } else {
        handleReturned();
      }
    };

    const onBlur = () => {
      markLeft();
    };

    const onFocus = () => {
      if (!document.hidden) {
        handleReturned();
      }
    };

    if (document.hidden || !document.hasFocus()) {
      markLeft();
    }

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);

    const timer = window.setInterval(() => {
      if (settled) return;
      if (!hasLeftAppRef.current) {
        if (document.hidden || !document.hasFocus()) {
          markLeft();
        }
        return;
      }
      const leftAt = leftAtRef.current;
      if (leftAt === null) return;
      const secs = (Date.now() - leftAt) / 1000;
      setElapsedSec(secs);
      if (secs >= REQUIRED_STAY_SECONDS) {
        settled = true;
        window.clearInterval(timer);
        setStage('complete');
      }
    }, 200);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      window.clearInterval(timer);
    };
  }, [open, stage]);

  if (!open) return null;

  const remainingSec = Math.max(0, Math.ceil(REQUIRED_STAY_SECONDS - elapsedSec));
  const progressPct = Math.min(
    100,
    Math.round((elapsedSec / Math.max(1, REQUIRED_STAY_SECONDS)) * 100)
  );

  const handleOpenAdClick = () => {
    resetTracking();
    setStage('waiting');
  };

  const handleClaim = () => {
    if (stage !== 'complete' || grantedRef.current) return;
    grantedRef.current = true;
    onGranted();
  };

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/85 p-3 backdrop-blur-sm sm:p-4"
      onClick={stage === 'waiting' ? undefined : onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="sd-pop-in relative my-auto w-full max-w-md max-h-[calc(100dvh-1.5rem)] overflow-y-auto rounded-[22px] border border-[#14C8A5]/35 bg-gradient-to-b from-[#132238] to-[#0B1526] p-4 text-white shadow-[0_0_45px_rgba(20,200,165,0.18)] sm:max-h-[calc(100dvh-2rem)] sm:rounded-[24px] sm:p-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#14C8A5] sm:text-xs">
              {ar ? 'إعلان بمكافأة' : 'Rewarded Ad'}
            </p>
            <h2 className="mt-0.5 font-display text-lg font-extrabold leading-snug sm:text-xl">
              {ar ? 'افتح الإعلان وابقَ 5 ثوانٍ' : 'Open Ad & Stay 5 Seconds'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={ar ? 'إغلاق' : 'Close'}
            className="shrink-0 rounded-xl p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-slate-700/80 bg-[#08101E]/85 px-3.5 py-2 text-xs text-slate-300">
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#14C8A5]" />
          <span className="font-bold text-[#14C8A5]">{rewardLabel}</span>
          <span className="text-slate-600">·</span>
          <span className="tabular-nums">
            {stage === 'waiting'
              ? hasLeftTab
                ? ar
                  ? `متبقي ${remainingSec} ثانية داخل الإعلان`
                  : `${remainingSec}s left in ad`
                : ar
                ? 'بانتظار انتقالك للإعلان...'
                : 'Waiting for ad tab...'
              : stage === 'returned_early'
              ? ar
                ? 'عدت قبل 5 ثوانٍ'
                : 'Returned too early'
              : stage === 'complete'
              ? ar
                ? 'جاهز للاستلام'
                : 'Ready to claim'
              : ar
              ? `البقاء ${REQUIRED_STAY_SECONDS} ثوانٍ في الإعلان`
              : `Stay ${REQUIRED_STAY_SECONDS}s on the ad`}
          </span>
        </div>

        {stage === 'checking' && (
          <div className="mt-4 flex min-h-[210px] flex-col items-center justify-center rounded-2xl border border-slate-700/70 bg-[#08101E]/90 p-5 text-center">
            <Loader2 className="h-9 w-9 animate-spin text-[#14C8A5]" />
            <p className="mt-3 text-xs font-bold text-slate-300">
              {ar ? 'جاري تحضير الإعلان...' : 'Preparing ad...'}
            </p>
          </div>
        )}

        {stage === 'adblock' && (
          <div className="mt-4 flex min-h-[210px] flex-col items-center justify-center rounded-2xl border border-rose-500/45 bg-rose-500/10 p-5 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/20 text-rose-400 ring-1 ring-rose-500/40">
              <ShieldAlert className="h-7 w-7" />
            </div>
            <h3 className="mt-3 text-base font-extrabold text-rose-300">
              {ar ? 'يرجى إيقاف مانع الإعلانات!' : 'Please Disable Your Ad Blocker!'}
            </h3>
            <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-slate-200">
              {ar
                ? 'تم اكتشاف مانع إعلانات (مثل AdBlock أو AdGuard أو درع Brave). قم بإيقافه ثم اضغط إعادة التحقق لفتح الإعلان وكسب النقاط.'
                : 'An ad blocker (such as AdBlock, AdGuard, or Brave Shields) was detected. Disable it and tap Check Again to open the ad.'}
            </p>
            <button
              type="button"
              onClick={() => void runCheck()}
              className="sd-press mt-4 inline-flex items-center gap-2 rounded-xl bg-rose-500 px-5 py-2.5 text-sm font-extrabold text-white hover:bg-rose-400"
            >
              <RotateCcw className="h-4 w-4" />
              {ar ? 'إعادة التحقق' : 'Check Again'}
            </button>
          </div>
        )}

        {stage === 'ready' && (
          <div className="mt-4 flex min-h-[210px] flex-col items-center justify-center rounded-2xl border border-[#14C8A5]/30 bg-[#08101E]/90 p-5 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#14C8A5]/15 text-[#14C8A5] ring-1 ring-[#14C8A5]/35">
              <MousePointerClick className="h-7 w-7" />
            </div>
            <h3 className="mt-3 text-base font-extrabold text-white">
              {ar ? 'ابقَ داخل الإعلان 5 ثوانٍ ثم عُد' : 'Stay on the Ad for 5s, Then Return'}
            </h3>
            <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-slate-300">
              {ar
                ? `عند فتح الإعلان، ابقَ في صفحة الإعلان لمدة ${REQUIRED_STAY_SECONDS} ثوانٍ كاملة ثم ارجع إلى هنا. إذا عدت قبل مرور ${REQUIRED_STAY_SECONDS} ثوانٍ فلن تحصل على أي مكافأة.`
                : `When the ad opens, stay on the ad page for a full ${REQUIRED_STAY_SECONDS} seconds before returning. If you return before ${REQUIRED_STAY_SECONDS}s, you will not receive anything.`}
            </p>
            <a
              href={DIRECT_AD_URL}
              target="_blank"
              rel="noopener"
              referrerPolicy="no-referrer-when-downgrade"
              onClick={handleOpenAdClick}
              className="sd-press sd-sheen mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#14C8A5] to-[#0EA587] px-6 py-3 text-sm font-extrabold text-[#051318] shadow-[0_6px_22px_rgba(20,200,165,0.32)] hover:brightness-105"
            >
              <ExternalLink className="h-4 w-4" />
              <span>{ar ? 'فتح الإعلان والبقاء 5 ثوانٍ' : 'Open Ad (Stay 5s)'}</span>
            </a>
          </div>
        )}

        {stage === 'waiting' && (
          <div className="mt-4 flex min-h-[210px] flex-col items-center justify-center rounded-2xl border border-[#14C8A5]/30 bg-[#08101E]/90 p-5 text-center">
            <div className="relative flex h-16 w-16 items-center justify-center rounded-full border-2 border-[#14C8A5]/25 bg-[#14C8A5]/10">
              <Timer className="h-6 w-6 text-[#14C8A5]" />
              <span className="absolute -bottom-2 rounded-full bg-[#14C8A5] px-2 py-0.5 font-mono text-[11px] font-extrabold text-[#051318] tabular-nums">
                {remainingSec}s
              </span>
            </div>

            <h3 className="mt-4 text-base font-extrabold text-white">
              {hasLeftTab
                ? ar
                  ? 'ابقَ داخل صفحة الإعلان...'
                  : 'Stay on the Ad Page...'
                : ar
                ? 'انتقل إلى صفحة الإعلان...'
                : 'Switch to the Ad Page...'}
            </h3>
            <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-300">
              {hasLeftTab
                ? ar
                  ? `لا ترجع الآن — تبقّى ${remainingSec} ثانية قبل أن تتمكن من استلام المكافأة.`
                  : `Do not return yet — stay ${remainingSec}s more on the ad before coming back.`
                : ar
                ? `افتح صفحة الإعلان وابقَ فيها لمدة ${REQUIRED_STAY_SECONDS} ثوانٍ ثم عُد. الرجوع قبلها يلغي المكافأة.`
                : `Keep the ad tab active for ${REQUIRED_STAY_SECONDS} seconds before returning. Returning early cancels the reward.`}
            </p>

            <div className="mt-4 h-2 w-full max-w-xs overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#14C8A5] to-[#38BDF8] transition-[width] duration-200 ease-linear"
                style={{ width: `${hasLeftTab ? Math.max(8, progressPct) : 5}%` }}
              />
            </div>

            <a
              href={DIRECT_AD_URL}
              target="_blank"
              rel="noopener"
              referrerPolicy="no-referrer-when-downgrade"
              onClick={handleOpenAdClick}
              className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-[#45E6C6] hover:underline"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>{ar ? 'فتح الإعلان مرة أخرى' : 'Open ad page again'}</span>
            </a>
          </div>
        )}

        {stage === 'returned_early' && (
          <div className="mt-4 flex min-h-[210px] flex-col items-center justify-center rounded-2xl border border-amber-500/45 bg-amber-500/10 p-5 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/20 text-amber-400 ring-1 ring-amber-500/40">
              <AlertTriangle className="h-7 w-7" />
            </div>
            <h3 className="mt-3 text-base font-extrabold text-amber-300">
              {ar ? 'رجعت قبل مرور 5 ثوانٍ!' : 'You Returned Before 5 Seconds!'}
            </h3>
            <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-slate-200">
              {ar
                ? `بقيت ${stayedOnReturnSec} ثانية فقط، لذلك لم تحصل على أي مكافأة. افتح الإعلان مجدداً وابقَ داخله 5 ثوانٍ كاملة ثم ارجع.`
                : `You only stayed ${stayedOnReturnSec}s, so no reward was granted. Open the ad again and stay for a full ${REQUIRED_STAY_SECONDS} seconds before returning.`}
            </p>
            <a
              href={DIRECT_AD_URL}
              target="_blank"
              rel="noopener"
              referrerPolicy="no-referrer-when-downgrade"
              onClick={handleOpenAdClick}
              className="sd-press mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-extrabold text-[#0B1120] hover:bg-amber-400"
            >
              <RotateCcw className="h-4 w-4" />
              <span>{ar ? 'إعادة فتح الإعلان والبقاء 5 ثوانٍ' : 'Re-open Ad & Stay 5s'}</span>
            </a>
          </div>
        )}

        {stage === 'complete' && (
          <div className="mt-4 flex min-h-[210px] flex-col items-center justify-center rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-5 text-center">
            <CheckCircle2 className="h-12 w-12 text-emerald-400" />
            <h3 className="mt-2.5 text-base font-extrabold text-emerald-300">
              {ar ? 'تم إكمال الإعلان بنجاح!' : 'Ad Completed!'}
            </h3>
            <p className="mt-1 text-xs text-slate-300">{rewardLabel}</p>
            <button
              type="button"
              onClick={handleClaim}
              className="sd-press mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#14C8A5] px-6 py-3 text-sm font-extrabold text-[#0B1120] hover:bg-[#0EA587]"
            >
              <Sparkles className="h-4 w-4" />
              {ar ? 'احصل على المكافأة الآن' : 'Claim Reward Now'}
            </button>
          </div>
        )}
      </div>
    </div>
  );

  if (typeof document === 'undefined') return modalContent;
  return createPortal(modalContent, document.body);
}
