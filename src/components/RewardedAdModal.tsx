import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Play,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { Lang } from '../types/steamdrop';

// HilltopAds VAST 3.0 video ad tag used for both Lucky Wheel and Earn Points.
const VAST_VIDEO_AD_URL =
  'https://smugtone.com/dIm_FYzCd.GVNyv/ZAGdUM/WeomV9/uyZwU/lzk/PjTacx3TO/DIUux/Ntz/M/tJNAzCca4GNATTEK3wNbwL';

const MIN_REQUIRED_SECONDS = 8;
const MAX_DEFAULT_REQUIRED_SECONDS = 15;
const MAX_WRAPPER_DEPTH = 2;

interface VastMediaCandidate {
  url: string;
  mimeType: string;
  bitrate: number;
  width: number;
  height: number;
}

interface ParsedVastAd {
  mediaFiles: VastMediaCandidate[];
  durationSec: number;
  skipOffsetSec: number | null;
  clickThrough: string | null;
  clickTracking: string[];
  impressions: string[];
  errorUrls: string[];
  tracking: Record<string, string[]>;
}

interface RewardedAdModalProps {
  open: boolean;
  lang: Lang;
  mode?: 'wheel' | 'store';
  rewardLabel: string;
  onGranted: () => void;
  onClose: () => void;
}

type ModalStage = 'checking' | 'adblock' | 'loading' | 'playing' | 'error' | 'complete';

function isSafeHttpUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function parseVastTime(raw?: string | null, totalDurationSec = 0): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.endsWith('%')) {
    const pct = Number(trimmed.slice(0, -1));
    if (Number.isFinite(pct) && pct >= 0 && pct <= 100 && totalDurationSec > 0) {
      return Math.round((pct / 100) * totalDurationSec);
    }
    return null;
  }

  const parts = trimmed.split(':').map((p) => Number(p));
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n) && n >= 0)) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  const asNum = Number(trimmed);
  if (Number.isFinite(asNum) && asNum >= 0) return asNum;
  return null;
}

function readNodeText(node: Element | null | undefined): string {
  return (node?.textContent || '').trim();
}

function getDirectElementsByLocalName(parent: Element | Document, name: string): Element[] {
  const list = parent.getElementsByTagName(name);
  return Array.from(list);
}

function collectTracking(root: Element, target: Record<string, string[]>) {
  for (const el of getDirectElementsByLocalName(root, 'Tracking')) {
    const evt = (el.getAttribute('event') || '').trim();
    const url = isSafeHttpUrl(readNodeText(el));
    if (!evt || !url) continue;
    if (!target[evt]) target[evt] = [];
    if (!target[evt].includes(url)) target[evt].push(url);
  }
}

function collectUniqueUrls(root: Element, tagName: string, target: string[]) {
  for (const el of getDirectElementsByLocalName(root, tagName)) {
    const url = isSafeHttpUrl(readNodeText(el));
    if (url && !target.includes(url)) target.push(url);
  }
}

function sortMediaCandidates(candidates: VastMediaCandidate[]): VastMediaCandidate[] {
  const mimeRank = (mime: string, url: string): number => {
    const lowerMime = mime.toLowerCase();
    const lowerUrl = url.toLowerCase();
    if (lowerMime.includes('mp4') || /\.mp4(\?|$)/.test(lowerUrl)) return 0;
    if (lowerMime.includes('webm') || /\.webm(\?|$)/.test(lowerUrl)) return 1;
    if (lowerMime.includes('ogg') || /\.ogv(\?|$)/.test(lowerUrl)) return 2;
    return 3;
  };

  // Prefer lightest 360p first (tiny file, instant load, zero mid-video stalls), then 480p, then 720p.
  const heightRank = (height: number, bitrate: number): number => {
    const h = height > 0 ? height : 0;
    if (h > 0 && h <= 400) return 0; // ~360p lightest & fastest
    if (h > 400 && h <= 540) return 1; // ~480p fallback
    if (h > 540 && h <= 800) return 2; // ~720p heavier fallback
    if (h > 800) return 3;
    if (bitrate > 0 && bitrate <= 800) return 0;
    if (bitrate <= 1200) return 1;
    return 2;
  };

  return [...candidates].sort((a, b) => {
    const hA = heightRank(a.height, a.bitrate);
    const hB = heightRank(b.height, b.bitrate);
    if (hA !== hB) return hA - hB;
    const mA = mimeRank(a.mimeType, a.url);
    const mB = mimeRank(b.mimeType, b.url);
    if (mA !== mB) return mA - mB;
    const brA = a.bitrate > 0 ? a.bitrate : 600;
    const brB = b.bitrate > 0 ? b.bitrate : 600;
    return brA - brB;
  });
}

async function preloadVideoBlob(
  url: string,
  mimeType: string,
  signal: AbortSignal,
  onProgress: (pct: number) => void
): Promise<{ blobUrl: string; usedBlob: true } | { blobUrl: null; reason: 'corrupt' | 'cors_or_network' | 'aborted' }> {
  const safeUrl = isSafeHttpUrl(url);
  if (!safeUrl) return { blobUrl: null, reason: 'corrupt' };

  const localCtrl = new AbortController();
  const onOuterAbort = () => localCtrl.abort();
  signal.addEventListener('abort', onOuterAbort, { once: true });

  // Inactivity timeout: resets whenever bytes arrive so slow steady connections finish cleanly.
  let idleTimer = window.setTimeout(() => localCtrl.abort(), 10000);
  const bumpIdle = () => {
    window.clearTimeout(idleTimer);
    idleTimer = window.setTimeout(() => localCtrl.abort(), 10000);
  };

  try {
    const res = await fetch(safeUrl, {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      referrerPolicy: 'strict-origin-when-cross-origin',
      signal: localCtrl.signal,
    });
    if (!res.ok) {
      return { blobUrl: null, reason: res.status === 404 || res.status === 410 ? 'corrupt' : 'cors_or_network' };
    }

    const totalHeader = Number(res.headers.get('content-length') || '0');
    const contentType = res.headers.get('content-type') || '';
    if (contentType && !contentType.includes('video') && !contentType.includes('octet-stream')) {
      return { blobUrl: null, reason: 'corrupt' };
    }

    let blob: Blob;
    if (res.body && typeof res.body.getReader === 'function') {
      const reader = res.body.getReader();
      const chunks: BlobPart[] = [];
      let received = 0;
      while (true) {
        bumpIdle();
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.byteLength > 0) {
          chunks.push(new Uint8Array(value));
          received += value.byteLength;
          if (totalHeader > 0) {
            onProgress(Math.min(99, Math.round((received / totalHeader) * 100)));
          }
        }
      }
      blob = new Blob(chunks, { type: mimeType || contentType || 'video/mp4' });
    } else {
      bumpIdle();
      blob = await res.blob();
    }

    // Reject broken/empty placeholder files (e.g. tiny 70B-5KB responses).
    if (blob.size < 25_000) {
      return { blobUrl: null, reason: 'corrupt' };
    }

    onProgress(100);
    return { blobUrl: URL.createObjectURL(blob), usedBlob: true };
  } catch {
    if (signal.aborted) return { blobUrl: null, reason: 'aborted' };
    return { blobUrl: null, reason: 'cors_or_network' };
  } finally {
    window.clearTimeout(idleTimer);
    signal.removeEventListener('abort', onOuterAbort);
  }
}

const activePixelBeacons = new Set<HTMLImageElement>();

function fireImageBeacon(url: string) {
  try {
    const img = new Image();
    img.referrerPolicy = 'strict-origin-when-cross-origin';
    const cleanup = () => activePixelBeacons.delete(img);
    img.onload = cleanup;
    img.onerror = cleanup;
    activePixelBeacons.add(img);
    img.src = url;
  } catch {
    // ignore beacon errors
  }
}

function firePixel(url: string) {
  const safe = isSafeHttpUrl(url);
  if (!safe) return;
  try {
    // Send credentials and Referer so ad networks (e.g. HilltopAds) record valid cookies & domain attribution.
    void fetch(safe, {
      method: 'GET',
      mode: 'cors',
      credentials: 'include',
      cache: 'no-store',
      keepalive: true,
      referrerPolicy: 'strict-origin-when-cross-origin',
    })
      .then((res) => {
        if (!res.ok) fireImageBeacon(safe);
      })
      .catch(() => {
        fireImageBeacon(safe);
      });
  } catch {
    fireImageBeacon(safe);
  }
}

function mergeUniqueStrings(base: string[], extra: string[]): string[] {
  const out = [...base];
  for (const item of extra) {
    if (!out.includes(item)) out.push(item);
  }
  return out;
}

function mergeTrackingMaps(
  base: Record<string, string[]>,
  extra: Record<string, string[]>
): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const [key, urls] of Object.entries(base)) {
    out[key] = [...urls];
  }
  for (const [key, urls] of Object.entries(extra)) {
    out[key] = mergeUniqueStrings(out[key] || [], urls);
  }
  return out;
}

function parseInlineAd(
  inline: Element,
  wrapperBucket: {
    impressions: string[];
    errorUrls: string[];
    clickTracking: string[];
    tracking: Record<string, string[]>;
  }
): ParsedVastAd | null {
  const impressions: string[] = [];
  const errorUrls: string[] = [];
  const clickTracking: string[] = [];
  const tracking: Record<string, string[]> = {};

  collectUniqueUrls(inline, 'Impression', impressions);
  collectUniqueUrls(inline, 'Error', errorUrls);
  collectUniqueUrls(inline, 'ClickTracking', clickTracking);
  collectTracking(inline, tracking);

  const linear = inline.getElementsByTagName('Linear')[0];
  if (!linear) return null;

  const durationSec = Math.max(
    0,
    parseVastTime(readNodeText(linear.getElementsByTagName('Duration')[0])) || 0
  );
  const skipOffsetRaw = linear.getAttribute('skipoffset');
  const parsedSkip = parseVastTime(skipOffsetRaw, durationSec);

  const clickThrough = isSafeHttpUrl(
    readNodeText(linear.getElementsByTagName('ClickThrough')[0])
  );

  const rawMedia: VastMediaCandidate[] = [];
  for (const el of getDirectElementsByLocalName(linear, 'MediaFile')) {
    const url = isSafeHttpUrl(readNodeText(el));
    if (!url) continue;
    const mimeType = (el.getAttribute('type') || '').trim().toLowerCase();
    const delivery = (el.getAttribute('delivery') || 'progressive').trim().toLowerCase();
    if (delivery && delivery !== 'progressive') continue;
    const isPlayableMime =
      mimeType.includes('mp4') ||
      mimeType.includes('webm') ||
      mimeType.includes('ogg') ||
      /\.(mp4|webm|ogv)(\?|$)/i.test(url);
    if (!isPlayableMime) continue;
    rawMedia.push({
      url,
      mimeType: mimeType || (url.toLowerCase().includes('.webm') ? 'video/webm' : 'video/mp4'),
      bitrate: Number(el.getAttribute('bitrate')) || 0,
      width: Number(el.getAttribute('width')) || 0,
      height: Number(el.getAttribute('height')) || 0,
    });
  }

  const sorted = sortMediaCandidates(rawMedia);
  if (sorted.length === 0) return null;

  return {
    mediaFiles: sorted,
    durationSec,
    skipOffsetSec: parsedSkip !== null && parsedSkip > 0 ? Math.floor(parsedSkip) : null,
    clickThrough,
    clickTracking: mergeUniqueStrings(wrapperBucket.clickTracking, clickTracking),
    impressions: mergeUniqueStrings(wrapperBucket.impressions, impressions),
    errorUrls: mergeUniqueStrings(wrapperBucket.errorUrls, errorUrls),
    tracking: mergeTrackingMaps(wrapperBucket.tracking, tracking),
  };
}

async function fetchAndParseVast(
  tagUrl: string,
  depth = 0,
  accum?: {
    impressions: string[];
    errorUrls: string[];
    clickTracking: string[];
    tracking: Record<string, string[]>;
  }
): Promise<ParsedVastAd[]> {
  if (depth > MAX_WRAPPER_DEPTH) return [];
  const safeTag = isSafeHttpUrl(tagUrl);
  if (!safeTag) return [];

  const bucket = accum ?? {
    impressions: [],
    errorUrls: [],
    clickTracking: [],
    tracking: {},
  };

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 9000);
  let xmlText = '';
  try {
    let res: Response;
    try {
      res = await fetch(safeTag, {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
        referrerPolicy: 'strict-origin-when-cross-origin',
        signal: controller.signal,
      });
    } catch {
      if (controller.signal.aborted) return [];
      // Fallback without credentials if a strict browser extension blocks third-party cookies on XHR/fetch.
      res = await fetch(safeTag, {
        method: 'GET',
        credentials: 'omit',
        cache: 'no-store',
        referrerPolicy: 'strict-origin-when-cross-origin',
        signal: controller.signal,
      });
    }
    if (!res.ok) return [];
    xmlText = await res.text();
  } catch {
    return [];
  } finally {
    window.clearTimeout(timeout);
  }

  if (!xmlText || !xmlText.includes('<VAST')) return [];

  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'text/xml');
  if (doc.querySelector('parsererror')) return [];

  const inlineNodes = getDirectElementsByLocalName(doc, 'InLine');
  const parsedAds: ParsedVastAd[] = [];
  for (const inline of inlineNodes) {
    const parsed = parseInlineAd(inline, bucket);
    if (parsed) parsedAds.push(parsed);
  }
  if (parsedAds.length > 0) {
    // Prefer shorter creatives first (e.g. 14-15s instead of 30-38s) for smaller files and instant loading.
    parsedAds.sort((a, b) => {
      const dA = a.durationSec > 0 ? a.durationSec : 99;
      const dB = b.durationSec > 0 ? b.durationSec : 99;
      return dA - dB;
    });
    return parsedAds;
  }

  const wrapper = doc.getElementsByTagName('Wrapper')[0];
  if (wrapper) {
    collectUniqueUrls(wrapper, 'Impression', bucket.impressions);
    collectUniqueUrls(wrapper, 'Error', bucket.errorUrls);
    collectUniqueUrls(wrapper, 'ClickTracking', bucket.clickTracking);
    collectTracking(wrapper, bucket.tracking);
    const nextTag = isSafeHttpUrl(readNodeText(wrapper.getElementsByTagName('VASTAdTagURI')[0]));
    if (!nextTag) return [];
    return fetchAndParseVast(nextTag, depth + 1, bucket);
  }

  return [];
}

function computeRequiredSeconds(durationSec: number, skipOffsetSec: number | null): number {
  const safeDuration =
    Number.isFinite(durationSec) && durationSec > 0 ? Math.floor(durationSec) : 0;
  if (safeDuration <= 0) {
    return skipOffsetSec !== null
      ? Math.max(MIN_REQUIRED_SECONDS, skipOffsetSec)
      : MAX_DEFAULT_REQUIRED_SECONDS;
  }
  if (skipOffsetSec !== null && skipOffsetSec >= MIN_REQUIRED_SECONDS) {
    return Math.min(safeDuration, skipOffsetSec);
  }
  if (safeDuration <= MAX_DEFAULT_REQUIRED_SECONDS) {
    return safeDuration;
  }
  return MAX_DEFAULT_REQUIRED_SECONDS;
}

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
  const [vastAds, setVastAds] = useState<ParsedVastAd[]>([]);
  const [adIdx, setAdIdx] = useState(0);
  const [mediaIdx, setMediaIdx] = useState(0);
  // Start muted so mobile/desktop/iframe autoplay always succeeds without stopping.
  const [muted, setMuted] = useState(true);
  const [needsUserTap, setNeedsUserTap] = useState(false);
  const [buffering, setBuffering] = useState(true);
  const [loadProgress, setLoadProgress] = useState(0);
  const [activeSrc, setActiveSrc] = useState<string | null>(null);
  const [isBlobSrc, setIsBlobSrc] = useState(false);
  const [watchedSec, setWatchedSec] = useState(0);
  const [durationSec, setDurationSec] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string>('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const firedEventsRef = useRef<Set<string>>(new Set());
  const grantedRef = useRef(false);
  const cancelledRef = useRef(false);
  const preloadAbortRef = useRef<AbortController | null>(null);
  const blobUrlRef = useRef<string | null>(null);
  const resumeTimeRef = useRef(0);
  const lastMediaTimeRef = useRef(0);
  const lastProgressAtRef = useRef(0);
  const nudgedPlayRef = useRef(false);
  const stallTimerRef = useRef<number | null>(null);
  const switchingRef = useRef(false);

  const vastAd = vastAds[adIdx] ?? null;

  const revokeBlobUrl = useCallback(() => {
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }
  }, []);

  const fireOnce = useCallback((eventKey: string, urls: string[]) => {
    if (firedEventsRef.current.has(eventKey)) return;
    firedEventsRef.current.add(eventKey);
    for (const url of urls) firePixel(url);
  }, []);

  const fireErrorPixels = useCallback((ad: ParsedVastAd | null, code: string) => {
    if (!ad) return;
    for (const url of ad.errorUrls) {
      firePixel(url.replace(/\[ERRORCODE\]/gi, encodeURIComponent(code)));
    }
  }, []);

  const clearStallTimer = useCallback(() => {
    if (stallTimerRef.current !== null) {
      window.clearTimeout(stallTimerRef.current);
      stallTimerRef.current = null;
    }
  }, []);

  const advanceToFallback = useCallback(() => {
    if (switchingRef.current) return;
    const currentAd = vastAds[adIdx];
    if (!currentAd) return;

    switchingRef.current = true;
    clearStallTimer();
    revokeBlobUrl();
    nudgedPlayRef.current = false;
    lastProgressAtRef.current = Date.now();

    if (mediaIdx + 1 < currentAd.mediaFiles.length) {
      const nextMedia = currentAd.mediaFiles[mediaIdx + 1];
      const v = videoRef.current;
      resumeTimeRef.current = v && Number.isFinite(v.currentTime) ? v.currentTime : 0;
      lastMediaTimeRef.current = resumeTimeRef.current;
      setBuffering(true);
      setNeedsUserTap(false);
      setIsBlobSrc(false);
      setActiveSrc(nextMedia.url);
      setMediaIdx((i) => i + 1);
      window.setTimeout(() => {
        switchingRef.current = false;
      }, 250);
      return;
    }

    fireErrorPixels(currentAd, '405');

    if (adIdx + 1 < vastAds.length) {
      const nextAd = vastAds[adIdx + 1];
      resumeTimeRef.current = 0;
      lastMediaTimeRef.current = 0;
      setBuffering(true);
      setNeedsUserTap(false);
      setIsBlobSrc(false);
      setActiveSrc(nextAd.mediaFiles[0]?.url ?? null);
      setDurationSec(nextAd.durationSec || 0);
      setAdIdx((i) => i + 1);
      setMediaIdx(0);
      window.setTimeout(() => {
        switchingRef.current = false;
      }, 250);
      return;
    }

    switchingRef.current = false;
    setErrorMsg(
      ar
        ? 'تعذّر استمرار تشغيل الفيديو الإعلاني على اتصالك الحالي. اضغط إعادة المحاولة.'
        : 'Could not keep playing this video ad on your connection. Please retry.'
    );
    setStage('error');
  }, [adIdx, ar, clearStallTimer, fireErrorPixels, mediaIdx, revokeBlobUrl, vastAds]);

  const loadVideoAd = useCallback(async () => {
    clearStallTimer();
    preloadAbortRef.current?.abort();
    const preloadCtrl = new AbortController();
    preloadAbortRef.current = preloadCtrl;
    revokeBlobUrl();
    switchingRef.current = false;
    setStage('checking');
    setErrorMsg('');
    setVastAds([]);
    setAdIdx(0);
    setMediaIdx(0);
    setActiveSrc(null);
    setIsBlobSrc(false);
    setLoadProgress(0);
    setMuted(true);
    setNeedsUserTap(false);
    setBuffering(true);
    setWatchedSec(0);
    setDurationSec(0);
    resumeTimeRef.current = 0;
    lastMediaTimeRef.current = 0;
    lastProgressAtRef.current = Date.now();
    nudgedPlayRef.current = false;
    firedEventsRef.current = new Set();

    const blocked = await checkCosmeticBaitBlocked();
    if (cancelledRef.current || preloadCtrl.signal.aborted) return;
    if (blocked) {
      setStage('adblock');
      return;
    }

    setStage('loading');
    const parsedList = await fetchAndParseVast(VAST_VIDEO_AD_URL);
    if (cancelledRef.current || preloadCtrl.signal.aborted) return;
    if (parsedList.length === 0) {
      setErrorMsg(
        ar
          ? 'لا يوجد إعلان فيديو متاح حالياً. تأكد من إيقاف مانع الإعلانات وحاول مرة أخرى.'
          : 'No video ad is available right now. Make sure ad blockers are disabled and try again.'
      );
      setStage('error');
      return;
    }

    // Preload the full tiny 360p video into memory (Blob URL) so playback never stops halfway through.
    let chosenAdIdx = 0;
    let chosenMediaIdx = 0;
    let chosenSrc: string | null = null;
    let chosenIsBlob = false;

    for (let a = 0; a < parsedList.length && !chosenSrc; a++) {
      const candidateAd = parsedList[a];
      for (let m = 0; m < candidateAd.mediaFiles.length; m++) {
        const media = candidateAd.mediaFiles[m];
        setLoadProgress(0);
        const result = await preloadVideoBlob(
          media.url,
          media.mimeType,
          preloadCtrl.signal,
          (pct) => {
            if (!cancelledRef.current && !preloadCtrl.signal.aborted) {
              setLoadProgress(pct);
            }
          }
        );
        if (cancelledRef.current || preloadCtrl.signal.aborted) return;
        if (result.blobUrl !== null) {
          blobUrlRef.current = result.blobUrl;
          chosenAdIdx = a;
          chosenMediaIdx = m;
          chosenSrc = result.blobUrl;
          chosenIsBlob = true;
          break;
        }
        // Skip broken/tiny placeholder files and try the next candidate.
        if (result.reason === 'corrupt') {
          continue;
        }
        // If CORS or preload failed, fall back to direct streaming for this first valid candidate.
        chosenAdIdx = a;
        chosenMediaIdx = m;
        chosenSrc = media.url;
        chosenIsBlob = false;
        break;
      }
    }

    if (!chosenSrc) {
      setErrorMsg(
        ar
          ? 'تعذّر تحميل الفيديو الإعلاني. تحقق من الاتصال وحاول مرة أخرى.'
          : 'Could not load the video ad. Check your connection and try again.'
      );
      setStage('error');
      return;
    }

    setVastAds(parsedList);
    setAdIdx(chosenAdIdx);
    setMediaIdx(chosenMediaIdx);
    setActiveSrc(chosenSrc);
    setIsBlobSrc(chosenIsBlob);
    setDurationSec(parsedList[chosenAdIdx].durationSec || 0);
    lastProgressAtRef.current = Date.now();
    setStage('playing');
  }, [ar, clearStallTimer, revokeBlobUrl]);

  useEffect(() => {
    if (!open) return;
    cancelledRef.current = false;
    grantedRef.current = false;
    void loadVideoAd();

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      cancelledRef.current = true;
      preloadAbortRef.current?.abort();
      clearStallTimer();
      revokeBlobUrl();
      document.body.style.overflow = prevOverflow;
    };
  }, [open, loadVideoAd, clearStallTimer, revokeBlobUrl]);

  // Pause while hidden and automatically resume when the user returns to the app/tab.
  useEffect(() => {
    if (!open || stage !== 'playing') return;
    const handleVisibility = () => {
      const video = videoRef.current;
      if (!video) return;
      if (document.hidden) {
        video.pause();
        return;
      }
      lastProgressAtRef.current = Date.now();
      nudgedPlayRef.current = false;
      if (!video.ended) {
        void video
          .play()
          .then(() => {
            setNeedsUserTap(false);
          })
          .catch(() => {
            setNeedsUserTap(true);
          });
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [open, stage]);

  // Auto-play the active video source immediately (always muted first for reliable start).
  useEffect(() => {
    if (!open || stage !== 'playing' || !vastAd || !activeSrc) return;
    const video = videoRef.current;
    if (!video) return;

    let aborted = false;
    setBuffering(!isBlobSrc);
    setNeedsUserTap(false);
    nudgedPlayRef.current = false;
    lastProgressAtRef.current = Date.now();

    const tryPlay = async () => {
      try {
        video.defaultMuted = true;
        video.muted = muted;
        await video.play();
        if (!aborted) {
          setNeedsUserTap(false);
        }
      } catch {
        try {
          video.defaultMuted = true;
          video.muted = true;
          if (!aborted) setMuted(true);
          await video.play();
          if (!aborted) {
            setNeedsUserTap(false);
          }
        } catch {
          if (!aborted) {
            setNeedsUserTap(true);
            setBuffering(false);
          }
        }
      }
    };

    void tryPlay();
    return () => {
      aborted = true;
    };
    // Intentionally re-run only when stage/creative/source URL changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, stage, adIdx, mediaIdx, activeSrc, vastAd]);

  // Gentle watchdog: resume if paused unexpectedly; only switch source on direct-stream stalls.
  useEffect(() => {
    if (!open || stage !== 'playing' || !vastAd) return;
    const timer = window.setInterval(() => {
      if (document.hidden || needsUserTap || switchingRef.current) {
        lastProgressAtRef.current = Date.now();
        return;
      }
      const video = videoRef.current;
      if (!video || video.ended) return;

      const stalledForMs = Date.now() - lastProgressAtRef.current;
      if (stalledForMs >= 3500 && !nudgedPlayRef.current) {
        nudgedPlayRef.current = true;
        if (!isBlobSrc) setBuffering(true);
        void video.play().catch(() => {
          if (!document.hidden && video.paused) {
            setNeedsUserTap(true);
            setBuffering(false);
          }
        });
      } else if (!isBlobSrc && stalledForMs >= 12000) {
        advanceToFallback();
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [open, stage, vastAd, isBlobSrc, needsUserTap, advanceToFallback]);

  if (!open) return null;

  const activeMedia = vastAd?.mediaFiles[mediaIdx] ?? null;
  const requiredSec = computeRequiredSeconds(durationSec, vastAd?.skipOffsetSec ?? null);
  const canClaimNow = watchedSec >= requiredSec;
  const remainingSec = Math.max(0, Math.ceil(requiredSec - watchedSec));
  const progressPct = Math.min(100, Math.round((watchedSec / Math.max(1, requiredSec)) * 100));

  const handleVideoLoadedMeta = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const v = e.currentTarget;
    if (Number.isFinite(v.duration) && v.duration > 0) {
      setDurationSec(v.duration);
    }
    const seekTarget = resumeTimeRef.current;
    if (seekTarget > 0.5 && Number.isFinite(v.duration) && seekTarget < v.duration - 1.5) {
      try {
        v.currentTime = seekTarget;
      } catch {
        // ignore seek errors on non-seekable streams
      }
      resumeTimeRef.current = 0;
    }
  };

  const handleVideoReady = () => {
    setBuffering(false);
  };

  const handleVideoPlaying = () => {
    clearStallTimer();
    setBuffering(false);
    setNeedsUserTap(false);
    lastProgressAtRef.current = Date.now();
    nudgedPlayRef.current = false;
    if (!vastAd) return;
    fireOnce(`${adIdx}:impression`, vastAd.impressions);
    fireOnce(`${adIdx}:start`, vastAd.tracking.start || []);
  };

  const handleVideoStalled = () => {
    // Only retry gently when streaming over the network; never show a false spinner over healthy playback.
    if (document.hidden || needsUserTap || isBlobSrc) return;
    clearStallTimer();
    stallTimerRef.current = window.setTimeout(() => {
      const v = videoRef.current;
      if (!v || v.ended || document.hidden) return;
      if (v.readyState < 3) setBuffering(true);
      void v.play().catch(() => {});
    }, 1500);
  };

  const handleVideoPause = () => {
    const v = videoRef.current;
    if (!v || v.ended || document.hidden || switchingRef.current) return;
    if (vastAd?.tracking.pause) {
      fireOnce(`${adIdx}:pause`, vastAd.tracking.pause);
    }
  };

  const handleVideoTimeUpdate = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const v = e.currentTarget;
    const cur = v.currentTime || 0;
    const delta = cur - lastMediaTimeRef.current;

    if (delta > 0.01) {
      lastProgressAtRef.current = Date.now();
      nudgedPlayRef.current = false;
      clearStallTimer();
      setBuffering(false);
      setNeedsUserTap(false);
      // Accumulate real forward playback deltas so fallback switches never freeze the timer.
      if (delta < 2.5) {
        setWatchedSec((prev) => prev + delta);
      }
    }
    lastMediaTimeRef.current = cur;

    if (!vastAd) return;
    if (cur > 0.05 && !v.paused) {
      fireOnce(`${adIdx}:impression`, vastAd.impressions);
      fireOnce(`${adIdx}:start`, vastAd.tracking.start || []);
    }
    const total = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : vastAd.durationSec;
    if (total > 0) {
      const ratio = cur / total;
      if (ratio >= 0.25) fireOnce(`${adIdx}:firstQuartile`, vastAd.tracking.firstQuartile || []);
      if (ratio >= 0.5) fireOnce(`${adIdx}:midpoint`, vastAd.tracking.midpoint || []);
      if (ratio >= 0.75) fireOnce(`${adIdx}:thirdQuartile`, vastAd.tracking.thirdQuartile || []);
    }
  };

  const handleVideoEnded = () => {
    clearStallTimer();
    setNeedsUserTap(false);
    setBuffering(false);
    setWatchedSec((prev) => Math.max(prev, requiredSec));
    if (vastAd) {
      fireOnce(`${adIdx}:impression`, vastAd.impressions);
      fireOnce(`${adIdx}:start`, vastAd.tracking.start || []);
      fireOnce(`${adIdx}:complete`, vastAd.tracking.complete || []);
    }
    setStage('complete');
  };

  const handleVideoError = () => {
    advanceToFallback();
  };

  const handleResumeClick = () => {
    const v = videoRef.current;
    if (!v) return;
    lastProgressAtRef.current = Date.now();
    nudgedPlayRef.current = false;
    void v
      .play()
      .then(() => {
        setNeedsUserTap(false);
        if (vastAd?.tracking.resume) fireOnce(`${adIdx}:resume`, vastAd.tracking.resume);
      })
      .catch(() => {
        // Fallback to muted if unmuted play was rejected on gesture retry.
        v.muted = true;
        setMuted(true);
        void v
          .play()
          .then(() => {
            setNeedsUserTap(false);
            if (vastAd?.tracking.resume) fireOnce(`${adIdx}:resume`, vastAd.tracking.resume);
          })
          .catch(() => {});
      });
  };

  const handleToggleMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    const v = videoRef.current;
    const next = !muted;
    setMuted(next);
    if (v) v.muted = next;
    if (vastAd) {
      if (next && vastAd.tracking.mute) fireOnce(`${adIdx}:mute`, vastAd.tracking.mute);
      if (!next && vastAd.tracking.unmute) fireOnce(`${adIdx}:unmute`, vastAd.tracking.unmute);
    }
  };

  const handleSponsorClick = () => {
    if (!vastAd) return;
    fireOnce(`${adIdx}:click`, vastAd.clickTracking);
  };

  const handleSkipAndFinish = () => {
    if (!canClaimNow) return;
    clearStallTimer();
    const v = videoRef.current;
    if (v) v.pause();
    if (vastAd) {
      fireOnce(`${adIdx}:impression`, vastAd.impressions);
      fireOnce(`${adIdx}:start`, vastAd.tracking.start || []);
      if (!firedEventsRef.current.has(`${adIdx}:complete`)) {
        fireOnce(`${adIdx}:skip`, vastAd.tracking.skip || []);
      }
    }
    setStage('complete');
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
      className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/85 p-3 backdrop-blur-md sm:p-4"
      onClick={stage === 'playing' ? undefined : onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="sd-pop-in relative my-auto w-full max-w-lg max-h-[calc(100dvh-1.5rem)] overflow-y-auto rounded-[22px] border border-[#14C8A5]/35 bg-gradient-to-b from-[#132238] to-[#0B1526] p-4 text-white shadow-[0_0_45px_rgba(20,200,165,0.18)] sm:max-h-[calc(100dvh-2rem)] sm:rounded-[24px] sm:p-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#14C8A5] sm:text-xs">
              {ar ? 'إعلان فيديو بمكافأة' : 'Rewarded Video Ad'}
            </p>
            <h2 className="mt-0.5 font-display text-lg font-extrabold leading-snug sm:text-xl">
              {ar ? 'شاهد الفيديو واربح المكافأة' : 'Watch Video to Claim Reward'}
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
            {stage === 'playing'
              ? canClaimNow
                ? ar
                  ? 'يمكنك استلام المكافأة الآن'
                  : 'Reward ready to claim'
                : ar
                ? `متبقي ${remainingSec} ثانية`
                : `${remainingSec}s remaining`
              : ar
              ? 'مشاهدة الفيديو داخل التطبيق'
              : 'In-app video playback'}
          </span>
        </div>

        {(stage === 'checking' || stage === 'loading') && (
          <div className="mt-4 flex min-h-[240px] flex-col items-center justify-center rounded-2xl border border-slate-700/70 bg-[#08101E]/90 p-5 text-center">
            <Loader2 className="h-9 w-9 animate-spin text-[#14C8A5]" />
            <p className="mt-3 text-xs font-bold text-slate-300">
              {stage === 'checking'
                ? ar
                  ? 'جاري التحقق...'
                  : 'Checking availability...'
                : loadProgress > 0
                ? ar
                  ? `جاري تحضير الفيديو... ${loadProgress}%`
                  : `Preparing video... ${loadProgress}%`
                : ar
                ? 'جاري تحميل إعلان الفيديو...'
                : 'Loading video ad...'}
            </p>
            {stage === 'loading' && (
              <div className="mt-3 h-1.5 w-48 overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-[#14C8A5] transition-[width] duration-150"
                  style={{ width: `${Math.max(8, loadProgress)}%` }}
                />
              </div>
            )}
          </div>
        )}

        {stage === 'adblock' && (
          <div className="mt-4 flex min-h-[220px] flex-col items-center justify-center rounded-2xl border border-rose-500/45 bg-rose-500/10 p-5 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/20 text-rose-400 ring-1 ring-rose-500/40">
              <ShieldAlert className="h-7 w-7" />
            </div>
            <h3 className="mt-3 text-base font-extrabold text-rose-300">
              {ar ? 'يرجى إيقاف مانع الإعلانات!' : 'Please Disable Your Ad Blocker!'}
            </h3>
            <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-slate-200">
              {ar
                ? 'تم اكتشاف مانع إعلانات (مثل AdBlock أو AdGuard أو درع Brave). قم بإيقافه ثم اضغط إعادة التحقق لمشاهدة الفيديو وكسب النقاط.'
                : 'An ad blocker (such as AdBlock, AdGuard, or Brave Shields) was detected. Disable it and tap Check Again to watch the video ad.'}
            </p>
            <button
              type="button"
              onClick={() => void loadVideoAd()}
              className="sd-press mt-4 inline-flex items-center gap-2 rounded-xl bg-rose-500 px-5 py-2.5 text-sm font-extrabold text-white hover:bg-rose-400"
            >
              <RotateCcw className="h-4 w-4" />
              {ar ? 'إعادة التحقق' : 'Check Again'}
            </button>
          </div>
        )}

        {stage === 'error' && (
          <div className="mt-4 flex min-h-[220px] flex-col items-center justify-center rounded-2xl border border-amber-500/40 bg-amber-500/10 p-5 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40">
              <AlertTriangle className="h-7 w-7" />
            </div>
            <h3 className="mt-3 text-base font-extrabold text-amber-300">
              {ar ? 'تعذّر عرض الفيديو الإعلاني' : 'Video Ad Unavailable'}
            </h3>
            <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-slate-200">
              {errorMsg}
            </p>
            <button
              type="button"
              onClick={() => void loadVideoAd()}
              className="sd-press mt-4 inline-flex items-center gap-2 rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-extrabold text-[#0B1120] hover:bg-amber-300"
            >
              <RotateCcw className="h-4 w-4" />
              {ar ? 'إعادة المحاولة' : 'Try Again'}
            </button>
          </div>
        )}

        {stage === 'playing' && activeMedia && activeSrc && (
          <div className="mt-4 space-y-3">
            <div className="relative flex aspect-video max-h-[52vh] w-full items-center justify-center overflow-hidden rounded-2xl border border-slate-700/80 bg-black">
              <video
                key={`${adIdx}-${activeSrc}`}
                ref={videoRef}
                src={activeSrc}
                autoPlay
                playsInline
                preload="auto"
                muted={muted}
                controls={false}
                disablePictureInPicture
                onLoadedMetadata={handleVideoLoadedMeta}
                onCanPlay={handleVideoReady}
                onCanPlayThrough={handleVideoReady}
                onPlaying={handleVideoPlaying}
                onWaiting={() => {
                  if (!isBlobSrc) setBuffering(true);
                }}
                onStalled={handleVideoStalled}
                onPause={handleVideoPause}
                onTimeUpdate={handleVideoTimeUpdate}
                onEnded={handleVideoEnded}
                onError={handleVideoError}
                className="h-full w-full bg-black object-contain"
              />

              {/* Top overlay badges */}
              <div className="pointer-events-none absolute inset-x-2.5 top-2.5 flex items-center justify-between gap-2">
                <span className="rounded-lg bg-black/70 px-2 py-1 text-[10px] font-extrabold text-[#45E6C6] backdrop-blur-sm">
                  {ar ? 'إعلان' : 'AD'} ·{' '}
                  <span className="font-mono tabular-nums">
                    {canClaimNow ? '✓' : `${remainingSec}s`}
                  </span>
                </span>

                <button
                  type="button"
                  onClick={handleToggleMute}
                  aria-label={muted ? (ar ? 'تشغيل الصوت' : 'Unmute') : ar ? 'كتم الصوت' : 'Mute'}
                  className="pointer-events-auto inline-flex h-8 items-center gap-1.5 rounded-lg bg-black/75 px-2.5 text-[11px] font-bold text-white backdrop-blur-sm hover:bg-black/90"
                >
                  {muted ? (
                    <>
                      <VolumeX className="h-4 w-4 text-amber-300" />
                      <span>{ar ? 'الصوت' : 'Sound'}</span>
                    </>
                  ) : (
                    <Volume2 className="h-4 w-4 text-[#45E6C6]" />
                  )}
                </button>
              </div>

              {/* Buffering spinner */}
              {buffering && !needsUserTap && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/30">
                  <Loader2 className="h-9 w-9 animate-spin text-[#14C8A5]" />
                </div>
              )}

              {/* Tap-to-play overlay only when the browser genuinely requires user interaction */}
              {needsUserTap && (
                <button
                  type="button"
                  onClick={handleResumeClick}
                  className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/55 text-white transition-colors hover:bg-black/45"
                >
                  <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[#14C8A5] text-[#051318] shadow-lg">
                    <Play className="ms-0.5 h-6 w-6 fill-current" />
                  </span>
                  <span className="text-xs font-extrabold">
                    {ar ? 'اضغط لتشغيل الفيديو' : 'Tap to Play Video'}
                  </span>
                </button>
              )}

              {/* Bottom slim progress bar */}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-white/20">
                <div
                  className="h-full bg-[#14C8A5] transition-[width] duration-200 ease-linear"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              {vastAd?.clickThrough ? (
                <a
                  href={vastAd.clickThrough}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={handleSponsorClick}
                  className="sd-press inline-flex items-center gap-1.5 rounded-xl border border-slate-600/80 bg-white/[0.06] px-3.5 py-2.5 text-xs font-bold text-slate-200 hover:bg-white/[0.12]"
                >
                  <ExternalLink className="h-3.5 w-3.5 text-[#38BDF8]" />
                  <span>{ar ? 'زيارة المعلن' : 'Learn More'}</span>
                </a>
              ) : (
                <span className="text-[11px] font-semibold text-slate-400">
                  {ar
                    ? 'لا تغلق النافذة حتى ينتهي العد'
                    : 'Keep playing until the timer completes'}
                </span>
              )}

              <button
                type="button"
                disabled={!canClaimNow}
                onClick={handleSkipAndFinish}
                className={`sd-press inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-extrabold transition-all ${
                  canClaimNow
                    ? 'bg-gradient-to-r from-[#14C8A5] to-[#0EA587] text-[#051318] shadow-[0_4px_18px_rgba(20,200,165,0.35)] hover:brightness-105'
                    : 'cursor-not-allowed bg-slate-800 text-slate-400'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span className="tabular-nums">
                  {canClaimNow
                    ? ar
                      ? 'استلام المكافأة'
                      : 'Claim Reward'
                    : ar
                    ? `انتظر ${remainingSec} ث`
                    : `Wait ${remainingSec}s`}
                </span>
              </button>
            </div>
          </div>
        )}

        {stage === 'complete' && (
          <div className="mt-4 flex min-h-[210px] flex-col items-center justify-center rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-5 text-center">
            <CheckCircle2 className="h-12 w-12 text-emerald-400" />
            <h3 className="mt-2.5 text-base font-extrabold text-emerald-300">
              {ar ? 'تمت مشاهدة الفيديو بنجاح!' : 'Video Completed!'}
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
