import { Home, LayoutGrid, MessageSquare, ShoppingBag, Trophy } from 'lucide-react';
import { AppPage, Lang } from '../types/steamdrop';
import { TRANSLATIONS } from '../i18n/translations';

interface BottomNavProps {
  page: AppPage;
  lang: Lang;
  unreadMsgs?: number;
  onNavigate: (page: AppPage) => void;
}

export function BottomNav({ page, lang, unreadMsgs = 0, onNavigate }: BottomNavProps) {
  const t = TRANSLATIONS[lang];
  const isRtl = lang === 'ar';

  const items: Array<{
    id: AppPage;
    label: string;
    icon: typeof Home;
    match: AppPage[];
    isCenter?: boolean;
  }> = [
    { id: 'home', label: t.home, icon: Home, match: ['home'] },
    { id: 'browse', label: t.browse, icon: LayoutGrid, match: ['browse', 'detail'] },
    {
      id: 'messages',
      label: isRtl ? 'الشات' : 'Chat',
      icon: MessageSquare,
      match: ['messages'],
      isCenter: true,
    },
    { id: 'store', label: t.store, icon: ShoppingBag, match: ['store'] },
    { id: 'leaderboard', label: t.leaderboard, icon: Trophy, match: ['leaderboard'] },
  ];

  const activeIdx = items.findIndex((item) => item.match.includes(page));
  const showFlatIndicator = activeIdx >= 0 && !items[activeIdx].isCenter;
  const indicatorOffset = activeIdx * 100 * (isRtl ? -1 : 1);

  return (
    <nav
      aria-label="Bottom Navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/90 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl dark:border-[#A78BFA]/[0.15] dark:bg-[#080D16]/94 lg:bottom-3 lg:mx-auto lg:w-[460px] lg:rounded-2xl lg:border lg:border-slate-200/90 lg:pb-0 lg:shadow-[0_14px_40px_-12px_rgba(15,23,42,0.28)] lg:dark:border-[#A78BFA]/25 lg:dark:bg-[#0B1220]/95 lg:dark:shadow-[0_18px_48px_-12px_rgba(0,0,0,0.75)]"
    >
      <div className="relative mx-auto grid h-16 w-full max-w-lg grid-cols-5 items-center px-1">
        {/* Smoothly sliding active indicator for standard tabs */}
        {showFlatIndicator && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-1.5 start-1 w-[calc((100%-0.5rem)/5)] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
            style={{ transform: `translateX(${indicatorOffset}%)` }}
          >
            <div className="h-full w-full rounded-xl bg-gradient-to-b from-[#14C8A5]/15 to-[#8B5CF6]/10 ring-1 ring-[#14C8A5]/30 dark:from-[#14C8A5]/18 dark:to-[#8B5CF6]/14" />
            <span className="absolute inset-x-3 top-0 h-[2.5px] rounded-b-full bg-gradient-to-r from-[#14C8A5] to-[#8B5CF6]" />
          </div>
        )}

        {items.map((item) => {
          const Icon = item.icon;
          const active = item.match.includes(page);

          if (item.isCenter) {
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                aria-current={active ? 'page' : undefined}
                aria-label={item.label}
                className="sd-press relative z-10 flex flex-col items-center justify-center pb-0.5"
              >
                <span
                  className={`relative -mt-3.5 flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-[#14C8A5] via-[#0EA5E9] to-[#8B5CF6] text-white shadow-[0_6px_18px_-4px_rgba(20,200,165,0.65)] ring-2 ring-white transition-transform duration-200 dark:ring-[#080D16] ${
                    active ? 'scale-110 ring-[#14C8A5]' : 'hover:scale-105'
                  }`}
                >
                  <Icon className="h-[19px] w-[19px]" strokeWidth={2.25} />
                  {unreadMsgs > 0 && (
                    <span className="absolute -end-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 font-mono text-[9px] font-extrabold text-white ring-2 ring-white tabular-nums dark:ring-[#080D16]">
                      {unreadMsgs > 99 ? '99+' : unreadMsgs}
                    </span>
                  )}
                </span>
                <span
                  className={`mt-0.5 whitespace-nowrap text-[9.5px] font-extrabold tracking-tight min-[390px]:text-[10px] ${
                    active
                      ? 'text-[#0D9488] dark:text-[#45E6C6]'
                      : 'text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {item.label}
                </span>
              </button>
            );
          }

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`sd-press relative z-10 flex min-h-[48px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 transition-colors ${
                active
                  ? 'text-[#0D9488] dark:text-[#45E6C6]'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              <Icon
                className={`h-[19px] w-[19px] shrink-0 transition-transform duration-200 ${active ? 'scale-110' : ''}`}
                strokeWidth={active ? 2.25 : 1.85}
              />
              <span className="whitespace-nowrap text-[9px] font-bold tracking-[-0.03em] min-[390px]:text-[10px] min-[390px]:tracking-tight">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
