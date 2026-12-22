import { useEffect, useState } from 'react';
import { Lang } from '../types/steamdrop';
import { ADSTERRA_CONFIG } from '../lib/adsConfig';

export function NativeBannerAd({ lang }: { lang: Lang }) {
  const [height, setHeight] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as { type?: unknown; height?: unknown } | null;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'sd-native-ad-error') {
        setFailed(true);
        return;
      }
      if (data.type === 'sd-native-ad-height' && typeof data.height === 'number' && Number.isFinite(data.height)) {
        setHeight(Math.max(0, Math.min(480, Math.ceil(data.height))));
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  if (!ADSTERRA_CONFIG.enableNativeBanner || failed) return null;

  const ar = lang === 'ar';

  return (
    <aside
      aria-label={ar ? 'إعلان مدمج' : 'Sponsored Content'}
      className={`mx-auto w-full max-w-4xl px-3 sm:px-6 lg:max-w-6xl xl:max-w-7xl ${
        height > 0 ? 'pt-4' : 'h-0 overflow-hidden pt-0'
      }`}
    >
      <iframe
        title={ar ? 'محتوى دعائي' : 'Native Advertisement'}
        src={ADSTERRA_CONFIG.nativeBannerPath}
        scrolling="no"
        referrerPolicy="no-referrer-when-downgrade"
        onError={() => setFailed(true)}
        className="block w-full border-0 transition-[height] duration-200"
        style={{ height: `${height}px` }}
      />
    </aside>
  );
}
