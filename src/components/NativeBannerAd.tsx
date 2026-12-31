import { Lang } from '../types/steamdrop';

export function NativeBannerAd({
  lang,
  onDarkBg = false,
}: {
  lang: Lang;
  onDarkBg?: boolean;
}) {
  const ar = lang === 'ar';

  return (
    <aside
      aria-label={ar ? 'مساحة إعلانية' : 'Sponsored placement'}
      className="relative mx-auto w-full max-w-7xl px-3 pt-4 pb-2 sm:px-6"
    >
      <div
        className={`flex w-full max-w-full flex-col items-center gap-1.5 rounded-2xl border px-3 py-4 sm:px-4 ${
          onDarkBg
            ? 'border-white/10 bg-[#0B1220]/85 backdrop-blur-md'
            : 'border-slate-200/70 bg-white/60 dark:border-white/[0.06] dark:bg-[#0D1422]/70'
        }`}
      >
        <span className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">
          {ar ? 'إعلان' : 'Sponsored'}
        </span>
        <p className="text-[11px] font-medium text-slate-400">
          {ar ? 'المساحات الإعلانية غير متاحة حالياً.' : 'Ad placements are currently unavailable.'}
        </p>
      </div>
    </aside>
  );
}
