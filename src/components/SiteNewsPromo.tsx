import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, ExternalLink, Megaphone, Pin, X } from 'lucide-react';

export const OKX_PROMO_URL = 'https://money.okx.com/join/C4IPS24F';
export const OKX_PROMO_CODE = 'C4IPS24F';
export const OKX_PROMO_TELEGRAM_URL = 'https://t.me/omarr_rr1';
export const OKX_PROMO_TELEGRAM_TEXT = 't.me/omarr_rr1';
export const OKX_PROMO_STORAGE_KEY = 'sd_promo_okx_c4ips24f_v1';

function PromoBody({ compact = false }: { compact?: boolean }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(OKX_PROMO_CODE);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <div
      dir="ltr"
      className={`text-left text-slate-200/95 ${
        compact ? 'space-y-1 text-xs leading-relaxed sm:text-[13px]' : 'space-y-1.5 text-[13px] leading-relaxed sm:text-sm'
      }`}
    >
      <p className="font-bold text-white">Follow the steps and earn 500 steam points.</p>
      <p>
        1- <span className="font-bold text-white">install this app</span>{' '}
        <a
          href={OKX_PROMO_URL}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="break-all font-medium text-[#5EEAD4] underline decoration-[#5EEAD4]/50 underline-offset-2 hover:text-[#99F6E4]"
        >
          {OKX_PROMO_URL}
        </a>
      </p>
      <p>2- create account and put this code in referral</p>
      <p className="flex flex-wrap items-center gap-1.5">
        <span className="font-bold text-white">Code:</span>
        <span className="inline-flex items-center gap-1.5 rounded-md border border-[#14C8A5]/40 bg-[#0B1526]/80 px-2 py-0.5 font-mono text-xs font-extrabold tracking-wide text-[#5EEAD4]">
          {OKX_PROMO_CODE}
          <button
            type="button"
            onClick={handleCopy}
            title="Copy code"
            aria-label="Copy referral code"
            className="text-slate-300 transition hover:text-white"
          >
            {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
          </button>
        </span>
      </p>
      <p>3- complete registration and proceed to make free card.</p>
      <p className="pt-1 font-bold text-white">Important:</p>
      <ul className="space-y-0.5 pl-1 text-slate-300">
        <li>- Make sure to take screen shot when you used the code</li>
        <li>- if you used the app already don&apos;t bother urself.</li>
        <li>
          - copy the email you used and the screen shot and send to{' '}
          <a
            href={OKX_PROMO_TELEGRAM_URL}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="font-semibold text-[#5EEAD4] underline decoration-[#5EEAD4]/50 underline-offset-2 hover:text-[#99F6E4]"
          >
            {OKX_PROMO_TELEGRAM_TEXT}
          </a>
          .
        </li>
      </ul>
    </div>
  );
}

interface SiteNewsCardProps {
  onOpenModal: () => void;
}

export function SiteNewsCard({ onOpenModal }: SiteNewsCardProps) {
  return (
    <section className="sd-fade-up space-y-2.5" style={{ animationDelay: '210ms' }}>
      <div className="flex items-center gap-2">
        <span className="h-5 w-1 rounded-full bg-[#14C8A5]" />
        <Megaphone className="h-5 w-5 text-[#14C8A5]" />
        <h2 className="font-display text-lg font-extrabold text-slate-900 dark:text-white sm:text-xl">
          Site News
        </h2>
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
        className="cursor-pointer rounded-2xl border border-slate-300/80 bg-[#152236] p-4 shadow-lg transition hover:border-[#14C8A5]/50 dark:border-slate-700/80 dark:bg-[#152236]/95 sm:p-5"
      >
        <div className="mb-2.5 flex flex-wrap items-center gap-2">
          <Pin className="h-4 w-4 shrink-0 rotate-45 text-[#14C8A5]" />
          <h3 className="font-display text-base font-extrabold text-white sm:text-lg">
            Earn Steamfamily.store Points
          </h3>
          <span className="text-xs font-medium text-slate-400">by Omar</span>
        </div>

        <PromoBody compact />
      </div>
    </section>
  );
}

interface SiteNewsModalProps {
  open: boolean;
  onClose: () => void;
}

export function SiteNewsModal({ open, onClose }: SiteNewsModalProps) {
  if (!open) return null;

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Earn Steamfamily.store Points"
      className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/70 p-3 backdrop-blur-sm sm:p-4"
      onClick={onClose}
    >
      <div
        dir="ltr"
        onClick={(e) => e.stopPropagation()}
        className="sd-pop-in relative my-auto w-full max-w-lg max-h-[calc(100dvh-1.5rem)] overflow-y-auto rounded-[20px] border border-slate-500/40 bg-gradient-to-b from-[#243752] to-[#1A2A40] p-5 text-white shadow-[0_24px_70px_rgba(0,0,0,0.65)] sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <Megaphone className="h-5 w-5 shrink-0 text-[#2DD4BF]" />
            <h2 className="font-display text-lg font-extrabold leading-snug text-white sm:text-xl">
              Earn Steamfamily.store Points
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="shrink-0 rounded-lg p-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 pl-1 sm:pl-7">
          <PromoBody />
        </div>

        <div className="mt-5">
          <a
            href={OKX_PROMO_URL}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onClose}
            className="sd-press inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#5EEAD4] to-[#2DD4BF] px-5 py-3 text-sm font-extrabold text-[#071521] shadow-[0_4px_20px_rgba(45,212,191,0.35)] transition hover:brightness-105"
          >
            <span>Install the app</span>
            <ExternalLink className="h-4 w-4" />
          </a>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}
