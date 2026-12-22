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
      className="relative mx-auto w-full max-w-7xl px-3 pt-2.5 sm:px-6 sm:pt-3"
    >
      <div className="flex flex-col items-center gap-1">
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
