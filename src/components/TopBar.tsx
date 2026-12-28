import { useState, useRef, useEffect } from 'react';
import {
  Menu,
  X,
  Crown,
  Sun,
  Moon,
  Plus,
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
  Disc3,
  KeyRound,
  ShieldCheck,
  Download,
  MessageSquare,
  HelpCircle,
  UserPlus,
} from 'lucide-react';
import { AppPage, AuthUser, Lang } from '../types/steamdrop';
import { TRANSLATIONS } from '../i18n/translations';
import { ProfileBadgeIcon, UserAvatar, getNameTextClass, getNameTextStyle } from '../lib/nameStyles';
import { isOwnerEmail } from '../lib/firebase';
import { GamingIconBadge } from './GamingTile';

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
    { id: 'home', label: t.home, icon: <Home className="h-4 w-4" strokeWidth={1.75} /> },
    { id: 'browse', label: t.browse, icon: <LayoutGrid className="h-4 w-4" strokeWidth={1.75} /> },
    { id: 'wheel', label: t.luckyWheel, icon: <Disc3 className="h-4 w-4" strokeWidth={1.75} /> },
    { id: 'store', label: t.store, icon: <ShoppingBag className="h-4 w-4" strokeWidth={1.75} /> },
    { id: 'leaderboard', label: t.leaderboard, icon: <Trophy className="h-4 w-4" strokeWidth={1.75} /> },
    { id: 'giveaways', label: t.giveaways, icon: <Gift className="h-4 w-4" strokeWidth={1.75} /> },
    { id: 'invite', label: lang === 'ar' ? 'ادعُ واكسب 5$' : 'Invite & Earn $5', icon: <UserPlus className="h-4 w-4" strokeWidth={1.75} /> },
    { id: 'premium', label: t.premium, icon: <Crown className="h-4 w-4" strokeWidth={1.75} /> },
    ...(isOwnerEmail(user.email)
      ? [
          {
            id: 'admin' as AppPage,
            label: lang === 'ar' ? 'لوحة الأدمن' : 'Admin Panel',
            icon: <ShieldCheck className="h-4 w-4" strokeWidth={1.75} />,
          },
          {
            id: 'owner-codes' as AppPage,
            label: lang === 'ar' ? 'صانع الأكواد' : 'Code Generator',
            icon: <KeyRound className="h-4 w-4" strokeWidth={1.75} />,
          },
        ]
      : []),
  ];

  const isRtl = lang === 'ar';
  const isAdminUser = isOwnerEmail(user.email);

  const desktopDockItems: Array<{
    id: AppPage;
    label: string;
    icon: typeof Home;
    match: AppPage[];
    isCenter?: boolean;
    isAdmin?: boolean;
  }> = [
    { id: 'home', label: t.home, icon: Home, match: ['home'] },
    { id: 'browse', label: t.browse, icon: LayoutGrid, match: ['browse', 'detail'] },
    { id: 'wheel', label: t.luckyWheel, icon: Disc3, match: ['wheel'] },
    {
      id: 'messages',
      label: isRtl ? 'الشات' : 'Chat',
      icon: MessageSquare,
      match: ['messages'],
      isCenter: true,
    },
    { id: 'store', label: t.store, icon: ShoppingBag, match: ['store'] },
    { id: 'leaderboard', label: t.leaderboard, icon: Trophy, match: ['leaderboard'] },
    { id: 'giveaways', label: t.giveaways, icon: Gift, match: ['giveaways'] },
    ...(isAdminUser
      ? [
          {
            id: 'admin' as AppPage,
            label: isRtl ? 'الأدمن' : 'Admin',
            icon: ShieldCheck,
            match: ['admin' as AppPage, 'owner-codes' as AppPage],
            isAdmin: true,
          },
        ]
      : []),
  ];

  const activeDockIdx = desktopDockItems.findIndex((item) => item.match.includes(page));
  const showFlatDockIndicator = activeDockIdx >= 0 && !desktopDockItems[activeDockIdx].isCenter;
  const dockIndicatorOffset = activeDockIdx * 100 * (isRtl ? -1 : 1);
  const dockColsCount = desktopDockItems.length;

  return (
    <>
      <header className="sticky top-0 z-40 w-full max-w-full overflow-x-clip border-b border-slate-200/90 bg-white/95 backdrop-blur-sm dark:border-[#A78BFA]/[0.14] dark:bg-[#080D16]/90 lg:relative lg:top-auto lg:pointer-events-none lg:overflow-x-visible lg:border-b-0 lg:bg-transparent lg:pt-3 lg:pb-1 lg:backdrop-blur-none lg:dark:bg-transparent">
        <div className="mx-auto flex h-14 w-full max-w-7xl items-center justify-between gap-1.5 px-2 sm:gap-3 sm:px-6 lg:h-auto lg:px-4 xl:px-6">
          {/* Left: Brand Lockup + Mobile Menu trigger */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5 lg:pointer-events-auto lg:transform-gpu lg:rounded-2xl lg:border lg:border-slate-200/85 lg:bg-white/85 lg:px-3 lg:py-2 lg:shadow-[0_10px_30px_-10px_rgba(15,23,42,0.18)] lg:backdrop-blur-sm lg:dark:border-[#A78BFA]/20 lg:dark:bg-[#0B1220]/88 lg:dark:shadow-[0_14px_34px_-12px_rgba(0,0,0,0.65)]">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label={t.menu}
              className="sd-press inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-[#A78BFA]/20 dark:bg-white/[0.05] dark:text-slate-200 dark:hover:border-[#8B5CF6]/50 dark:hover:bg-[#8B5CF6]/15 sm:h-9 sm:w-9 lg:hidden"
            >
              <Menu className="h-[17px] w-[17px] sm:h-[18px] sm:w-[18px]" strokeWidth={2} />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="group flex shrink-0 items-center gap-1.5 whitespace-nowrap font-display text-[14px] font-bold tracking-tight text-slate-900 dark:text-white min-[375px]:text-[15.5px] sm:gap-2 sm:text-[16.5px]"
            >
              <img
                src="/logo.png"
                alt="Steam Family"
                className="h-6 w-6 shrink-0 rounded-lg bg-black object-cover ring-1 ring-[#14C8A5]/45 shadow-[0_0_14px_-4px_rgba(20,200,165,0.6)] transition-transform duration-150 group-hover:scale-110 sm:h-7 sm:w-7"
              />
              <span className="whitespace-nowrap">
                Steam{' '}
                <span className="bg-gradient-to-r from-[#14C8A5] to-[#A78BFA] bg-clip-text text-transparent">
                  Family
                </span>
              </span>
            </button>
          </div>

          {/* Center: Floating Glass Dock with Icon-above-Label, Sliding Glow Box & Center Circular Chat */}
          <nav
            aria-label="Primary Navigation"
            className={`hidden shrink-0 transform-gpu rounded-2xl border border-slate-200/90 bg-white/85 px-1.5 py-1 shadow-[0_14px_38px_-12px_rgba(15,23,42,0.22)] backdrop-blur-sm dark:border-[#A78BFA]/22 dark:bg-[#0B1220]/88 dark:shadow-[0_18px_46px_-12px_rgba(0,0,0,0.75)] lg:pointer-events-auto lg:block ${
              isAdminUser
                ? 'w-[496px] xl:w-[632px]'
                : 'w-[448px] xl:w-[568px]'
            }`}
          >
            <div
              className={`relative grid h-[54px] w-full items-center ${
                isAdminUser ? 'grid-cols-8' : 'grid-cols-7'
              }`}
            >
              {showFlatDockIndicator && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0.5 start-0 will-change-transform transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]"
                  style={{
                    width: `calc(100% / ${dockColsCount})`,
                    transform: `translate3d(${dockIndicatorOffset}%, 0, 0)`,
                  }}
                >
                  <div
                    className={`h-full w-full rounded-xl ring-1 ${
                      desktopDockItems[activeDockIdx]?.isAdmin
                        ? 'bg-gradient-to-b from-[#F5B731]/22 to-amber-500/10 ring-[#F5B731]/45'
                        : 'bg-gradient-to-b from-[#14C8A5]/18 to-[#8B5CF6]/12 ring-[#14C8A5]/35 dark:from-[#14C8A5]/22 dark:to-[#8B5CF6]/16'
                    }`}
                  />
                  <span
                    className={`absolute inset-x-3 top-0 h-[2.5px] rounded-b-full ${
                      desktopDockItems[activeDockIdx]?.isAdmin
                        ? 'bg-[#F5B731] shadow-[0_0_10px_rgba(245,183,49,0.8)]'
                        : 'bg-gradient-to-r from-[#14C8A5] to-[#8B5CF6] shadow-[0_0_10px_rgba(20,200,165,0.7)]'
                    }`}
                  />
                </div>
              )}

              {desktopDockItems.map((item) => {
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
                      className="sd-press relative z-10 flex h-full flex-col items-center justify-center pb-0.5"
                    >
                      <span
                        className={`relative -mt-3 flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-[#14C8A5] via-[#0EA5E9] to-[#8B5CF6] text-white shadow-[0_6px_18px_-3px_rgba(20,200,165,0.68)] ring-2 ring-white transition-transform duration-150 dark:ring-[#0B1220] ${
                          active ? 'scale-110 ring-[#14C8A5]' : 'hover:scale-105'
                        }`}
                      >
                        <Icon className="h-[18px] w-[18px]" strokeWidth={2.25} />
                        {unreadMsgs > 0 && (
                          <span className="absolute -end-1.5 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 font-mono text-[9px] font-extrabold text-white ring-2 ring-white tabular-nums dark:ring-[#0B1220]">
                            {unreadMsgs > 99 ? '99+' : unreadMsgs}
                          </span>
                        )}
                      </span>
                      <span
                        className={`mt-0.5 whitespace-nowrap text-[9.5px] font-extrabold tracking-tight xl:text-[10.5px] ${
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
                    className={`sd-press relative z-10 flex h-full min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-1 transition-colors duration-150 ${
                      item.isAdmin
                        ? active
                          ? 'text-amber-500 dark:text-[#F5B731]'
                          : 'text-amber-600/85 hover:text-amber-500 dark:text-[#F5B731]/85 dark:hover:text-[#F5B731]'
                        : active
                        ? 'text-[#0D9488] dark:text-[#45E6C6]'
                        : 'text-slate-600 hover:text-slate-950 dark:text-slate-300/85 dark:hover:text-white'
                    }`}
                  >
                    <Icon
                      className={`h-[17px] w-[17px] shrink-0 transition-transform duration-150 xl:h-[18px] xl:w-[18px] ${
                        active ? 'scale-110' : ''
                      }`}
                      strokeWidth={active ? 2.25 : 1.85}
                    />
                    <span className="max-w-full truncate whitespace-nowrap text-[9.5px] font-bold tracking-tight xl:text-[10.5px]">
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </nav>

          {/* Right: Streamlined action toolbar */}
          <div className="flex shrink-0 items-center gap-0.5 sm:gap-1.5 lg:pointer-events-auto lg:transform-gpu lg:rounded-2xl lg:border lg:border-slate-200/85 lg:bg-white/85 lg:px-2 lg:py-1.5 lg:shadow-[0_10px_30px_-10px_rgba(15,23,42,0.18)] lg:backdrop-blur-sm lg:dark:border-[#A78BFA]/20 lg:dark:bg-[#0B1220]/88 lg:dark:shadow-[0_14px_34px_-12px_rgba(0,0,0,0.65)]">
            {canInstall && onInstallApp && (
              <button
                type="button"
                onClick={onInstallApp}
                title={lang === 'ar' ? 'تثبيت التطبيق على جهازك' : 'Install App on PC / Phone'}
                className="sd-btn-secondary hidden h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-xs font-semibold sm:inline-flex"
              >
                <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span className="hidden xl:inline">{lang === 'ar' ? 'تثبيت' : 'Install'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onToggleTheme}
              title="Theme"
              className="sd-press hidden h-9 w-9 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-white sm:inline-flex lg:h-8 lg:w-8"
            >
              {dark ? <Sun className="h-[17px] w-[17px]" strokeWidth={1.75} /> : <Moon className="h-[17px] w-[17px]" strokeWidth={1.75} />}
            </button>

            <button
              type="button"
              onClick={onToggleLang}
              title="Language EN / AR"
              className="sd-press inline-flex h-8 items-center gap-1 rounded-lg px-1.5 text-[11px] font-bold text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/[0.06] dark:hover:text-white sm:h-9 sm:px-2 sm:text-xs sm:font-semibold lg:h-8"
            >
              <Globe className="hidden h-3.5 w-3.5 sm:inline-block" strokeWidth={1.75} />
              <span>{lang === 'en' ? 'AR' : 'EN'}</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('notifications')}
              title="Notifications"
              className="sd-press relative inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-white sm:h-9 sm:w-9 lg:h-8 lg:w-8"
            >
              <Bell className="h-[17px] w-[17px]" strokeWidth={1.75} />
              {unreadNotifs > 0 && (
                <span className="absolute end-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#14B8A6] px-1 text-[9px] font-bold text-[#051114] tabular-nums">
                  {unreadNotifs}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => onNavigate('submit')}
              title={t.submitAccount}
              className="sd-btn-primary ms-0.5 hidden h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-xs font-semibold sm:inline-flex"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2.25} />
              <span>{lang === 'ar' ? 'نشر حساب' : 'Submit'}</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('submit')}
              title={t.submitAccount}
              className="sd-press inline-flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-[#16D6B0] to-[#0EA5E9] text-[#041218] shadow-[0_4px_12px_-3px_rgba(20,200,165,0.55)] sm:hidden"
            >
              <Plus className="h-4 w-4" strokeWidth={2.5} />
            </button>

            {/* Avatar -> Opens Profile directly (desktop chevron keeps quick menu) */}
            <div className="relative flex shrink-0 items-center sm:ms-1" ref={dropdownRef}>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onNavigate('profile');
                }}
                aria-label={t.viewProfile}
                title={t.viewProfile}
                className="sd-press inline-flex shrink-0 items-center rounded-full p-0.5 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
              >
                <UserAvatar
                  name={shownName}
                  avatarUrl={user.avatarUrl}
                  avatarFrame={user.plan !== 'free' ? user.avatarFrame : undefined}
                  sizeClass="h-7 w-7 text-xs sm:h-8 sm:w-8"
                  className="ring-1 ring-[#14C8A5]/50"
                />
              </button>
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                aria-label={t.menu}
                className="hidden h-7 w-5 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/[0.06] dark:hover:text-white sm:inline-flex"
              >
                <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>

              {menuOpen && (
                <div className="sd-pop-in absolute end-0 mt-2 w-56 max-w-[calc(100vw-1rem)] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-[#94C5FF]/18 dark:bg-[#0F1927]">
                  <div className="border-b border-slate-100 px-4 py-3 dark:border-white/[0.07]">
                    <p className="flex items-center gap-1.5 truncate font-semibold text-slate-900 dark:text-white">
                      <span
                        key={user.nameColor}
                        className={`truncate ${getNameTextClass(user.nameColor)}`}
                        style={getNameTextStyle(user.nameColor)}
                      >
                        {shownName}
                      </span>
                      <ProfileBadgeIcon badge={user.badge} className="h-3.5 w-3.5 shrink-0" />
                    </p>
                    <p className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                      {user.points.toLocaleString()} pts · Lv {user.level}
                    </p>
                  </div>
                  <div className="p-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate('profile');
                        setMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-start text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/[0.06]"
                    >
                      <User className="h-4 w-4 text-slate-400" strokeWidth={1.75} />
                      {t.viewProfile}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate('edit-profile');
                        setMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-start text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/[0.06]"
                    >
                      <Settings className="h-4 w-4 text-slate-400" strokeWidth={1.75} />
                      {t.editProfile}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate('premium');
                        setMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-start text-sm font-medium text-amber-600 transition-colors hover:bg-amber-500/10 dark:text-[#EAB308]"
                    >
                      <Crown className="h-4 w-4" strokeWidth={1.75} />
                      {t.premium}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        const scrollToFaq = () => {
                          document.getElementById('faq')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        };
                        if (page === 'messages' || page === 'admin' || page === 'owner-codes') {
                          onNavigate('home');
                          window.setTimeout(scrollToFaq, 160);
                        } else {
                          scrollToFaq();
                        }
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-start text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/[0.06]"
                    >
                      <HelpCircle className="h-4 w-4 text-[#14C8A5]" strokeWidth={1.75} />
                      {lang === 'ar' ? 'الأسئلة الشائعة' : 'FAQ'}
                    </button>
                  </div>
                  <div className="border-t border-slate-100 p-1.5 dark:border-white/[0.07]">
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onLogout();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-start text-sm font-medium text-red-500 transition-colors hover:bg-red-500/10"
                    >
                      <LogOut className="h-4 w-4" strokeWidth={1.75} />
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
          <div
            className="sd-backdrop-in fixed inset-0 bg-black/65 backdrop-blur-[3px]"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="sd-drawer-in relative z-10 flex h-full w-76 max-w-[85vw] flex-col border-e border-slate-200 bg-white text-slate-900 shadow-2xl dark:border-[#A78BFA]/20 dark:bg-gradient-to-b dark:from-[#101828] dark:to-[#080D16] dark:text-slate-100">
            <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4 dark:border-[#A78BFA]/15">
              <div className="flex items-center gap-2.5">
                <img
                  src="/logo.png"
                  alt="Steam Family"
                  className="h-6 w-6 rounded-md bg-black object-cover ring-1 ring-[#14C8A5]/45"
                />
                <span className="font-display text-base font-bold tracking-tight">
                  Steam{' '}
                  <span className="bg-gradient-to-r from-[#14C8A5] to-[#A78BFA] bg-clip-text text-transparent">
                    Family
                  </span>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                onNavigate('profile');
                setDrawerOpen(false);
              }}
              className="w-full border-b border-slate-200 px-4 py-4 text-start transition-colors hover:bg-slate-50 dark:border-white/[0.08] dark:hover:bg-white/[0.03]"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <UserAvatar
                    name={shownName}
                    avatarUrl={user.avatarUrl}
                    avatarFrame={user.plan !== 'free' ? user.avatarFrame : undefined}
                    sizeClass="h-10 w-10 text-sm"
                    className="ring-1 ring-black/10 dark:ring-white/15"
                  />
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 truncate font-semibold">
                      <span
                        key={user.nameColor}
                        className={`truncate ${getNameTextClass(user.nameColor)}`}
                        style={getNameTextStyle(user.nameColor)}
                      >
                        {shownName}
                      </span>
                      <ProfileBadgeIcon badge={user.badge} className="h-3.5 w-3.5 shrink-0" />
                    </p>
                    <p className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                      {user.points.toLocaleString()} pts · Lv {user.level}
                    </p>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 rtl:rotate-180" strokeWidth={1.75} />
              </div>
              <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/[0.08]">
                <div
                  className="sd-xp-bar h-full rounded-full transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.max(6, xpInLevel))}%` }}
                />
              </div>
              <p className="mt-1.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                {xpInLevel}/100 XP
              </p>
            </button>

            <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-3">
              {drawerLinks.map((item) => {
                const active = page === item.id || (item.id === 'browse' && page === 'detail');
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onNavigate(item.id);
                      setDrawerOpen(false);
                    }}
                    className={`sd-press group flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-start text-sm font-medium transition-colors ${
                      active
                        ? 'bg-[#14B8A6]/12 text-slate-950 dark:text-white'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-white/[0.05] dark:hover:text-white'
                    }`}
                  >
                    <GamingIconBadge page={item.id} active={active} />
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  </button>
                );
              })}

              <div className="my-2 border-t border-slate-200 dark:border-white/[0.07]" />

              {(['submit', 'messages'] as const).map((itemId) => {
                const active = page === itemId;
                const label = itemId === 'submit' ? t.submitAccount : t.messages;
                return (
                  <button
                    key={itemId}
                    type="button"
                    onClick={() => {
                      onNavigate(itemId);
                      setDrawerOpen(false);
                    }}
                    className={`sd-press group flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-start text-sm font-medium transition-colors ${
                      active
                        ? 'bg-[#14B8A6]/12 text-slate-950 dark:text-white'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-white/[0.05] dark:hover:text-white'
                    }`}
                  >
                    <GamingIconBadge page={itemId} active={active} />
                    <span className="min-w-0 flex-1 truncate">{label}</span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  const scrollToFaq = () => {
                    document.getElementById('faq')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  };
                  if (page === 'messages' || page === 'admin' || page === 'owner-codes') {
                    onNavigate('home');
                    window.setTimeout(scrollToFaq, 160);
                  } else {
                    scrollToFaq();
                  }
                }}
                className="sd-press group flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-start text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-white/[0.05] dark:hover:text-white"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#14C8A5]/15 text-[#0D9488] ring-1 ring-[#14C8A5]/40 dark:text-[#45E6C6]">
                  <HelpCircle className="h-4 w-4" strokeWidth={2} />
                </span>
                <span className="min-w-0 flex-1 truncate">
                  {lang === 'ar' ? 'الأسئلة الشائعة' : 'FAQ'}
                </span>
              </button>
            </nav>

            <div className="space-y-2 border-t border-slate-200 p-3 dark:border-white/[0.08]">
              {/* Mobile quick controls for Theme & Language */}
              <div className="grid grid-cols-2 gap-2 sm:hidden">
                <button
                  type="button"
                  onClick={onToggleTheme}
                  className="sd-btn-secondary flex h-9 items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold"
                >
                  {dark ? <Sun className="h-3.5 w-3.5 text-amber-400" /> : <Moon className="h-3.5 w-3.5 text-violet-500" />}
                  <span>{dark ? (lang === 'ar' ? 'فاتح' : 'Light') : lang === 'ar' ? 'داكن' : 'Dark'}</span>
                </button>
                <button
                  type="button"
                  onClick={onToggleLang}
                  className="sd-btn-secondary flex h-9 items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold"
                >
                  <Globe className="h-3.5 w-3.5 text-[#14C8A5]" />
                  <span>{lang === 'en' ? 'العربية' : 'English'}</span>
                </button>
              </div>
              {canInstall && onInstallApp && (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    onInstallApp();
                  }}
                  className="sd-btn-secondary flex w-full items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold sm:hidden"
                >
                  <Download className="h-4 w-4" strokeWidth={1.75} />
                  {lang === 'ar' ? 'تثبيت التطبيق على الهاتف' : 'Install Mobile App'}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onLogout();
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-red-500 transition-colors hover:bg-red-500/10"
              >
                <LogOut className="h-4 w-4" strokeWidth={1.75} />
                {t.logout}
              </button>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
