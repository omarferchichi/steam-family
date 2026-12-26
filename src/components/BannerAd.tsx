import { useEffect, useRef, useState } from 'react';
import { Lang } from '../types/steamdrop';

const AD_WIDTH = 468;
const AD_HEIGHT = 60;

export function BannerAd({ lang }: { lang: Lang }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateScale = () => {
      const available = el.clientWidth;
      if (available > 0) {
        setScale(Math.min(1, available / AD_WIDTH));
      }
    };

    updateScale();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateScale);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', updateScale);
    return () => window.removeEventListener('resize', updateScale);
  }, []);

  const ar = lang === 'ar';
  const scaledHeight = Math.round(AD_HEIGHT * scale);

  return (
    <aside
      aria-label={ar ? 'إعلان' : 'Advertisement'}
      className="relative mx-auto w-full max-w-7xl overflow-hidden px-3 pt-4 sm:px-6"
    >
      <div className="flex w-full max-w-full flex-col items-center gap-1.5 overflow-hidden rounded-2xl border border-slate-200/70 bg-white/60 px-2.5 py-2.5 dark:border-white/[0.06] dark:bg-[#0D1422]/70 sm:px-3">
        <span className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">
          {ar ? 'إعلان' : 'Sponsored'}
        </span>
        <div
          ref={containerRef}
          className="flex w-full max-w-[468px] items-center justify-center overflow-hidden rounded-lg"
          style={{ height: `${scaledHeight}px` }}
        >
          <div
            style={{
              width: `${AD_WIDTH}px`,
              height: `${AD_HEIGHT}px`,
              transform: `scale(${scale})`,
              transformOrigin: 'center center',
              flexShrink: 0,
            }}
          >
            <iframe
              title={ar ? 'إعلان ممول' : 'Sponsored Banner'}
              src="/ad-468x60.html"
              width={AD_WIDTH}
              height={AD_HEIGHT}
              scrolling="no"
              referrerPolicy="no-referrer-when-downgrade"
              className="block border-0"
            />
          </div>
        </div>
      </div>
    </aside>
  );
}
