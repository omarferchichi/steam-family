import { useEffect, useRef, useState } from 'react';
import { Lang } from '../types/steamdrop';

const AD_WIDTH = 468;
const AD_HEIGHT = 60;

export function BannerAd({ lang }: { lang: Lang }) {
  const ar = lang === 'ar';
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateScale = () => {
      const width = el.clientWidth;
      if (width > 0 && width < AD_WIDTH) {
        setScale(width / AD_WIDTH);
      } else {
        setScale(1);
      }
    };

    updateScale();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateScale);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const scaledHeight = Math.max(1, Math.round(AD_HEIGHT * scale));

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
          className="relative flex w-full max-w-[468px] items-center justify-center overflow-hidden"
          style={{ height: `${scaledHeight}px` }}
        >
          <iframe
            src="/ad-468x60.html"
            title={ar ? 'مساحة إعلانية' : 'Sponsored banner'}
            width={AD_WIDTH}
            height={AD_HEIGHT}
            scrolling="no"
            sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
            className="block shrink-0 border-0 bg-transparent"
            style={{
              width: `${AD_WIDTH}px`,
              height: `${AD_HEIGHT}px`,
              transform: scale < 1 ? `scale(${scale})` : undefined,
              transformOrigin: 'center center',
            }}
          />
        </div>
      </div>
    </aside>
  );
}

export const BANNER_AD_SIZE = { width: AD_WIDTH, height: AD_HEIGHT };
