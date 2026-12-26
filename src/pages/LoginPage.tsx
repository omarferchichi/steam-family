import { useState } from 'react';
import {
  Globe,
  Sun,
  Moon,
  ShieldCheck,
  Send,
  Loader2,
  LogOut,
  Monitor,
  Smartphone,
  Disc3,
  ShoppingBag,
  Gift,
  Users,
} from 'lucide-react';
import {
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import { AuthUser, Lang } from '../types/steamdrop';
import { apiRequest, setAuthToken, TELEGRAM_URL, TELEGRAM_HANDLE } from '../lib/api';
import {
  auth,
  ensureGoogleUserRecords,
  ensureUserDocsExistInFirestore,
  loadFirestoreUserProfile,
  loadPublicProfileById,
  mapFirebaseAuthError,
  recordReferralInFirestore,
  runAuthWithRecovery,
  syncUserStatsToFirestore,
} from '../lib/firebase';
import { BannerAd } from '../components/BannerAd';

interface LoginPageProps {
  lang: Lang;
  dark: boolean;
  notice?: string | null;
  pendingVerifyUser?: FirebaseUser | null;
  totalMembers?: number;
  onToggleLang: () => void;
  onToggleTheme: () => void;
  onAuthenticated: (user: AuthUser) => void;
  onEmailVerified?: (fbUser: FirebaseUser) => Promise<void>;
}

export function LoginPage({
  lang,
  dark,
  notice,
  pendingVerifyUser,
  totalMembers = 0,
  onToggleLang,
  onToggleTheme,
  onAuthenticated,
}: LoginPageProps) {
  const ar = lang === 'ar';
  const initialRefCode = (() => {
    try {
      return (window.localStorage.getItem('sd_ref_code') || '').trim();
    } catch {
      return '';
    }
  })();

  const [referralCode, setReferralCode] = useState(initialRefCode);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const syncWithBackend = async (fbUser: FirebaseUser, preferredUsername?: string) => {
    const idToken = await fbUser.getIdToken(true);
    let [fsProfile, pubProfile] = await Promise.all([
      loadFirestoreUserProfile(fbUser.uid).catch(() => null),
      loadPublicProfileById(fbUser.uid).catch(() => null),
    ]);
    if (!fsProfile) {
      await ensureUserDocsExistInFirestore(fbUser, preferredUsername).catch(() => {});
      [fsProfile, pubProfile] = await Promise.all([
        loadFirestoreUserProfile(fbUser.uid).catch(() => null),
        loadPublicProfileById(fbUser.uid).catch(() => null),
      ]);
    }
    const codeToSend = referralCode.trim();
    const synced = await apiRequest<{
      user: AuthUser;
      token?: string;
      referralReward?: {
        inviterUid: string;
        inviterName: string;
        referralCode: string;
        ptsEarned: number;
        xpEarned: number;
      };
    }>('/api/auth/firebase-sync', {
      method: 'POST',
      headers: { Authorization: `Bearer ${idToken}` },
      body: JSON.stringify({
        idToken,
        username: fsProfile?.username || pubProfile?.username || preferredUsername || '',
        displayName: fsProfile?.displayName || pubProfile?.displayName || fbUser.displayName || '',
        avatarUrl: fsProfile?.avatarUrl || pubProfile?.avatarUrl || fbUser.photoURL || '',
        bio: fsProfile?.bio || pubProfile?.bio || '',
        nameColor: fsProfile?.nameColor || pubProfile?.nameColor || '',
        badge: fsProfile?.badge || pubProfile?.badge || '',
        ...(codeToSend ? { referralCode: codeToSend } : {}),
      }),
    });
    if (synced.referralReward) {
      try {
        window.localStorage.removeItem('sd_ref_code');
      } catch {
        // ignore storage errors
      }
      await recordReferralInFirestore({
        inviterUid: synced.referralReward.inviterUid,
        inviteeUid: synced.user.id,
        referralCode: synced.referralReward.referralCode,
        inviteeName: synced.user.displayName || synced.user.username,
      }).catch(() => {});
      await syncUserStatsToFirestore(synced.user.id, {
        xp: synced.user.xp,
        level: synced.user.level,
        points: synced.user.points,
      }).catch(() => {});
    }
    const useServerReferral = Boolean(synced.referralReward);
    const cloudAuth = useServerReferral ? null : fsProfile || pubProfile;
    const rawLevel = cloudAuth
      ? Math.max(1, Number(cloudAuth.level) || 1)
      : Math.max(1, synced.user.level || 1);
    const rawXp = cloudAuth
      ? Math.max(1, Number(cloudAuth.xp) || 1)
      : Math.max(1, synced.user.xp || 1);
    const finalXp = Math.max(rawXp, rawLevel > 1 ? (rawLevel - 1) * 100 : 1);
    const finalLevel = Math.max(rawLevel, Math.floor(finalXp / 100) + 1);
    const finalPoints = useServerReferral
      ? Math.max(0, synced.user.points || 0)
      : fsProfile && typeof fsProfile.points === 'number'
      ? Math.max(0, Math.floor(fsProfile.points))
      : pubProfile && typeof pubProfile.points === 'number'
      ? Math.max(0, Math.floor(pubProfile.points))
      : Math.max(0, synced.user.points || 0);
    const finalPlan: 'free' | 'premium' | 'pro' =
      fsProfile?.plan === 'pro' || fsProfile?.plan === 'premium' || fsProfile?.plan === 'free'
        ? fsProfile.plan
        : pubProfile?.plan === 'pro' || pubProfile?.plan === 'premium' || pubProfile?.plan === 'free'
        ? pubProfile.plan
        : synced.user.plan;

    const mergedUser: AuthUser = {
      ...synced.user,
      xp: finalXp,
      level: finalLevel,
      points: finalPoints,
      plan: finalPlan,
      planUntil:
        fsProfile && fsProfile.planUntil !== undefined
          ? fsProfile.planUntil
          : synced.user.planUntil || null,
      displayName: fsProfile?.displayName || pubProfile?.displayName || synced.user.displayName || '',
      avatarUrl: fsProfile?.avatarUrl || pubProfile?.avatarUrl || synced.user.avatarUrl || '',
      bio: fsProfile?.bio || pubProfile?.bio || synced.user.bio || '',
      nameColor: fsProfile?.nameColor || pubProfile?.nameColor || synced.user.nameColor,
      badge: fsProfile?.badge ?? pubProfile?.badge ?? synced.user.badge ?? '',
    };

    if (synced.token) setAuthToken(synced.token);
    onAuthenticated(mergedUser);
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setGoogleLoading(true);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const cred = await runAuthWithRecovery(() => signInWithPopup(auth, provider));
      await ensureGoogleUserRecords(cred.user).catch(() => {});
      await syncWithBackend(cred.user);
    } catch (err) {
      setError(mapFirebaseAuthError(err, lang));
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleSwitchAccount = async () => {
    setError(null);
    await signOut(auth).catch(() => {});
    setAuthToken(null);
  };

  return (
    <div className="relative flex min-h-dvh w-full max-w-full flex-col items-center justify-center overflow-x-clip bg-[#060C16] px-3 py-5 text-slate-900 dark:text-slate-100 sm:px-4 sm:py-10">
      {/* Steam games collage background */}
      <img
        src="/login-bg.jpg"
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 85% 65% at 50% 45%, rgba(7, 14, 25, 0.58) 0%, rgba(5, 10, 18, 0.84) 100%)',
        }}
      />

      {/* Top corner toggles */}
      <div className="relative z-10 mb-4 flex w-full max-w-md items-center justify-end gap-2 lg:fixed lg:end-4 lg:top-4 lg:mb-0 lg:w-auto">
        <button
          type="button"
          onClick={onToggleLang}
          className="sd-press inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold dark:border-slate-700 dark:bg-[#1E293B]"
        >
          <Globe className="h-3.5 w-3.5 text-[#14C8A5]" />
          {lang === 'en' ? 'العربية' : 'EN'}
        </button>
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label="Toggle theme"
          className="sd-press inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-[#1E293B]"
        >
          {dark ? <Sun className="h-4 w-4 text-amber-300" /> : <Moon className="h-4 w-4" />}
        </button>
      </div>

      <div className="relative z-10 w-full max-w-md space-y-5 sm:space-y-6 lg:grid lg:max-w-5xl lg:grid-cols-12 lg:items-center lg:gap-12 lg:space-y-0">
        {/* Desktop Showcase Panel */}
        <section className="hidden lg:col-span-7 lg:block lg:space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#14C8A5]/45 bg-[#070E19]/75 px-3.5 py-1.5 text-xs font-bold text-[#7CEAD4]">
            <Monitor className="h-3.5 w-3.5 text-[#14C8A5]" />
            <span>{ar ? 'متاح على الكمبيوتر والهاتف' : 'Built for PC & Mobile'}</span>
            {totalMembers > 0 && (
              <>
                <span className="text-[#14C8A5]/50">·</span>
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Users className="h-3.5 w-3.5 text-[#14C8A5]" />
                  {totalMembers.toLocaleString()} {ar ? 'عضو' : 'members'}
                </span>
              </>
            )}
          </div>

          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <img
                src="/logo.png"
                alt="Steam Family"
                className="h-12 w-12 rounded-2xl bg-black object-cover ring-1 ring-white/20 shadow-[0_0_20px_rgba(255,255,255,0.12)]"
              />
              <h1 className="font-display text-4xl font-extrabold tracking-tight text-white [text-shadow:0_2px_10px_rgba(0,0,0,0.65)]">
                Steam <span className="text-[#14C8A5]">Family</span>
              </h1>
            </div>
            <h2 className="text-balance font-display text-2xl font-bold leading-snug text-white [text-shadow:0_2px_8px_rgba(0,0,0,0.6)]">
              {ar
                ? 'منصة الحسابات الموثّقة والمكافآت اليومية على الكمبيوتر والهاتف'
                : 'Verified Steam Accounts, Lucky Wheel & Digital Store — Ready on PC'}
            </h2>
            <p className="max-w-xl text-sm leading-relaxed text-slate-200 [text-shadow:0_1px_4px_rgba(0,0,0,0.65)]">
              {ar
                ? 'تصفّح حسابات ستيم موثوقة، اجمع النقاط عبر عجلة الحظ والمهام، شارك في السحوبات واستبدل مكافآتك من أي متصفح كمبيوتر أو هاتف بحساب سحابي دائم.'
                : 'Browse verified Steam game accounts, spin the daily Lucky Wheel, join community giveaways, and redeem store rewards seamlessly across Windows, macOS, Linux, and mobile.'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="sd-glass rounded-2xl border border-slate-200 bg-white p-4 dark:border-[#243B55]">
              <ShieldCheck className="h-5 w-5 text-[#14C8A5]" />
              <p className="mt-2 font-display text-sm font-extrabold">
                {ar ? 'حسابات ستيم موثقة' : 'Steam-Verified Drops'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {ar ? 'بحث سريع عن الألعاب والحسابات المجانية وبالنقاط.' : 'Instant desktop search across free, points & VIP drops.'}
              </p>
            </div>
            <div className="sd-glass rounded-2xl border border-slate-200 bg-white p-4 dark:border-[#243B55]">
              <Disc3 className="h-5 w-5 text-[#F5B942]" />
              <p className="mt-2 font-display text-sm font-extrabold">
                {ar ? 'عجلة الحظ اليومية' : 'Daily Lucky Wheel'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {ar ? 'اربح نقاطاً ومكافآت يومية بسهولة من متصفحك.' : 'Win 1–4 points per spin and level up your profile.'}
              </p>
            </div>
            <div className="sd-glass rounded-2xl border border-slate-200 bg-white p-4 dark:border-[#243B55]">
              <ShoppingBag className="h-5 w-5 text-sky-400" />
              <p className="mt-2 font-display text-sm font-extrabold">
                {ar ? 'المتجر والرتب' : 'Digital Store & Ranks'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {ar ? 'استبدل نقاطك ببطاقات ومزايا حصرية وتنافس في الترتيب.' : 'Redeem points for products, badges & leaderboard rank.'}
              </p>
            </div>
            <div className="sd-glass rounded-2xl border border-slate-200 bg-white p-4 dark:border-[#243B55]">
              <Gift className="h-5 w-5 text-emerald-400" />
              <p className="mt-2 font-display text-sm font-extrabold">
                {ar ? 'تزامن كامل PC و هاتف' : 'PC & Mobile Sync'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {ar ? 'حساب سحابي واحد يحفظ نقاطك على جميع أجهزتك.' : 'Cloud profile preserves your points & unlocks everywhere.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-slate-200 [text-shadow:0_1px_4px_rgba(0,0,0,0.6)]">
            <span className="inline-flex items-center gap-1.5">
              <Monitor className="h-3.5 w-3.5 text-[#14C8A5]" /> Windows / macOS / Linux
            </span>
            <span>·</span>
            <span className="inline-flex items-center gap-1.5">
              <Smartphone className="h-3.5 w-3.5 text-[#14C8A5]" /> Android / iOS
            </span>
          </div>
        </section>

        <div className="space-y-6 lg:col-span-5">
          {/* Mobile Brand Header */}
          <div className="text-center lg:hidden">
            <img
              src="/logo.png"
              alt="Steam Family"
              className="mx-auto mb-3 h-14 w-14 rounded-2xl bg-black object-cover ring-1 ring-white/25"
            />
            <p className="font-display text-3xl font-extrabold tracking-tight text-white [text-shadow:0_2px_10px_rgba(0,0,0,0.65)]">
              Steam <span className="text-[#14C8A5]">Family</span>
            </p>
            <p className="mt-1 text-sm text-slate-200 [text-shadow:0_1px_4px_rgba(0,0,0,0.65)]">
              {ar
                ? 'سجّل الدخول بحساب Google بسرعة وأمان'
                : 'Sign in quickly and securely with Google'}
            </p>
          </div>

          {/* Google-only Sign-In Card */}
          <div className="sd-fade-up sd-glass-teal space-y-5 rounded-[24px] border border-slate-200 bg-white p-6 shadow-xl dark:border-[#14C8A5]/30 sm:p-7">
            <div className="space-y-2 text-center">
              <img
                src="/logo.png"
                alt="Steam Family"
                className="mx-auto hidden h-12 w-12 rounded-2xl bg-black object-cover ring-1 ring-white/15 lg:block"
              />
              <h2 className="font-display text-xl font-extrabold text-slate-900 dark:text-white">
                {ar ? 'تسجيل الدخول إلى Steam Family' : 'Sign in to Steam Family'}
              </h2>
              <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400 sm:text-sm">
                {ar
                  ? 'الدخول والإنشاء الآن يتم بضغطة واحدة عبر Google بدون الحاجة لأي كود أو رابط تفعيل.'
                  : 'Instant sign-in and account creation with Google — no verification codes or emails needed.'}
              </p>
            </div>

            {notice && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs font-medium text-amber-700 dark:text-amber-300">
                {notice}
              </div>
            )}

            {referralCode.trim().length >= 3 && (
              <div className="flex items-center gap-2 rounded-xl border border-[#F5B942]/45 bg-[#F5B942]/12 px-3.5 py-2.5 text-xs font-bold text-[#F5B942]">
                <Gift className="h-4 w-4 shrink-0" />
                <span>
                  {ar
                    ? 'دعاك صديق! سجّل عبر Google لتحصل على +10 نقاط و +15 XP مجاناً'
                    : 'Invited by a friend! Sign in with Google to earn +10 pts & +15 XP'}
                </span>
              </div>
            )}

            {/* Optional Referral Code */}
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                {ar ? 'كود الإحالة (اختياري — +10 نقاط)' : 'Referral Code (optional — +10 pts)'}
              </span>
              <div className="flex items-center gap-2.5 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 focus-within:border-[#F5B942] dark:border-slate-700 dark:bg-[#0F172A]">
                <Gift className="h-4 w-4 shrink-0 text-[#F5B942]" />
                <input
                  value={referralCode}
                  onChange={(e) => {
                    const val = e.target.value.toUpperCase().slice(0, 32);
                    setReferralCode(val);
                    try {
                      if (val.trim()) window.localStorage.setItem('sd_ref_code', val.trim());
                      else window.localStorage.removeItem('sd_ref_code');
                    } catch {
                      // ignore storage errors
                    }
                  }}
                  placeholder={ar ? 'مثال: SD1A2B3C4D' : 'e.g. SD1A2B3C4D'}
                  className="w-full bg-transparent font-mono text-sm uppercase outline-none"
                />
              </div>
            </label>

            {error && (
              <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs font-medium text-red-500 dark:text-red-300">
                {error}
              </div>
            )}

            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={googleLoading}
              className="sd-press sd-sheen inline-flex w-full items-center justify-center gap-3 rounded-xl bg-white py-3.5 text-sm font-extrabold text-slate-900 shadow-[0_8px_24px_rgba(20,200,165,0.22)] ring-1 ring-slate-200 transition hover:bg-slate-50 disabled:opacity-60 dark:ring-white/20"
            >
              {googleLoading ? (
                <Loader2 className="h-5 w-5 animate-spin text-[#14C8A5]" />
              ) : (
                <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                </svg>
              )}
              <span>{ar ? 'المتابعة باستخدام Google' : 'Continue with Google'}</span>
            </button>

            {pendingVerifyUser && (
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-center text-xs text-slate-600 dark:border-slate-700 dark:bg-[#0F172A] dark:text-slate-300">
                <p>
                  {ar
                    ? `لديك جلسة بريد غير مفعّل (${pendingVerifyUser.email}). سجّل الدخول بحساب Google للمتابعة.`
                    : `An unverified email session (${pendingVerifyUser.email}) is active. Sign in with Google to continue.`}
                </p>
                <button
                  type="button"
                  onClick={handleSwitchAccount}
                  className="inline-flex items-center gap-1 font-bold text-rose-500 hover:underline dark:text-rose-400"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  {ar ? 'تسجيل الخروج من الجلسة القديمة' : 'Sign out of old session'}
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4 text-xs text-slate-500 dark:border-slate-700/70 dark:text-slate-400">
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5 text-[#14C8A5]" />
                {ar ? 'دخول موثّق وآمن عبر Google' : 'Verified Google sign-in'}
              </span>
              <a
                href={TELEGRAM_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-bold text-[#38BDF8] hover:underline"
              >
                <Send className="h-3.5 w-3.5" />
                {TELEGRAM_HANDLE}
              </a>
            </div>
          </div>
        </div>
      </div>

      <div className="relative z-10 mt-5 w-full max-w-[540px]">
        <BannerAd lang={lang} />
      </div>
    </div>
  );
}
