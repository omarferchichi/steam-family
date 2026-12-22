import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { Lang } from '../types/steamdrop';

// Direct Link ad URLs per reward type (zero JS injected into SteamDrop).
const WHEEL_DIRECT_LINKS = [
  'https://arwf.org/4/efc806d11878d91aef5761ab00e1fcb0',
] as const;

const REWARD_DIRECT_LINKS = [
  'https://asiafilm.org/4/b194089f9cce37ff3e7927dfcf1f7d1c',
  'https://asiafilm.org/4/b7143e4ba0d374025d36d2e6e6404763',
] as const;

const AD_DURATION_SECONDS = 8;
let rewardRotationIndex = 0;
let wheelRotationIndex = 0;

interface RewardedAdModalProps {
  open: boolean;
  lang: Lang;
  mode?: 'wheel' | 'store';
  rewardLabel: string;
  onGranted: () => void;
  onClose: () => void;
}

type ModalStage = 'checking' | 'adblock' | 'ready' | 'watching' | 'too_early' | 'complete';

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
      bait.offsetWidth === 0 ||
      bait.offsetParent === null;
  } catch {
    blocked = false;
  } finally {
    bait.remove();
  }
  return blocked;
}

async function checkNetworkAdBlocked(url: string): Promise<boolean> {
  if (typeof fetch === 'undefined') return false;
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 2500);
  const startedAt = Date.now();
  try {
    await fetch(url, {
      method: 'HEAD',
      mode: 'no-cors',
      cache: 'no-store',
      credentials: 'omit',
      signal: controller.signal,
    });
    return false;
  } catch (err) {
    // Slow mobile connections time out — do not falsely accuse them of ad-blocking.
    if (err instanceof DOMException && err.name === 'AbortError') return false;
    return Date.now() - startedAt < 2200;
  } finally {
    window.clearTimeout(timeout);
  }
}

async function detectAdBlocker(adUrl: string): Promise<boolean> {
  const [cosmeticBlocked, networkBlocked] = await Promise.all([
    checkCosmeticBaitBlocked(),
    checkNetworkAdBlocked(adUrl),
  ]);
  return cosmeticBlocked || networkBlocked;
}

export function RewardedAdModal({
  open,
  lang,
  mode = 'store',
  rewardLabel,
  onGranted,
  onClose,
}: RewardedAdModalProps) {
  const ar = lang === 'ar';
  const [stage, setStage] = useState<ModalStage>('checking');
  const [secondsLeft, setSecondsLeft] = useState(AD_DURATION_SECONDS);
  const [stayedSeconds, setStayedSeconds] = useState(0);
  const [adUrl, setAdUrl] = useState<string>(
    mode === 'wheel' ? WHEEL_DIRECT_LINKS[0] : REWARD_DIRECT_LINKS[0]
  );
  const [hasLeftTab, setHasLeftTab] = useState(false);

  const leftAtRef = useRef<number | null>(null);
  const leftTabRef = useRef(false);
  const grantedRef = useRef(false);
  const cancelledRef = useRef(false);

  const runAdBlockCheck = useCallback(async (urlToCheck: string) => {
    setStage('checking');
    const blocked = await detectAdBlocker(urlToCheck);
    if (cancelledRef.current) return;
    setStage(blocked ? 'adblock' : 'ready');
  }, []);

  useEffect(() => {
    if (!open) return;
    cancelledRef.current = false;
    const nextUrl =
      mode === 'wheel'
        ? WHEEL_DIRECT_LINKS[wheelRotationIndex++ % WHEEL_DIRECT_LINKS.length]
        : REWARD_DIRECT_LINKS[rewardRotationIndex++ % REWARD_DIRECT_LINKS.length];
    setAdUrl(nextUrl);
    setSecondsLeft(AD_DURATION_SECONDS);
    setStayedSeconds(0);
    setHasLeftTab(false);
    leftAtRef.current = null;
    leftTabRef.current = false;
    grantedRef.current = false;

    void runAdBlockCheck(nextUrl);

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      cancelledRef.current = true;
      document.body.style.overflow = prevOverflow;
    };
  }, [open, mode, runAdBlockCheck]);

  // Strictly enforce staying INSIDE the ad tab for the full 8 seconds.
  // If the user returns early, reset immediately and grant NO reward.
  useEffect(() => {
    if (!open || stage !== 'watching') return;

    const markLeft = () => {
      if (!leftTabRef.current) {
        leftTabRef.current = true;
        leftAtRef.current = Date.now();
        setHasLeftTab(true);
      }
    };

    const handleReturned = () => {
      if (!leftTabRef.current || leftAtRef.current === null) return;
      const elapsedSec = Math.floor((Date.now() - leftAtRef.current) / 1000);
      leftTabRef.current = false;
      leftAtRef.current = null;
      setHasLeftTab(false);

      if (elapsedSec >= AD_DURATION_SECONDS) {
        setSecondsLeft(0);
        setStage('complete');
      } else {
        setStayedSeconds(Math.max(0, elapsedSec));
        setSecondsLeft(AD_DURATION_SECONDS);
        setStage('too_early');
      }
    };

    const handleVisibility = () => {
      if (document.hidden) {
        markLeft();
      } else {
        handleReturned();
      }
    };

    const handleBlur = () => {
      markLeft();
    };

    const handleFocus = () => {
      if (!document.hidden) {
        handleReturned();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('focus', handleFocus);

    // Update countdown visually while the user is away in the ad tab.
    // Never auto-complete unless they actually left and came back after >= 8s.
    const interval = window.setInterval(() => {
      if (!leftTabRef.current || leftAtRef.current === null) return;
      const elapsedSec = Math.floor((Date.now() - leftAtRef.current) / 1000);
      setSecondsLeft(Math.max(0, AD_DURATION_SECONDS - elapsedSec));
    }, 500);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('focus', handleFocus);
      window.clearInterval(interval);
    };
  }, [open, stage]);

  if (!open) return null;

  const progressPct = Math.round(((AD_DURATION_SECONDS - secondsLeft) / AD_DURATION_SECONDS) * 100);

  const handleOpenAdClick = () => {
    leftTabRef.current = false;
    leftAtRef.current = null;
    setHasLeftTab(false);
    setSecondsLeft(AD_DURATION_SECONDS);
    setStayedSeconds(0);
    setStage('watching');
  };

  const handleRecheckAdBlock = () => {
    void runAdBlockCheck(adUrl);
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
      className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/80 p-3 backdrop-blur-md sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="sd-pop-in relative my-auto w-full max-w-md max-h-[calc(100dvh-1.5rem)] overflow-y-auto rounded-[22px] border border-[#14C8A5]/35 bg-gradient-to-b from-[#132238] to-[#0B1526] p-4 text-white shadow-[0_0_45px_rgba(20,200,165,0.18)] sm:max-h-[calc(100dvh-2rem)] sm:rounded-[24px] sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#14C8A5] sm:text-xs">
              {ar ? 'إعلان مكافأة' : 'Rewarded Ad'}
            </p>
            <h2 className="mt-0.5 font-display text-lg font-extrabold leading-snug sm:mt-1 sm:text-xl">
              {ar ? 'ابقَ في الإعلان 8 ثوانٍ للمكافأة' : 'Stay 8s in Ad to Claim'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="shrink-0 rounded-xl p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-slate-700/80 bg-[#08101E]/85 px-3.5 py-2.5 text-xs text-slate-300">
          <Sparkles className="h-3.5 w-3.5 text-[#14C8A5]" />
          <span className="font-bold text-[#14C8A5]">{rewardLabel}</span>
          <span className="text-slate-600">•</span>
          <span>
            {ar
              ? `المدة المطلوبة: ${AD_DURATION_SECONDS} ثوانٍ كاملة`
              : `Required: Full ${AD_DURATION_SECONDS}s inside ad`}
          </span>
        </div>

        {stage === 'checking' && (
          <div className="mt-5 flex min-h-[195px] flex-col items-center justify-center rounded-2xl border border-slate-700/70 bg-[#08101E]/90 p-5 text-center">
            <Loader2 className="h-9 w-9 animate-spin text-[#14C8A5]" />
            <p className="mt-3 text-xs font-bold text-slate-300">
              {ar ? 'جاري التحقق من الإعلان...' : 'Checking ad availability...'}
            </p>
          </div>
        )}

        {stage === 'adblock' && (
          <div className="mt-5 flex min-h-[195px] flex-col items-center justify-center rounded-2xl border border-rose-500/45 bg-rose-500/10 p-5 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/20 text-rose-400 ring-1 ring-rose-500/40">
              <ShieldAlert className="h-7 w-7" />
            </div>
            <h3 className="mt-3 text-base font-extrabold text-rose-300">
              {ar ? 'يرجى إيقاف مانع الإعلانات!' : 'Please Disable Your Ad Blocker!'}
            </h3>
            <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-slate-200">
              {ar
                ? 'تم اكتشاف مانع إعلانات (مثل AdBlock أو AdGuard أو درع Brave). قم بإيقافه ثم اضغط إعادة التحقق لتتمكن من مشاهدة الإعلان والحصول على المكافأة.'
                : 'An ad blocker (such as AdBlock, AdGuard, or Brave Shields) was detected. Disable it and tap Check Again to watch the ad and earn your reward.'}
            </p>
            <button
              type="button"
              onClick={handleRecheckAdBlock}
              className="sd-press mt-4 inline-flex items-center gap-2 rounded-xl bg-rose-500 px-5 py-2.5 text-sm font-extrabold text-white hover:bg-rose-400"
            >
              <RotateCcw className="h-4 w-4" />
              {ar ? 'إعادة التحقق' : 'Check Again'}
            </button>
          </div>
        )}

        {stage === 'ready' && (
          <div className="mt-5 flex min-h-[195px] flex-col items-center justify-center rounded-2xl border border-[#14C8A5]/25 bg-[#08101E]/90 p-5 text-center">
            <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl bg-[#14C8A5]/15 text-[#14C8A5] ring-1 ring-[#14C8A5]/35">
              <div className="sd-glow-pulse absolute inset-0 rounded-2xl bg-[#14C8A5]/20 blur-md" />
              <ExternalLink className="relative h-7 w-7" />
            </div>
            <p className="mt-3 max-w-xs text-xs leading-relaxed text-slate-300">
              {ar
                ? 'اضغط الزر بالأسفل للدخول إلى صفحة الإعلان، وابقَ بداخلها 8 ثوانٍ كاملة ثم ارجع. إذا رجعت قبل انتهاء 8 ثوانٍ فلن تُمنح المكافأة.'
                : 'Tap below to open the ad page and stay inside it for a full 8 seconds before returning. Returning early will not grant the reward.'}
            </p>
            <a
              href={adUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleOpenAdClick}
              className="sd-press sd-sheen mt-4 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#14C8A5] to-[#0EA587] px-5 py-3 text-sm font-extrabold text-[#07101C] shadow-[0_4px_20px_rgba(20,200,165,0.35)] hover:brightness-105"
            >
              <ExternalLink className="h-4 w-4" />
              {ar ? 'الدخول إلى الإعلان' : 'Open Ad Now'}
            </a>
          </div>
        )}

        {stage === 'watching' && (
          <div className="mt-5 space-y-4 rounded-2xl border border-slate-700/70 bg-[#0F172A] p-5 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#14C8A5]/15 text-[#14C8A5]">
              <Clock className="h-6 w-6 animate-pulse" />
            </div>

            <div>
              <h3 className="text-sm font-extrabold text-white">
                {hasLeftTab
                  ? ar
                    ? `ابقَ داخل الإعلان (${secondsLeft} ثانية متبقية)`
                    : `Stay inside the ad (${secondsLeft}s remaining)`
                  : ar
                  ? 'افتح الإعلان وابقَ فيه 8 ثوانٍ كاملة'
                  : 'Open the ad and stay for a full 8 seconds'}
              </h3>
              <p className="mt-1 text-xs text-slate-400">
                {ar
                  ? 'لا ترجع قبل مرور 8 ثوانٍ كاملة داخل صفحة الإعلان حتى تُحتسب المكافأة.'
                  : 'Do not return before 8 full seconds have passed on the ad page.'}
              </p>
            </div>

            <div className="space-y-1.5 text-start">
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span className="text-slate-400">{ar ? 'التقدّم' : 'Progress'}</span>
                <span className="font-mono text-[#14C8A5]">{progressPct}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-[#14C8A5] transition-all duration-500"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            <a
              href={adUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleOpenAdClick}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#38BDF8] hover:underline"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {ar ? 'فتح صفحة الإعلان من جديد' : 'Open ad page again'}
            </a>
          </div>
        )}

        {stage === 'too_early' && (
          <div className="mt-5 flex min-h-[195px] flex-col items-center justify-center rounded-2xl border border-amber-500/45 bg-amber-500/10 p-5 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40">
              <AlertTriangle className="h-7 w-7" />
            </div>
            <h3 className="mt-3 text-base font-extrabold text-amber-300">
              {ar ? 'رجعت قبل مرور 8 ثوانٍ!' : 'You Returned Too Early!'}
            </h3>
            <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-slate-200">
              {ar
                ? `بقيت في الإعلان ${stayedSeconds} ثانية فقط. لازم تبقى في الإعلان 8 ثوانٍ كاملة قبل الرجوع — لم تحصل على المكافأة.`
                : `You stayed on the ad for only ${stayedSeconds}s. You must remain on the ad for a full 8 seconds before returning — no reward was granted.`}
            </p>
            <a
              href={adUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleOpenAdClick}
              className="sd-press mt-4 inline-flex items-center gap-2 rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-extrabold text-[#0B1120] hover:bg-amber-300"
            >
              <ExternalLink className="h-4 w-4" />
              {ar ? 'حاول مرة أخرى (8 ثوانٍ)' : 'Try Again (8s)'}
            </a>
          </div>
        )}

        {stage === 'complete' && (
          <div className="mt-5 flex min-h-[190px] flex-col items-center justify-center rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-5 text-center">
            <CheckCircle2 className="h-11 w-11 text-emerald-400" />
            <h3 className="mt-2.5 text-base font-extrabold text-emerald-300">
              {ar ? 'تمت المشاهدة بنجاح!' : 'Ad Completed!'}
            </h3>
            <p className="mt-1 text-xs text-slate-300">{rewardLabel}</p>
            <button
              type="button"
              onClick={handleClaim}
              className="sd-press mt-4 inline-flex items-center gap-2 rounded-xl bg-[#14C8A5] px-6 py-2.5 text-sm font-extrabold text-[#0B1120] hover:bg-[#0EA587]"
            >
              <Sparkles className="h-4 w-4" />
              {ar ? 'احصل على المكافأة الآن' : 'Claim Reward Now'}
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}
