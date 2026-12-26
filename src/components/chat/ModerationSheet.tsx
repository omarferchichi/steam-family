import { Ban, Check, Flag, Link2, Shield, Timer, Trash2, VolumeX, X } from 'lucide-react';
import type {
  ChatModerationConfig,
  ChatReport,
  ChatSanction,
  Lang,
} from '../../types/steamdrop';

interface ModerationSheetProps {
  lang: Lang;
  config: ChatModerationConfig;
  sanctions: ChatSanction[];
  reports: ChatReport[];
  onClose: () => void;
  onUpdateConfig: (slowModeSeconds: number, blockSuspiciousLinks: boolean) => void;
  onLiftSanction: (uid: string) => void;
  onResolveReport: (reportId: string) => void;
  onDeleteReport: (reportId: string) => void;
}

const SLOW_OPTIONS = [0, 5, 10, 30, 60];

export function ModerationSheet({
  lang,
  config,
  sanctions,
  reports,
  onClose,
  onUpdateConfig,
  onLiftSanction,
  onResolveReport,
  onDeleteReport,
}: ModerationSheetProps) {
  const ar = lang === 'ar';
  const openReports = reports.filter((r) => !r.resolved);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <div className="fixed inset-0 bg-black/65 backdrop-blur-sm" onClick={onClose} />
      <div className="sd-pop-in relative z-10 flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-[#0F1726] sm:rounded-3xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-white/[0.08]">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-500/15 text-rose-400">
              <Shield className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                {ar ? 'إدارة الدردشة' : 'Chat Moderation'}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {ar ? 'الوضع البطيء، الفلتر، العقوبات، والبلاغات' : 'Slow mode, link filter, sanctions & reports'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {/* Slow Mode */}
          <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-white/[0.07] dark:bg-white/[0.03]">
            <div className="flex items-center gap-2 text-xs font-extrabold text-slate-900 dark:text-white">
              <Timer className="h-4 w-4 text-[#14C8A5]" />
              {ar ? 'الوضع البطيء (Slow Mode)' : 'Slow Mode'}
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {SLOW_OPTIONS.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => onUpdateConfig(sec, config.blockSuspiciousLinks)}
                  className={`rounded-xl py-1.5 text-xs font-bold transition-colors ${
                    config.slowModeSeconds === sec
                      ? 'bg-[#14C8A5] text-[#051318]'
                      : 'bg-slate-200/80 text-slate-700 hover:bg-slate-300 dark:bg-white/[0.06] dark:text-slate-300 dark:hover:bg-white/10'
                  }`}
                >
                  {sec === 0 ? (ar ? 'إيقاف' : 'Off') : `${sec}s`}
                </button>
              ))}
            </div>
          </div>

          {/* Suspicious Links Filter */}
          <button
            type="button"
            onClick={() => onUpdateConfig(config.slowModeSeconds, !config.blockSuspiciousLinks)}
            className="flex w-full items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3 text-start dark:border-white/[0.07] dark:bg-white/[0.03]"
          >
            <div className="flex items-center gap-2.5">
              <Link2 className="h-4 w-4 text-[#8B5CF6]" />
              <div>
                <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                  {ar ? 'فلتر الروابط المشبوهة' : 'Suspicious Link Filter'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {ar ? 'حظر الروابط المختصرة والتصيد تلقائياً' : 'Block shorteners & phishing links'}
                </p>
              </div>
            </div>
            <span
              className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                config.blockSuspiciousLinks ? 'bg-[#14C8A5]' : 'bg-slate-400/40'
              }`}
            >
              <span
                className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                  config.blockSuspiciousLinks ? 'translate-x-5 rtl:-translate-x-5' : 'translate-x-0.5 rtl:-translate-x-0.5'
                }`}
              />
            </span>
          </button>

          {/* Active Sanctions */}
          <div className="space-y-2">
            <h4 className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900 dark:text-white">
              <VolumeX className="h-4 w-4 text-amber-400" />
              {ar ? `الأعضاء المكتومون/المحظورون (${sanctions.length})` : `Muted / Banned (${sanctions.length})`}
            </h4>
            {sanctions.length === 0 ? (
              <p className="rounded-xl bg-slate-100 px-3 py-2.5 text-xs text-slate-500 dark:bg-white/[0.03] dark:text-slate-400">
                {ar ? 'لا توجد عقوبات نشطة حالياً.' : 'No active sanctions.'}
              </p>
            ) : (
              <div className="space-y-1.5">
                {sanctions.map((s) => (
                  <div
                    key={s.uid}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-white/[0.07] dark:bg-white/[0.03]"
                  >
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 truncate text-xs font-bold text-slate-900 dark:text-white">
                        {s.type === 'ban' ? (
                          <Ban className="h-3.5 w-3.5 text-rose-400" />
                        ) : (
                          <VolumeX className="h-3.5 w-3.5 text-amber-400" />
                        )}
                        {s.username || s.uid.slice(0, 8)}
                      </p>
                      {s.reason && (
                        <p className="truncate text-[10px] text-slate-500 dark:text-slate-400">{s.reason}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onLiftSanction(s.uid)}
                      className="shrink-0 rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-500 hover:bg-emerald-500/25"
                    >
                      {ar ? 'رفع' : 'Lift'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Reports Queue */}
          <div className="space-y-2">
            <h4 className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900 dark:text-white">
              <Flag className="h-4 w-4 text-rose-400" />
              {ar ? `بلاغات الرسائل (${openReports.length})` : `Message Reports (${openReports.length})`}
            </h4>
            {reports.length === 0 ? (
              <p className="rounded-xl bg-slate-100 px-3 py-2.5 text-xs text-slate-500 dark:bg-white/[0.03] dark:text-slate-400">
                {ar ? 'لا توجد بلاغات.' : 'No reports.'}
              </p>
            ) : (
              <div className="space-y-2">
                {reports.map((r) => (
                  <div
                    key={r.id}
                    className={`rounded-xl border p-2.5 text-xs ${
                      r.resolved
                        ? 'border-slate-200/60 bg-slate-50/50 opacity-60 dark:border-white/[0.05] dark:bg-white/[0.02]'
                        : 'border-rose-500/25 bg-rose-500/10'
                    }`}
                  >
                    <p className="font-bold text-slate-900 dark:text-white">{r.reason}</p>
                    {r.textSnippet && (
                      <p className="mt-1 line-clamp-2 rounded bg-black/10 px-2 py-1 text-[11px] text-slate-600 dark:text-slate-300">
                        {r.textSnippet}
                      </p>
                    )}
                    <div className="mt-2 flex items-center justify-end gap-1.5">
                      {!r.resolved && (
                        <button
                          type="button"
                          onClick={() => onResolveReport(r.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 px-2 py-1 text-[10px] font-bold text-emerald-500"
                        >
                          <Check className="h-3 w-3" />
                          {ar ? 'تمت المراجعة' : 'Resolve'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteReport(r.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 px-2 py-1 text-[10px] font-bold text-rose-400"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
