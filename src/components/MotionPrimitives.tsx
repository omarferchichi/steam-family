import { useEffect, useRef, useState, type ReactNode } from 'react';

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Smoothly animates numeric values (points, XP, stats) when they mount or change.
 * Immediately snaps when prefers-reduced-motion is enabled.
 */
export function AnimatedNumber({
  value,
  duration = 650,
  className = '',
}: {
  value: number;
  duration?: number;
  className?: string;
}) {
  const safeTarget = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
  const [display, setDisplay] = useState<number>(() =>
    prefersReducedMotion() ? safeTarget : 0
  );
  const currentRef = useRef<number>(prefersReducedMotion() ? safeTarget : 0);

  useEffect(() => {
    if (prefersReducedMotion()) {
      currentRef.current = safeTarget;
      setDisplay(safeTarget);
      return;
    }

    const from = currentRef.current;
    const diff = safeTarget - from;
    if (diff === 0) return;

    let rafId = 0;
    const startTime = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      // easeOutExpo
      const eased = progress === 1 ? 1 : 1 - Math.pow(2, -10 * progress);
      const next = Math.round(from + diff * eased);
      currentRef.current = next;
      setDisplay(next);
      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [safeTarget, duration]);

  return <span className={`tabular-nums ${className}`}>{display.toLocaleString()}</span>;
}

/**
 * Progressive scroll-reveal wrapper using IntersectionObserver.
 * Respects prefers-reduced-motion and renders immediately if observer is unavailable.
 */
export function ScrollReveal({
  children,
  delayMs = 0,
  className = '',
}: {
  children: ReactNode;
  delayMs?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return prefersReducedMotion() || typeof IntersectionObserver === 'undefined';
  });

  useEffect(() => {
    if (visible) return;
    const el = ref.current;
    if (!el) return;

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true);
            io.disconnect();
            break;
          }
        }
      },
      { threshold: 0.08, rootMargin: '0px 0px -24px 0px' }
    );

    io.observe(el);
    return () => io.disconnect();
  }, [visible]);

  return (
    <div
      ref={ref}
      style={{ transitionDelay: visible ? `${delayMs}ms` : '0ms' }}
      className={`sd-reveal ${visible ? 'sd-reveal-in' : ''} ${className}`}
    >
      {children}
    </div>
  );
}

/**
 * Realistic typographic DropCard loading skeleton.
 */
export function DropCardSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="flex h-full flex-col gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 dark:border-white/[0.08] dark:bg-[#0F1624] sm:p-5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="sd-shimmer h-8 w-8 rounded-xl" />
          <div className="sd-shimmer h-5 w-16 rounded-full" />
        </div>
        <div className="sd-shimmer h-4 w-12 rounded-md" />
      </div>
      <div className="space-y-2 pt-1">
        <div className="sd-shimmer h-5 w-4/5 rounded-md" />
        <div className="sd-shimmer h-3.5 w-full rounded-md" />
      </div>
      <div className="sd-shimmer h-3.5 w-2/3 rounded-md" />
      <div className="mt-auto flex items-center justify-between border-t border-slate-100 pt-3 dark:border-white/[0.06]">
        <div className="flex items-center gap-2">
          <div className="sd-shimmer h-6 w-6 rounded-full" />
          <div className="sd-shimmer h-3.5 w-20 rounded-md" />
        </div>
        <div className="sd-shimmer h-4 w-16 rounded-md" />
      </div>
    </div>
  );
}

/**
 * Realistic Store product card loading skeleton.
 */
export function StoreCardSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-4 dark:border-white/[0.08] dark:bg-[#0F1624]"
    >
      <div className="sd-shimmer h-28 w-full rounded-xl" />
      <div className="mt-4 space-y-2">
        <div className="sd-shimmer h-5 w-3/4 rounded-md" />
        <div className="sd-shimmer h-4 w-1/3 rounded-md" />
        <div className="sd-shimmer h-3.5 w-1/2 rounded-md" />
      </div>
      <div className="sd-shimmer mt-5 h-10 w-full rounded-xl" />
    </div>
  );
}
