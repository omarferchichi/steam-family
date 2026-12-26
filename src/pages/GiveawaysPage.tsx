import { useEffect, useState } from 'react';
import { ArrowRight, Clock, ExternalLink, Gift, Sparkles, Trophy, Users, Zap } from 'lucide-react';
import { AppPage, GiveawayItem, Lang } from '../types/steamdrop';
import { apiRequest } from '../lib/api';
import { loadGiveawaysFromFirestore } from '../lib/firebase';
import { ScrollReveal, StoreCardSkeleton } from '../components/MotionPrimitives';

export function GiveawaysPage({
  lang = 'en',
  onNavigate,
}: {
  lang?: Lang;
  onNavigate?: (page: AppPage) => void;
}) {
  const ar = lang === 'ar';
  const [items, setItems] = useState<GiveawayItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest<{ giveaways: GiveawayItem[] }>('/api/giveaways').catch(() => ({ giveaways: [] as GiveawayItem[] })),
      loadGiveawaysFromFirestore().catch(() => []),
    ])
      .then(([srv, cloud]) => {
        if (!active) return;
        const map = new Map<string, GiveawayItem>();
        for (const g of srv.giveaways || []) {
          map.set(g.id, g);
        }
        for (const cg of cloud) {
          const prev = map.get(cg.id);
          map.set(cg.id, {
            id: cg.id,
            title: cg.title,
            description: cg.description || prev?.description || '',
            prize: cg.prize,
            status: cg.status === 'ended' ? 'ended' : 'active',
            entriesCount: prev?.entriesCount ?? 0,
            maxEntries: Number(cg.maxEntries) || prev?.maxEntries || 500,
            enteredByMe: prev?.enteredByMe ?? false,
            endsAt: cg.endsAt || prev?.endsAt || '',
            taskLabel: cg.taskLabel || prev?.taskLabel || '',
            taskUrl: cg.taskUrl || prev?.taskUrl || 'https://t.me/omarr_rr1',
            requiresCode: prev?.requiresCode ?? false,
            winner: cg.winner ?? prev?.winner ?? null,
            imageUrl: cg.imageUrl || prev?.imageUrl || '',
          });
        }
        setItems(Array.from(map.values()));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleEnter = async (id: string) => {
    setNotice(null);
    try {
      const res = await apiRequest<{ ok: boolean; entriesCount: number }>(`/api/giveaways/${id}/enter`, {
        method: 'POST',
      });
      setItems((prev) =>
        prev.map((g) => (g.id === id ? { ...g, enteredByMe: true, entriesCount: res.entriesCount } : g))
      );
      setNotice(
        ar
          ? 'تم تسجيل دخولك في السحب بنجاح! بالتوفيق.'
          : 'You are entered in the giveaway! Good luck.'
      );
    } catch (err) {
      setNotice(err instanceof Error ? err.message : ar ? 'تعذر المشاركة حالياً.' : 'Unable to enter.');
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 overflow-x-clip px-3 pb-6 pt-4 sm:px-6 sm:pt-6">
      <div className="sd-fade-up flex items-center gap-3">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#8B5CF6]/24 to-[#14C8A5]/18 text-[#A78BFA] ring-1 ring-[#A78BFA]/35">
          <Gift className="h-6 w-6" />
        </span>
        <div>
          <h1 className="font-display text-2xl font-extrabold text-slate-900 dark:text-white">
            {ar ? 'السحوبات والجوائز' : 'Giveaways'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {ar ? 'أكمل المهمة وشارك للفوز بجوائز مميزة.' : 'Complete tasks to enter and win prizes.'}
          </p>
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-[#14C8A5]/40 bg-[#14C8A5]/10 px-4 py-2.5 text-xs font-bold text-[#0D9488] dark:text-[#45E6C6]">
          {notice}
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[1, 2].map((n) => (
            <StoreCardSkeleton key={n} />
          ))}
        </div>
      ) : items.length === 0 ? (
        <ScrollReveal>
          <div className="sd-surface rounded-2xl px-6 py-10 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#8B5CF6]/20 to-[#14C8A5]/18 text-[#A78BFA] ring-1 ring-[#A78BFA]/35">
              <Gift className="h-7 w-7" strokeWidth={1.9} />
            </div>
            <h2 className="mt-4 font-display text-lg font-extrabold text-slate-900 dark:text-white">
              {ar ? 'لا توجد سحوبات نشطة الآن' : 'No Active Giveaways Right Now'}
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
              {ar
                ? 'تابعنا باستمرار للحصول على جوائز قريبة، أو اجمع النقاط من عجلة الحظ حالياً.'
                : 'Check back soon for new giveaways, or earn points on the Lucky Wheel right now.'}
            </p>
            {onNavigate && (
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onNavigate('wheel')}
                  className="sd-btn-primary sd-sheen inline-flex h-10 items-center gap-2 rounded-xl px-5 text-sm font-extrabold"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>{ar ? 'افتح عجلة الحظ' : 'Open Lucky Wheel'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('browse')}
                  className="sd-btn-secondary inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-sm font-bold"
                >
                  <span>{ar ? 'تصفح الحسابات' : 'Explore Accounts'}</span>
                  <ArrowRight className="h-4 w-4 rtl:rotate-180" />
                </button>
              </div>
            )}
          </div>
        </ScrollReveal>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {items.map((g, idx) => (
            <div
              key={g.id}
              style={{ animationDelay: `${idx * 50}ms` }}
              className="sd-fade-up sd-card-lift sd-surface relative overflow-hidden rounded-2xl p-4 sm:p-5"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#8B5CF6] via-[#14C8A5] to-transparent"
              />

              <div className="relative z-10 space-y-4">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-display text-lg font-extrabold text-slate-900 dark:text-white sm:text-xl">
                      {g.title}
                    </h2>
                    <span
                      className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        g.status === 'active'
                          ? 'bg-[#14C8A5]/18 text-[#0D9488] ring-1 ring-[#14C8A5]/45 dark:text-[#45E6C6]'
                          : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {g.status === 'active' ? (ar ? 'نشط' : 'Active') : ar ? 'منتهي' : 'Ended'}
                    </span>
                  </div>
                  {g.description && (
                    <p className="mt-2 text-sm text-slate-600 dark:text-slate-300/85">
                      {g.description}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-slate-200 bg-slate-50 p-2.5 text-center dark:border-white/[0.08] dark:bg-[#0B1220] sm:gap-2 sm:p-3">
                  <div className="min-w-0 px-0.5">
                    <Gift className="mx-auto mb-1 h-4 w-4 text-[#14C8A5]" />
                    <p className="text-[10px] font-bold uppercase text-slate-400">
                      {ar ? 'الجائزة' : 'PRIZE'}
                    </p>
                    <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                      {g.prize}
                    </p>
                  </div>
                  <div className="min-w-0 border-x border-slate-200 px-0.5 dark:border-white/[0.08]">
                    <Users className="mx-auto mb-1 h-4 w-4 text-[#A78BFA]" />
                    <p className="text-[10px] font-bold uppercase text-slate-400">
                      {ar ? 'المشاركون' : 'ENTRIES'}
                    </p>
                    <p className="truncate font-mono text-xs font-bold text-slate-900 tabular-nums dark:text-white">
                      {g.entriesCount}/{g.maxEntries}
                    </p>
                  </div>
                  <div className="min-w-0 px-0.5">
                    <Clock className="mx-auto mb-1 h-4 w-4 text-[#F5B731]" />
                    <p className="text-[10px] font-bold uppercase text-slate-400">
                      {ar ? 'ينتهي' : 'ENDS'}
                    </p>
                    <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                      {g.endsAt}
                    </p>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-white/[0.08] dark:bg-[#0B1220]">
                  <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <Zap className="h-3.5 w-3.5 text-[#14C8A5]" />
                    {ar ? 'مهمة المشاركة' : 'TASK TO ENTER'}
                  </p>
                  <p className="mt-1.5 text-sm font-semibold text-slate-800 dark:text-slate-100">
                    {g.taskLabel}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    <a
                      href={g.taskUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-bold text-[#0D9488] hover:underline dark:text-[#45E6C6]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      {ar ? 'الذهاب للمهمة' : 'Go to task'}
                    </a>
                    {g.status === 'active' && (
                      <button
                        type="button"
                        disabled={g.enteredByMe}
                        onClick={() => handleEnter(g.id)}
                        className="sd-btn-primary sd-press ms-auto rounded-xl px-4 py-1.5 text-xs font-extrabold disabled:opacity-50"
                      >
                        {g.enteredByMe
                          ? ar
                            ? 'تمت المشاركة'
                            : 'Entered'
                          : ar
                          ? 'شارك الآن'
                          : 'Enter Giveaway'}
                      </button>
                    )}
                  </div>
                  {g.requiresCode && (
                    <p className="mt-2 text-[11px] italic text-slate-400">
                      {ar ? 'يتطلب كوداً سرياً للمشاركة.' : 'A secret code is required to enter.'}
                    </p>
                  )}
                </div>

                {g.winner && (
                  <div className="flex items-center gap-3 rounded-2xl border border-[#F5B731]/40 bg-[#F5B731]/14 p-3.5">
                    <Trophy className="h-5 w-5 text-[#F5B731]" />
                    <div>
                      <p className="text-sm font-extrabold text-amber-600 dark:text-[#FFD166]">
                        {ar ? `الفائز: ${g.winner}` : `Winner: ${g.winner}`}
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-amber-200/75">
                        {ar ? 'مبروك!' : 'Congratulations!'}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
