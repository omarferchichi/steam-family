import { useEffect } from 'react';
import { AppPage } from '../types/steamdrop';
import { ADSTERRA_CONFIG, OVERLAY_AD_PAGES } from '../lib/adsConfig';

interface AdsterraScriptsProps {
  page: AppPage;
  isAuthenticated: boolean;
}

const SOCIAL_BAR_SCRIPT_ID = 'sd-adsterra-social-bar';
const POPUNDER_SCRIPT_ID = 'sd-adsterra-popunder';

let socialBarInjected = false;
let popunderInjected = false;

function scheduleIdle(fn: () => void, delayMs: number): () => void {
  let cancelled = false;
  let idleId: number | null = null;
  const timerId = window.setTimeout(() => {
    if (cancelled) return;
    if (typeof window.requestIdleCallback === 'function') {
      idleId = window.requestIdleCallback(
        () => {
          if (!cancelled) fn();
        },
        { timeout: 2500 }
      );
    } else {
      fn();
    }
  }, delayMs);

  return () => {
    cancelled = true;
    window.clearTimeout(timerId);
    if (idleId !== null && typeof window.cancelIdleCallback === 'function') {
      window.cancelIdleCallback(idleId);
    }
  };
}

function canLoadPopunder(): boolean {
  if (!ADSTERRA_CONFIG.enablePopunder || popunderInjected) return false;
  if (document.getElementById(POPUNDER_SCRIPT_ID)) return false;
  try {
    const raw = window.sessionStorage.getItem(ADSTERRA_CONFIG.popunderStorageKey);
    const lastTs = raw ? Number(raw) : 0;
    if (Number.isFinite(lastTs) && lastTs > 0) {
      if (Date.now() - lastTs < ADSTERRA_CONFIG.popunderCooldownMs) {
        return false;
      }
    }
  } catch {
    // sessionStorage unavailable — fall back to in-memory flag only
  }
  return true;
}

function injectExternalScript(id: string, src: string, onLoadSuccess?: () => void) {
  if (document.getElementById(id)) return;
  const script = document.createElement('script');
  script.id = id;
  script.async = true;
  script.setAttribute('data-cfasync', 'false');
  script.referrerPolicy = 'no-referrer-when-downgrade';
  script.src = src;
  script.onload = () => {
    onLoadSuccess?.();
  };
  script.onerror = () => {
    // Gracefully fail silently when blocked by ad blocker or network issue
    script.remove();
  };
  document.body.appendChild(script);
}

/**
 * Loads Adsterra Social Bar and Popunder scripts:
 * - Strictly once per page/session (never duplicates on SPA route changes)
 * - Strictly deferred until after initial render (zero speed impact)
 * - Strictly excluded from Login, Register, Admin, Redeem, Store Buy, and Rewarded Ads pages
 */
export function AdsterraScripts({ page, isAuthenticated }: AdsterraScriptsProps) {
  const allowed = isAuthenticated && OVERLAY_AD_PAGES.has(page);

  useEffect(() => {
    if (!allowed) return;

    const cancelSocial = scheduleIdle(() => {
      if (!ADSTERRA_CONFIG.enableSocialBar || socialBarInjected) return;
      if (document.getElementById(SOCIAL_BAR_SCRIPT_ID)) return;
      socialBarInjected = true;
      injectExternalScript(SOCIAL_BAR_SCRIPT_ID, ADSTERRA_CONFIG.socialBarUrl);
    }, 1200);

    const cancelPopunder = scheduleIdle(() => {
      if (!canLoadPopunder()) return;
      popunderInjected = true;
      try {
        window.sessionStorage.setItem(ADSTERRA_CONFIG.popunderStorageKey, String(Date.now()));
      } catch {
        // ignore storage errors
      }
      injectExternalScript(POPUNDER_SCRIPT_ID, ADSTERRA_CONFIG.popunderUrl);
    }, 1800);

    return () => {
      cancelSocial();
      cancelPopunder();
    };
  }, [allowed]);

  return null;
}
