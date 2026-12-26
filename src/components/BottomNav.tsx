import { Home, LayoutGrid, ShoppingBag, Trophy, User } from 'lucide-react';
import { AppPage, Lang } from '../types/steamdrop';
import { TRANSLATIONS } from '../i18n/translations';

interface BottomNavProps {
  page: AppPage;
  lang: Lang;
  onNavigate: (page: AppPage) => void;
}

export function BottomNav({ page, lang, onNavigate }: BottomNavProps) {
  const t = TRANSLATIONS[lang];
  const isRtl = lang === 'ar';

  const items: Array<{ id: AppPage; label: string; icon: typeof Home; match: AppPage[] }> = [
    { id: 'home', label: t.home, icon: Home, match: ['home'] },
    { id: 'browse', label: t.browse, icon: LayoutGrid, match: ['browse', 'detail'] },
    { id: 'store', label: t.store, icon: ShoppingBag, match: ['store'] },
    { id: 'leaderboard', label: t.leaderboard, icon: Trophy, match: ['leaderboard'] },
    { id: 'profile', label: isRtl ? 'ملفي' : 'Profile', icon: User, match: ['profile', 'edit-profile'] },
  ];

  const activeIdx = items.findIndex((item) => item.match.includes(page));
  const showIndicator = activeIdx >= 0;
  const indicatorOffset = activeIdx * 100 * (isRtl ? -1 : 1);

  return (
    <nav
      aria-label="Bottom Navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/90 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl dark:border-[#A78BFA]/[0.15] dark:bg-[#080D16]/94 lg:hidden"
    >
      <div className="relative mx-auto grid h-15 w-full max-w-lg grid-cols-5 items-center px-1">
        {/* Smoothly sliding active indicator */}
        {showIndicator && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-1 start-1 w-[calc((100%-0.5rem)/5)] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
            style={{ transform: `translateX(${indicatorOffset}%)` }}
          >
            <div className="h-full w-full rounded-xl bg-gradient-to-b from-[#14C8A5]/15 to-[#8B5CF6]/10 ring-1 ring-[#14C8A5]/30 dark:from-[#14C8A5]/18 dark:to-[#8B5CF6]/14" />
            <span className="absolute inset-x-4 top-0 h-[2.5px] rounded-b-full bg-gradient-to-r from-[#14C8A5] to-[#8B5CF6]" />
          </div>
        )}

        {items.map((item) => {
          const Icon = item.icon;
          const active = item.match.includes(page);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`sd-press relative z-10 flex min-h-[46px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 transition-colors ${
                active
                  ? 'text-[#0D9488] dark:text-[#45E6C6]'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              <Icon
                className={`h-[19px] w-[19px] transition-transform duration-200 ${active ? 'scale-110' : ''}`}
                strokeWidth={active ? 2.25 : 1.85}
              />
              <span className="max-w-full truncate text-[10px] font-bold">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
