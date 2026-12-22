import { useState, useRef, useEffect } from 'react';
import {
  Menu,
  X,
  Crown,
  Sun,
  Moon,
  Plus,
  MessageSquare,
  Bell,
  Home,
  LayoutGrid,
  Trophy,
  Gift,
  ShoppingBag,
  LogOut,
  User,
  Settings,
  ChevronRight,
  ChevronDown,
  Globe,
  Coins,
  KeyRound,
  ShieldCheck,
  Download,
} from 'lucide-react';
import { AppPage, AuthUser, Lang } from '../types/steamdrop';
import { TRANSLATIONS } from '../i18n/translations';
import { ProfileBadgeIcon, UserAvatar, getNameTextClass, getNameTextStyle } from '../lib/nameStyles';
import { isOwnerEmail } from '../lib/firebase';
import { GamingIconBadge, getTileAccent } from './GamingTile';

interface TopBarProps {
  page: AppPage;
  lang: Lang;
  dark: boolean;
  user: AuthUser;
  unreadNotifs: number;
  unreadMsgs: number;
  canInstall?: boolean;
  onInstallApp?: () => void;
  onNavigate: (page: AppPage) => void;
  onToggleLang: () => void;
  onToggleTheme: () => void;
  onLogout: () => void;
}

export function TopBar({
  page,
  lang,
  dark,
  user,
  unreadNotifs,
  unreadMsgs,
  canInstall,
  onInstallApp,
  onNavigate,
  onToggleLang,
  onToggleTheme,
  onLogout,
}: TopBarProps) {
  const t = TRANSLATIONS[lang];
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const xpInLevel = user.xp % 100;
  const shownName = user.displayName || user.username;

  const drawerLinks: { id: AppPage; label: string; icon: React.ReactNode }[] = [
    { id: 'home', label: t.home, icon: <Home className="h-4 w-4" /> },
    { id: 'browse', label: t.browse, icon: <LayoutGrid className="h-4 w-4" /> },
    { id: 'wheel', label: t.luckyWheel, icon: <Coins className="h-4 w-4 text-[#F5B942]" /> },
    { id: 'store', label: t.store, icon: <ShoppingBag className="h-4 w-4" /> },
    { id: 'leaderboard', label: t.leaderboard, icon: <Trophy className="h-4 w-4" /> },
    { id: 'giveaways', label: t.giveaways, icon: <Gift className="h-4 w-4" /> },
    { id: 'premium', label: t.premium, icon: <Crown className="h-4 w-4 text-[#F5B942]" /> },
    ...(isOwnerEmail(user.email)
      ? [
          {
            id: 'admin' as AppPage,
            label: lang === 'ar' ? 'لوحة الأدمن' : 'Admin Panel',
            icon: <ShieldCheck className="h-4 w-4 text-[#F5B942]" />,
          },
          {
            id: 'owner-codes' as AppPage,
            label: lang === 'ar' ? 'صانع الأكواد' : 'Code Generator',
            icon: <KeyRound className="h-4 w-4 text-[#F5B942]" />,
          },
        ]
      : []),
  ];

  const desktopNavLinks: { id: AppPage; label: string; isAdmin?: boolean }[] = [
    { id: 'home', label: t.home },
    { id: 'browse', label: t.browse },
    { id: 'wheel', label: t.luckyWheel },
    { id: 'store', label: t.store },
    { id: 'leaderboard', label: t.leaderboard },
    { id: 'giveaways', label: t.giveaways },
    ...(isOwnerEmail(user.email)
      ? [{ id: 'admin' as AppPage, label: lang === 'ar' ? 'الأدمن' : 'Admin', isAdmin: true }]
      : []),
  ];

  return (
    <>
      <header className="sticky top-0 z-40 w-full max-w-full overflow-x-clip border-b border-slate-200/80 bg-white dark:border-[#1E334D]/85 dark:bg-[#08111E]">
        <div className="mx-auto flex h-12 w-full max-w-7xl items-center justify-between gap-1 px-2 sm:h-14 sm:gap-2 sm:px-5">
          {/* Left: Menu pill button + Desktop SteamDrop crest */}
          <div className="flex min-w-0 shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label={t.menu}
              className="sd-press inline-flex h-8 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-300 bg-slate-100 px-2 text-xs font-bold text-slate-800 hover:border-[#14C8A5]/50 dark:border-[#243B55] dark:bg-[#101D30] dark:text-slate-100 min-[400px]:px-2.5 sm:h-9 sm:gap-2 sm:px-3"
            >
              <Menu className="h-4 w-4 shrink-0" />
              <span className="hidden min-[400px]:inline">{t.menu}</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="hidden shrink-0 items-center gap-2 whitespace-nowrap font-display text-base font-extrabold text-slate-900 dark:text-white sm:flex"
            >
              <img
                src="/logo.png"
                alt="Steam Family"
                className="h-7 w-7 rounded-lg bg-black object-cover ring-1 ring-white/15"
              />
              <span>
                Steam <span className="text-[#14C8A5]">Family</span>
              </span>
            </button>
          </div>

          {/* Center: Single-line Desktop Navigation (visible >= 1024px) */}
          <nav aria-label="Primary Navigation" className="hidden items-center gap-1 lg:flex">
            {desktopNavLinks.map((item) => {
              const active =
                page === item.id || (item.id === 'browse' && page === 'detail');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={`sd-press inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 text-xs font-bold transition-colors xl:px-3 ${
                    item.isAdmin
                      ? active
                        ? 'border border-[#F5B942]/60 bg-[#F5B942]/18 text-[#F5B942] shadow-[0_0_12px_rgba(245,185,66,0.25)]'
                        : 'text-[#F5B942]/90 hover:bg-[#F5B942]/12 hover:text-[#F5B942]'
                      : active
                      ? 'border border-[#14C8A5]/45 bg-[#14C8A5]/15 text-[#0EA587] shadow-[0_0_12px_rgba(20,200,165,0.2)] dark:text-[#14C8A5]'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-[#101D30] dark:hover:text-white'
                  }`}
                >
                  {item.isAdmin && <ShieldCheck className="h-3.5 w-3.5 shrink-0" />}
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Right icon toolbar */}
          <div className="flex shrink-0 items-center gap-0.5 sm:gap-1.5">
            {canInstall && onInstallApp && (
              <button
                type="button"
                onClick={onInstallApp}
                title={lang === 'ar' ? 'تثبيت التطبيق على جهازك' : 'Install App on PC / Phone'}
                className="sd-press hidden h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#14C8A5]/45 bg-[#14C8A5]/12 px-2.5 text-[11px] font-extrabold text-[#14C8A5] hover:bg-[#14C8A5]/22 sm:inline-flex"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden xl:inline">{lang === 'ar' ? 'تثبيت' : 'Install'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onNavigate('premium')}
              title={t.premium}
              className="sd-press hidden h-9 w-9 items-center justify-center rounded-xl text-[#F5B942] hover:bg-[#F5B942]/10 sm:inline-flex"
            >
              <Crown className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              title="Theme"
              className="sd-press inline-flex h-8 w-8 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 sm:h-9 sm:w-9"
            >
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={onToggleLang}
              title="Language EN / AR"
              className="sd-press inline-flex h-8 items-center gap-1 rounded-xl px-1.5 text-[11px] font-bold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 sm:h-9 sm:px-2"
            >
              <Globe className="h-3.5 w-3.5 text-[#14C8A5]" />
              {lang === 'en' ? 'AR' : 'EN'}
            </button>

            <button
              type="button"
              onClick={() => onNavigate('submit')}
              title={t.submitAccount}
              className="sd-press inline-flex h-8 w-8 items-center justify-center rounded-xl text-slate-700 hover:bg-[#14C8A5]/15 hover:text-[#14C8A5] dark:text-slate-200 sm:h-9 sm:w-9"
            >
              <Plus className="h-4 w-4 sm:h-5 sm:w-5" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('messages')}
              title={t.messages}
              className="sd-press relative inline-flex h-8 w-8 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 sm:h-9 sm:w-9"
            >
              <MessageSquare className="h-4 w-4" />
              {unreadMsgs > 0 && (
                <span className="absolute end-1 top-1 h-2 w-2 rounded-full bg-[#14C8A5]" />
              )}
            </button>

            <button
              type="button"
              onClick={() => onNavigate('notifications')}
              title="Notifications"
              className="sd-press relative inline-flex h-8 w-8 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 sm:h-9 sm:w-9"
            >
              <Bell className="h-4 w-4" />
              {unreadNotifs > 0 && (
                <span className="absolute end-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#14C8A5] px-1 text-[9px] font-extrabold text-[#0B1120] sm:end-1 sm:top-1">
                  {unreadNotifs}
                </span>
              )}
            </button>

            {/* Avatar dropdown */}
            <div className="relative shrink-0" ref={dropdownRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                className="sd-press inline-flex shrink-0 items-center gap-1 rounded-full p-0.5 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <span className="relative flex h-7 w-7 items-center justify-center rounded-full border border-[#14C8A5]/50 bg-[#0F1B2D] sm:h-8 sm:w-8">
                  <UserAvatar name={shownName} avatarUrl={user.avatarUrl} sizeClass="h-7 w-7 sm:h-8 sm:w-8 text-xs" />
                  <span className="absolute -bottom-0.5 -end-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#08111E] bg-[#14C8A5]" />
                </span>
                <ChevronDown className="hidden h-3.5 w-3.5 text-slate-400 sm:block" />
              </button>

              {menuOpen && (
                <div className="sd-pop-in absolute end-0 mt-2 w-56 max-w-[calc(100vw-1rem)] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-[#243B55] dark:bg-[#0F1C2E]">
                  <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                    <p className="flex items-center gap-1.5 truncate font-bold text-slate-900 dark:text-white">
                      <span
                        key={user.nameColor}
                        className={`truncate ${getNameTextClass(user.nameColor)}`}
                        style={getNameTextStyle(user.nameColor)}
                      >
                        {shownName}
                      </span>
                      <ProfileBadgeIcon badge={user.badge} className="h-3.5 w-3.5 shrink-0" />
                    </p>
                    <p className="mt-0.5 text-xs font-semibold text-[#14C8A5]">
                      {user.points} pts · Lv {user.level}
                    </p>
                  </div>
                  <div className="p-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate('profile');
                        setMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-start text-sm font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <User className="h-4 w-4 text-slate-400" />
                      {t.viewProfile}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate('edit-profile');
                        setMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-start text-sm font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Settings className="h-4 w-4 text-slate-400" />
                      {t.editProfile}
                    </button>
                  </div>
                  <div className="border-t border-slate-200 p-1.5 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onLogout();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-start text-sm font-semibold text-red-500 hover:bg-red-500/10"
                    >
                      <LogOut className="h-4 w-4" />
                      {t.logout}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Slide-out Menu Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setDrawerOpen(false)} />
          <aside className="sd-drawer-in relative z-10 flex h-full w-80 max-w-[85vw] flex-col border-e border-[#1E334D] bg-[#0B1525] text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <img
                  src="/logo.png"
                  alt="Steam Family"
                  className="h-7 w-7 rounded-lg bg-black object-cover ring-1 ring-white/15"
                />
                <span className="font-display text-lg font-extrabold">
                  Steam <span className="text-[#14C8A5]">Family</span>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Clickable User summary + XP progress bar matching circled screenshot */}
            <button
              type="button"
              onClick={() => {
                onNavigate('profile');
                setDrawerOpen(false);
              }}
              className="w-full border-b border-slate-800 px-5 py-5 text-start transition-colors hover:bg-slate-800/50"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <UserAvatar
                    name={shownName}
                    avatarUrl={user.avatarUrl}
                    sizeClass="h-12 w-12 text-base"
                    className="border border-slate-600"
                  />
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 truncate font-bold text-white">
                      <span
                        key={user.nameColor}
                        className={`truncate ${getNameTextClass(user.nameColor)}`}
                        style={getNameTextStyle(user.nameColor)}
                      >
                        {shownName}
                      </span>
                      <ProfileBadgeIcon badge={user.badge} className="h-3.5 w-3.5 shrink-0" />
                    </p>
                    <p className="text-xs font-semibold text-[#14C8A5]">
                      {user.points} pts · Lv {user.level}
                    </p>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-500 rtl:rotate-180" />
              </div>
              <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-[#14C8A5] transition-all"
                  style={{ width: `${Math.min(100, Math.max(4, xpInLevel))}%` }}
                />
              </div>
              <p className="mt-1.5 text-[11px] text-slate-400">
                {xpInLevel}/100 XP to next level
              </p>
            </button>

            <nav className="flex-1 space-y-1.5 overflow-y-auto px-3 py-4">
              {drawerLinks.map((item) => {
                const active = page === item.id || (item.id === 'browse' && page === 'detail');
                const accent = getTileAccent(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onNavigate(item.id);
                      setDrawerOpen(false);
                    }}
                    style={
                      active
                        ? {
                            background: `linear-gradient(90deg, ${accent.bgStart}cc 0%, ${accent.bgEnd}99 100%)`,
                            borderColor: `${accent.frameOuter}88`,
                            boxShadow: `0 0 14px ${accent.frameOuter}28, inset 0 1px 0 ${accent.flareColor}22`,
                          }
                        : undefined
                    }
                    className={`sd-press group flex w-full items-center gap-3 rounded-xl border px-2.5 py-2 text-start text-sm font-semibold transition-all duration-150 ${
                      active
                        ? 'text-white'
                        : 'border-transparent text-slate-300 hover:border-slate-700/70 hover:bg-slate-800/60 hover:text-white'
                    }`}
                  >
                    <GamingIconBadge page={item.id} active={active} />
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  </button>
                );
              })}

              <div className="my-2.5 border-t border-slate-800/80" />

              {(['submit', 'messages'] as const).map((itemId) => {
                const active = page === itemId;
                const accent = getTileAccent(itemId);
                const label = itemId === 'submit' ? t.submitAccount : t.messages;
                return (
                  <button
                    key={itemId}
                    type="button"
                    onClick={() => {
                      onNavigate(itemId);
                      setDrawerOpen(false);
                    }}
                    style={
                      active
                        ? {
                            background: `linear-gradient(90deg, ${accent.bgStart}cc 0%, ${accent.bgEnd}99 100%)`,
                            borderColor: `${accent.frameOuter}88`,
                            boxShadow: `0 0 14px ${accent.frameOuter}28, inset 0 1px 0 ${accent.flareColor}22`,
                          }
                        : undefined
                    }
                    className={`sd-press group flex w-full items-center gap-3 rounded-xl border px-2.5 py-2 text-start text-sm font-semibold transition-all duration-150 ${
                      active
                        ? 'text-white'
                        : 'border-transparent text-slate-300 hover:border-slate-700/70 hover:bg-slate-800/60 hover:text-white'
                    }`}
                  >
                    <GamingIconBadge page={itemId} active={active} />
                    <span className="min-w-0 flex-1 truncate">{label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="space-y-2 border-t border-slate-800 p-4">
              {canInstall && onInstallApp && (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    onInstallApp();
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#14C8A5]/45 bg-[#14C8A5]/15 px-3 py-2 text-xs font-extrabold text-[#14C8A5] hover:bg-[#14C8A5]/25 sm:hidden"
                >
                  <Download className="h-4 w-4" />
                  {lang === 'ar' ? 'تثبيت التطبيق على الهاتف' : 'Install Mobile App'}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onLogout();
                }}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-red-400 hover:bg-red-500/10"
              >
                <LogOut className="h-4 w-4" />
                {t.logout}
              </button>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
