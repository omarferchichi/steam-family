import { useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUpRight, Check, Copy, ExternalLink, Megaphone, X } from 'lucide-react';
import type { CloudAppConfig } from '../lib/firebase';

export const OKX_PROMO_URL = 'https://money.okx.com/join/C4IPS24F';
export const OKX_PROMO_CODE = 'C4IPS24F';
export const OKX_PROMO_TELEGRAM_URL = 'https://t.me/omarr_rr1';
export const OKX_PROMO_TELEGRAM_TEXT = 't.me/omarr_rr1';
export const OKX_PROMO_TITLE = 'Earn Steamfamily.store Points';
export const OKX_PROMO_AUTHOR = 'Omar';
export const OKX_PROMO_POINTS = 500;
export const OKX_PROMO_STORAGE_KEY = 'sd_promo_okx_c4ips24f_v1';

interface ResolvedPromo {
  title: string;
  author: string;
  points: number;
  url: string;
  code: string;
  telegramText: string;
  telegramUrl: string;
  customBody: string;
}

function safeHref(raw: string, fallback: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) return trimmed;
  return fallback;
}

function resolveTelegram(raw?: string): { text: string; url: string } {
  const trimmed = (raw || '').trim();
  if (!trimmed) return { text: OKX_PROMO_TELEGRAM_TEXT, url: OKX_PROMO_TELEGRAM_URL };
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return {
      text: trimmed.replace(/^https?:\/\//, ''),
      url: trimmed,
    };
  }
  const cleanHandle = trimmed.replace(/^@/, '').replace(/^t\.me\//i, '');
  if (!cleanHandle) return { text: OKX_PROMO_TELEGRAM_TEXT, url: OKX_PROMO_TELEGRAM_URL };
  return {
    text: `t.me/${cleanHandle}`,
    url: `https://t.me/${cleanHandle}`,
  };
}

function resolvePromo(config?: Partial<CloudAppConfig>): ResolvedPromo {
  const tg = resolveTelegram(config?.promoTelegram);
  const rawPoints = Number(config?.promoPoints);
  return {
    title: (config?.promoTitle || '').trim() || OKX_PROMO_TITLE,
    author: (config?.promoAuthor || '').trim() || OKX_PROMO_AUTHOR,
    points: Number.isFinite(rawPoints) && rawPoints >= 0 ? Math.floor(rawPoints) : OKX_PROMO_POINTS,
    url: safeHref(config?.promoUrl || '', OKX_PROMO_URL),
    code: (config?.promoCode || '').trim() || OKX_PROMO_CODE,
    telegramText: tg.text,
    telegramUrl: tg.url,
    customBody: (config?.promoBody || '').trim(),
  };
}

function PromoBody({ promo, compact = false }: { promo: ResolvedPromo; compact?: boolean }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(promo.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  if (promo.customBody) {
    return (
      <div
        dir="auto"
        className={`min-w-0 space-y-2.5 break-words text-start text-slate-600 dark:text-slate-300 ${
          compact ? 'text-[13px] leading-relaxed' : 'text-sm leading-relaxed'
        }`}
      >
        <p className="whitespace-pre-line">{promo.customBody}</p>
        {promo.code && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="font-semibold text-slate-900 dark:text-white">Code:</span>
            <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-100 px-2.5 py-0.5 font-mono text-xs font-semibold text-slate-900 dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-[#2DD4BF]">
              {promo.code}
              <button
                type="button"
                onClick={handleCopy}
                title="Copy code"
                aria-label="Copy referral code"
                className="text-slate-400 transition-colors hover:text-slate-900 dark:hover:text-white"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-[#14B8A6]" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
            </span>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
          {promo.url && (
            <a
              href={promo.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="break-all font-medium text-[#0D9488] underline decoration-[#0D9488]/40 underline-offset-2 hover:text-[#14B8A6] dark:text-[#2DD4BF]"
            >
              {promo.url}
            </a>
          )}
          <a
            href={promo.telegramUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="font-medium text-[#0D9488] underline decoration-[#0D9488]/40 underline-offset-2 hover:text-[#14B8A6] dark:text-[#2DD4BF]"
          >
            {promo.telegramText}
          </a>
        </div>
      </div>
    );
  }

  return (
    <div
      dir="ltr"
      className={`text-left text-slate-600 dark:text-slate-300 ${
        compact ? 'space-y-1.5 text-[13px] leading-relaxed' : 'space-y-2 text-sm leading-relaxed'
      }`}
    >
      <p className="font-semibold text-slate-900 dark:text-white">
        Follow the steps and earn {promo.points} steam points.
      </p>
      <p>
        1. <span className="font-semibold text-slate-900 dark:text-white">Install this app:</span>{' '}
        <a
          href={promo.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="break-all font-medium text-[#0D9488] underline decoration-[#0D9488]/40 underline-offset-2 hover:text-[#14B8A6] dark:text-[#2DD4BF]"
        >
          {promo.url}
        </a>
      </p>
      <p>2. Create an account and enter this referral code:</p>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-slate-900 dark:text-white">Code:</span>
        <span className="inline-flex items-center gap-2 rounded-md border border-slate-200 bg-slate-100 px-2.5 py-0.5 font-mono text-xs font-semibold tracking-wide text-slate-900 dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-[#2DD4BF]">
          {promo.code}
          <button
            type="button"
            onClick={handleCopy}
            title="Copy code"
            aria-label="Copy referral code"
            className="text-slate-400 transition-colors hover:text-slate-900 dark:hover:text-white"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-[#14B8A6]" /> : <Copy className="h-3.5 w-3.5" />}
          </button>
        </span>
      </div>
      <p>3. Complete registration and proceed to create a free card.</p>
      <p className="pt-1 text-xs font-semibold text-slate-900 dark:text-white">Important</p>
      <ul className="space-y-1 pl-1 text-xs text-slate-500 dark:text-slate-400">
        <li>- Make sure to take a screenshot when you use the code.</li>
        <li>- If you have used the app already, you are not eligible.</li>
        <li>
          - Send the email you used and the screenshot to{' '}
          <a
            href={promo.telegramUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="font-medium text-[#0D9488] underline decoration-[#0D9488]/40 underline-offset-2 hover:text-[#14B8A6] dark:text-[#2DD4BF]"
          >
            {promo.telegramText}
          </a>
          .
        </li>
      </ul>
    </div>
  );
}

interface SiteNewsCardProps {
  onOpenModal: () => void;
  config?: Partial<CloudAppConfig>;
}

export function SiteNewsCard({ onOpenModal, config }: SiteNewsCardProps) {
  if (config?.promoEnabled === false) return null;
  const promo = resolvePromo(config);

  return (
    <section className="sd-fade-up space-y-3" style={{ animationDelay: '180ms' }}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white sm:text-xl">
          Site News
        </h2>
        <span className="text-xs text-slate-500 dark:text-slate-400">Featured announcement</span>
      </div>

      <div
        role="button"
        tabIndex={0}
        onClick={onOpenModal}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpenModal();
          }
        }}
        className="sd-card-lift sd-hover-sheen group cursor-pointer overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-[#14C8A5]/55 dark:border-[#8B5CF6]/25 dark:bg-gradient-to-br dark:from-[#121D32] dark:via-[#0F1728] dark:to-[#16132B] dark:hover:border-[#14C8A5]/60 sm:p-5"
      >
        <div className="relative z-10 mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#14C8A5]/22 to-[#8B5CF6]/22 text-[#14C8A5] ring-1 ring-[#14C8A5]/40">
              <Megaphone className="h-[18px] w-[18px]" strokeWidth={2} />
            </span>
            <div className="min-w-0">
              <h3 className="truncate font-display text-base font-bold tracking-tight text-slate-900 transition-colors group-hover:text-[#0D9488] dark:text-white dark:group-hover:text-[#45E6C6]">
                {promo.title}
              </h3>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Posted by {promo.author} · <span className="font-bold text-amber-500 dark:text-[#FFD166]">{promo.points} pts reward</span>
              </p>
            </div>
          </div>
          <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#14C8A5]" />
        </div>

        <div className="relative z-10">
          <PromoBody promo={promo} compact />
        </div>
      </div>
    </section>
  );
}

interface SiteNewsModalProps {
  open: boolean;
  onClose: () => void;
  config?: Partial<CloudAppConfig>;
}

export function SiteNewsModal({ open, onClose, config }: SiteNewsModalProps) {
  if (!open || config?.promoEnabled === false) return null;
  const promo = resolvePromo(config);

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={promo.title}
      className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/75 p-4 backdrop-blur-[3px]"
      onClick={onClose}
    >
      <div
        dir="ltr"
        onClick={(e) => e.stopPropagation()}
        className="sd-pop-in relative my-auto w-full max-w-lg max-h-[calc(100dvh-2rem)] overflow-x-hidden overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 shadow-2xl dark:border-[#A78BFA]/25 dark:bg-gradient-to-b dark:from-[#121D32] dark:to-[#0C1320] dark:text-white sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#14C8A5]/22 to-[#8B5CF6]/22 text-[#14C8A5] ring-1 ring-[#14C8A5]/40">
              <Megaphone className="h-[18px] w-[18px]" strokeWidth={2} />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold leading-snug tracking-tight sm:text-xl">
                {promo.title}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Posted by {promo.author} · {promo.points} pts reward
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="shrink-0 rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-white/[0.07] dark:hover:text-white"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <div className="mt-5 border-t border-slate-100 pt-4 dark:border-white/[0.07]">
          <PromoBody promo={promo} />
        </div>

        <div className="mt-6 flex items-center gap-2.5">
          <a
            href={promo.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onClose}
            className="sd-btn-primary inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold"
          >
            <span>Install the app</span>
            <ExternalLink className="h-4 w-4" strokeWidth={1.9} />
          </a>
          <button
            type="button"
            onClick={onClose}
            className="sd-btn-secondary rounded-lg px-4 py-2.5 text-sm font-medium"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}
