import { Lang } from '../types/steamdrop';

const AD_WIDTH = 468;
const AD_HEIGHT = 60;

export function BannerAd({ lang }: { lang: Lang }) {
  const ar = lang === 'ar';

  return (
    <aside
      aria-label={ar ? 'مساحة إعلانية' : 'Sponsored placement'}
      className="relative mx-auto w-full max-w-7xl overflow-hidden px-3 pt-4 sm:px-6"
    >
      <div className="flex w-full max-w-full flex-col items-center gap-1.5 overflow-hidden rounded-2xl border border-slate-200/70 bg-white/60 px-2.5 py-2.5 dark:border-white/[0.06] dark:bg-[#0D1422]/70 sm:px-3">
        <span className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">
          {ar ? 'إعلان' : 'Sponsored'}
        </span>
        <div
          className="flex w-full max-w-[468px] items-center justify-center rounded-lg"
          style={{ height: `${AD_HEIGHT}px` }}
        >
          <span className="text-[11px] font-medium text-slate-400">
            {ar ? 'المساحات الإعلانية غير متاحة حالياً.' : 'Ad placements are currently unavailable.'}
          </span>
        </div>
      </div>
    </aside>
  );
}

export const BANNER_AD_SIZE = { width: AD_WIDTH, height: AD_HEIGHT };
