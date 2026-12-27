import { useEffect, useRef } from 'react';
import { Lang } from '../types/steamdrop';

const NATIVE_AD_KEY = '717492e544ec29683660f70f47647b5c';
const NATIVE_AD_SRC = `https://bicea.org/21/${NATIVE_AD_KEY}`;
const CONTAINER_ID = `container-${NATIVE_AD_KEY}`;

export function NativeBannerAd({
  lang,
  onDarkBg = false,
}: {
  lang: Lang;
  onDarkBg?: boolean;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const ar = lang === 'ar';

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const existingScript = host.querySelector<HTMLScriptElement>(
      `script[data-sd-native-ad="${NATIVE_AD_KEY}"]`
    );
    if (existingScript) return;

    const script = document.createElement('script');
    script.async = true;
    script.setAttribute('fetchpriority', 'high');
    script.setAttribute('data-cfasync', 'false');
    script.referrerPolicy = 'no-referrer-when-downgrade';
    script.dataset.sdNativeAd = NATIVE_AD_KEY;
    script.src = NATIVE_AD_SRC;
    host.insertBefore(script, host.firstChild);

    return () => {
      script.remove();
    };
  }, []);

  return (
    <aside
      aria-label={ar ? 'إعلان' : 'Advertisement'}
      className="relative mx-auto w-full max-w-7xl px-3 pt-4 pb-2 sm:px-6"
    >
      <div
        ref={hostRef}
        className={`flex w-full max-w-full flex-col items-center gap-1.5 rounded-2xl border px-3 py-3 sm:px-4 ${
          onDarkBg
            ? 'border-white/10 bg-[#0B1220]/85 backdrop-blur-md'
            : 'border-slate-200/70 bg-white/60 dark:border-white/[0.06] dark:bg-[#0D1422]/70'
        }`}
      >
        <span className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">
          {ar ? 'إعلان' : 'Sponsored'}
        </span>
        <div
          id={CONTAINER_ID}
          className="block min-h-[50px] w-full max-w-full"
        />
      </div>
    </aside>
  );
}
