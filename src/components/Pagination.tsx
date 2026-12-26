import { useState, type FormEvent } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Lang } from '../types/steamdrop';

interface PaginationProps {
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  lang?: Lang;
}

type PageToken = number | 'ellipsis-left' | 'ellipsis-right';

function buildPageTokens(current: number, total: number): PageToken[] {
  if (total <= 6) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }

  const pages = new Set<number>([1, total]);
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);

  if (current <= 2) {
    pages.add(2);
    pages.add(3);
  } else if (current >= total - 1) {
    pages.add(total - 2);
    pages.add(total - 1);
  } else {
    for (let p = start; p <= end; p += 1) pages.add(p);
  }

  const sorted = Array.from(pages).sort((a, b) => a - b);
  const tokens: PageToken[] = [];

  for (let i = 0; i < sorted.length; i += 1) {
    const val = sorted[i];
    if (i > 0) {
      const prev = sorted[i - 1];
      if (val - prev === 2) {
        tokens.push(prev + 1);
      } else if (val - prev > 2) {
        tokens.push(i === 1 ? 'ellipsis-left' : 'ellipsis-right');
      }
    }
    tokens.push(val);
  }

  return tokens;
}

export function Pagination({
  currentPage,
  totalPages,
  onPageChange,
  lang = 'en',
}: PaginationProps) {
  const [jumpInput, setJumpInput] = useState('');
  const safeTotal = Math.max(1, totalPages);
  const safeCurrent = Math.min(Math.max(1, currentPage), safeTotal);
  const tokens = buildPageTokens(safeCurrent, safeTotal);

  const goTo = (page: number) => {
    const target = Math.min(Math.max(1, page), safeTotal);
    if (target !== safeCurrent) {
      onPageChange(target);
    }
  };

  const handleJump = (e: FormEvent) => {
    e.preventDefault();
    const parsed = Number(jumpInput.trim());
    if (!Number.isFinite(parsed) || parsed < 1) return;
    goTo(Math.floor(parsed));
    setJumpInput('');
  };

  const boxBase =
    'sd-press inline-flex h-9 min-w-[36px] items-center justify-center rounded-xl border px-2.5 text-sm font-semibold transition-all select-none';
  const boxInactive =
    'border-slate-200 bg-white text-slate-700 hover:border-[#8B5CF6]/50 hover:bg-slate-50 hover:text-slate-950 dark:border-[#A78BFA]/18 dark:bg-[#0F1624] dark:text-slate-200 dark:hover:border-[#8B5CF6]/55 dark:hover:text-white';
  const boxActive =
    'border-transparent bg-gradient-to-r from-[#14C8A5] to-[#0DB8D3] text-[#051318] font-extrabold shadow-[0_6px_18px_-6px_rgba(20,200,165,0.65)]';

  return (
    <nav
      aria-label={lang === 'ar' ? 'ترقيم الصفحات' : 'Pagination'}
      dir="ltr"
      className="flex flex-wrap items-center justify-center gap-1.5 pt-2"
    >
      <button
        type="button"
        onClick={() => goTo(safeCurrent - 1)}
        disabled={safeCurrent <= 1}
        aria-label={lang === 'ar' ? 'الصفحة السابقة' : 'Previous page'}
        className={`${boxBase} ${boxInactive} disabled:cursor-not-allowed disabled:opacity-45`}
      >
        <ChevronLeft className="h-4 w-4" />
      </button>

      {tokens.map((token) =>
        typeof token === 'number' ? (
          <button
            key={token}
            type="button"
            onClick={() => goTo(token)}
            aria-current={token === safeCurrent ? 'page' : undefined}
            className={`${boxBase} tabular-nums ${
              token === safeCurrent ? boxActive : boxInactive
            }`}
          >
            {token}
          </button>
        ) : (
          <span
            key={token}
            aria-hidden="true"
            className="select-none px-1.5 text-sm font-bold tracking-widest text-slate-400 dark:text-slate-300"
          >
            ...
          </span>
        )
      )}

      <button
        type="button"
        onClick={() => goTo(safeCurrent + 1)}
        disabled={safeCurrent >= safeTotal}
        aria-label={lang === 'ar' ? 'الصفحة التالية' : 'Next page'}
        className={`${boxBase} ${boxInactive} disabled:cursor-not-allowed disabled:opacity-45`}
      >
        <ChevronRight className="h-4 w-4" />
      </button>

      <form onSubmit={handleJump} className="flex items-center gap-1.5">
        <input
          type="text"
          inputMode="numeric"
          value={jumpInput}
          onChange={(e) => setJumpInput(e.target.value.replace(/\D/g, '').slice(0, 5))}
          placeholder={lang === 'ar' ? 'صفحة' : 'Page'}
          aria-label={lang === 'ar' ? 'رقم الصفحة' : 'Page number'}
          className="h-9 w-[66px] rounded-[10px] border border-slate-300 bg-white px-2 text-center text-sm font-medium text-slate-800 placeholder:text-slate-400 focus:border-[#14C8A5] focus:outline-none dark:border-slate-600/80 dark:bg-[#0B121D] dark:text-slate-100 dark:placeholder:text-slate-400"
        />
        <button
          type="submit"
          className={`${boxBase} ${boxInactive} px-3`}
        >
          {lang === 'ar' ? 'انتقال' : 'Go'}
        </button>
      </form>
    </nav>
  );
}
