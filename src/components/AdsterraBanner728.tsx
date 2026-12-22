import { useEffect, useRef, useState } from 'react';
import { Lang } from '../types/steamdrop';
import { ADSTERRA_CONFIG } from '../lib/adsConfig';

const AD_WIDTH = 728;
const AD_HEIGHT = 90;

export function AdsterraBanner728({ lang }: { lang: Lang }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [failed, setFailed] = useState(false);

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

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.data && event.data.type === 'sd-ad-728-error') {
        setFailed(true);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  if (!ADSTERRA_CONFIG.enableBanner728 || failed) return null;

  const ar = lang === 'ar';
  const scaledHeight = Math.max(1, Math.round(AD_HEIGHT * scale));

  return (
    <aside
      aria-label={ar ? 'إعلان' : 'Advertisement'}
      className="relative mx-auto w-full max-w-7xl px-3 pt-4 sm:px-6"
    >
      <div className="flex flex-col items-center">
        <div
          ref={containerRef}
          className="flex w-full max-w-[728px] items-center justify-center overflow-hidden rounded-lg"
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
              title={ar ? 'إعلان بنر 728x90' : 'Sponsored Banner 728x90'}
              src={ADSTERRA_CONFIG.banner728Path}
              width={AD_WIDTH}
              height={AD_HEIGHT}
              scrolling="no"
              referrerPolicy="no-referrer-when-downgrade"
              onError={() => setFailed(true)}
              className="block border-0"
            />
          </div>
        </div>
      </div>
    </aside>
  );
}
