import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Calendar,
  Camera,
  CheckCircle2,
  Coins,
  Crown,
  Flame,
  Gamepad2,
  Heart,
  LogOut,
  MessageSquare,
  Settings,
  ShieldCheck,
  Sparkles,
  Users,
  Zap,
} from 'lucide-react';
import { AuthUser, DropItem, Lang } from '../types/steamdrop';
import { apiRequest } from '../lib/api';
import {
  loadDropsFromFirestore,
  loadFirestoreUserProfile,
  loadPublicProfileById,
  syncUserStatsToFirestore,
} from '../lib/firebase';
import {
  ProfileBadgeIcon,
  ProfileBanner,
  UserAvatar,
  getNameTextClass,
  getNameTextStyle,
} from '../lib/nameStyles';
import { AnimatedNumber, ScrollReveal } from '../components/MotionPrimitives';

interface ProfilePageProps {
  lang?: Lang;
  user: AuthUser;
  targetUserId?: string | null;
  onBack?: () => void;
  onEditProfile?: () => void;
  onLogout: () => void;
  onOpenDrop?: (drop: DropItem) => void;
  onMessageUser?: (name: string, uid: string) => void;
}

interface PublicProfile {
  id: string;
  username: string;
  displayName?: string;
  avatarUrl?: string;
  avatarFrame?: string;
  bannerUrl?: string;
  bannerStyle?: string;
  xp: number;
  level: number;
  points: number;
  plan: string;
  role: string;
  nameColor: string;
  badge: string;
  bio: string;
  createdAt: string;
}

interface ProfileStats {
  uploadsCount: number;
  totalLikes: number;
  totalSales: number;
  uploads: DropItem[];
}

export function ProfilePage({
  lang = 'en',
  user,
  targetUserId,
  onBack,
  onEditProfile,
  onLogout,
  onOpenDrop,
  onMessageUser,
}: ProfilePageProps) {
  const ar = lang === 'ar';
  const isMe = !targetUserId || targetUserId === user.id;
  const [profile, setProfile] = useState<PublicProfile>(user);
  const [stats, setStats] = useState<ProfileStats>({
    uploadsCount: 0,
    totalLikes: 0,
    totalSales: 0,
    uploads: [],
  });
  const [loading, setLoading] = useState(!isMe);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setErr(null);

    if (isMe) {
      setProfile(user);
      setLoading(false);
      Promise.all([
        apiRequest<ProfileStats>('/api/profile/stats').catch(() => null),
        loadFirestoreUserProfile(user.id).catch(() => null),
        loadPublicProfileById(user.id).catch(() => null),
        loadDropsFromFirestore(true).catch(() => [] as DropItem[]),
      ]).then(([serverStats, fsProfile, pubProfile, cloudDrops]) => {
        if (!active) return;
        const myCloudUploads = cloudDrops.filter((d) => d.publisherId === user.id);
        const cloudById = new Map(myCloudUploads.map((cd) => [cd.id, cd]));
        const uploadsMap = new Map<string, DropItem>();
        for (const u of serverStats?.uploads || []) {
          const cd = cloudById.get(u.id);
          uploadsMap.set(u.id, cd ? { ...u, likesCount: cd.likesCount, likedByMe: cd.likedByMe } : u);
        }
        for (const cd of myCloudUploads) {
          if (!uploadsMap.has(cd.id)) uploadsMap.set(cd.id, cd);
        }
        const mergedUploads = Array.from(uploadsMap.values()).sort((a, b) =>
          b.createdAt.localeCompare(a.createdAt)
        );
        const uploadsLikesSum = mergedUploads.reduce((sum, d) => sum + Math.max(0, d.likesCount || 0), 0);
        const authCloud = fsProfile || pubProfile;
        const rawLevel = authCloud
          ? Math.max(1, Number(authCloud.level) || 1)
          : Math.max(1, user.level || 1);
        const rawXp = authCloud
          ? Math.max(1, Number(authCloud.xp) || 1)
          : Math.max(1, user.xp || 1);
        const finalXp = Math.max(rawXp, rawLevel > 1 ? (rawLevel - 1) * 100 : 1);
        const finalLevel = Math.max(rawLevel, Math.floor(finalXp / 100) + 1);
        const finalPoints =
          fsProfile && typeof fsProfile.points === 'number'
            ? Math.max(0, Math.floor(fsProfile.points))
            : pubProfile && typeof pubProfile.points === 'number'
            ? Math.max(0, Math.floor(pubProfile.points))
            : Math.max(0, user.points || 0);
        const finalPlan: 'free' | 'premium' | 'pro' =
          fsProfile?.plan === 'pro' || fsProfile?.plan === 'premium' || fsProfile?.plan === 'free'
            ? fsProfile.plan
            : pubProfile?.plan === 'pro' || pubProfile?.plan === 'premium' || pubProfile?.plan === 'free'
            ? pubProfile.plan
            : user.plan;
        const uploadsCount = Math.max(
          0,
          mergedUploads.length,
          serverStats?.uploadsCount || 0,
          fsProfile?.uploadsCount || 0,
          pubProfile?.uploadsCount || 0
        );
        const totalLikes =
          myCloudUploads.length > 0
            ? uploadsLikesSum
            : Math.max(
                0,
                uploadsLikesSum,
                serverStats?.totalLikes || 0,
                fsProfile?.totalLikes || 0,
                pubProfile?.totalLikes || 0
              );
        setProfile({
          ...user,
          xp: finalXp,
          level: finalLevel,
          points: finalPoints,
          plan: finalPlan,
          displayName: fsProfile?.displayName || pubProfile?.displayName || user.displayName || '',
          avatarUrl: fsProfile?.avatarUrl || pubProfile?.avatarUrl || user.avatarUrl || '',
          avatarFrame:
            fsProfile?.avatarFrame !== undefined
              ? fsProfile.avatarFrame
              : pubProfile?.avatarFrame !== undefined
              ? pubProfile.avatarFrame
              : user.avatarFrame || '',
          bannerUrl:
            fsProfile?.bannerUrl !== undefined
              ? fsProfile.bannerUrl
              : pubProfile?.bannerUrl !== undefined
              ? pubProfile.bannerUrl
              : user.bannerUrl || '',
          bannerStyle:
            fsProfile?.bannerStyle !== undefined
              ? fsProfile.bannerStyle
              : pubProfile?.bannerStyle !== undefined
              ? pubProfile.bannerStyle
              : user.bannerStyle || '',
          bio: fsProfile?.bio || pubProfile?.bio || user.bio || '',
          nameColor: fsProfile?.nameColor || pubProfile?.nameColor || user.nameColor,
          badge: fsProfile?.badge ?? pubProfile?.badge ?? user.badge ?? '',
        });
        setStats({
          uploadsCount,
          totalLikes,
          totalSales: serverStats?.totalSales || 0,
          uploads: mergedUploads,
        });
        const nextUploadsSync = Math.max(mergedUploads.length, serverStats?.uploadsCount || 0);
        if (nextUploadsSync > 0 || totalLikes !== (fsProfile?.totalLikes ?? -1)) {
          void syncUserStatsToFirestore(user.id, {
            ...(nextUploadsSync > 0 ? { uploadsCount: Math.max(nextUploadsSync, fsProfile?.uploadsCount || 0) } : {}),
            ...(myCloudUploads.length > 0 || totalLikes > (fsProfile?.totalLikes || 0)
              ? { totalLikes }
              : {}),
          });
        }
      });
    } else if (targetUserId) {
      setLoading(true);
      Promise.all([
        apiRequest<{ profile: PublicProfile } & ProfileStats>(
          `/api/users/${encodeURIComponent(targetUserId)}/profile`
        ).catch((error) => ({ __error: error instanceof Error ? error.message : 'Profile not found.' })),
        loadPublicProfileById(targetUserId).catch(() => null),
        loadDropsFromFirestore().catch(() => [] as DropItem[]),
      ])
        .then(([serverRes, cloudPub, cloudDrops]) => {
          if (!active) return;
          const serverOk = serverRes && !('__error' in serverRes);
          if (!serverOk && !cloudPub) {
            setErr('__error' in serverRes ? serverRes.__error : 'Profile not found.');
            return;
          }
          const sp = serverOk ? serverRes.profile : null;
          const targetCloudUploads = cloudDrops.filter((d) => d.publisherId === targetUserId);
          const targetCloudById = new Map(targetCloudUploads.map((cd) => [cd.id, cd]));
          const uploadsMap = new Map<string, DropItem>();
          if (serverOk) {
            for (const u of serverRes.uploads || []) {
              const cd = targetCloudById.get(u.id);
              uploadsMap.set(u.id, cd ? { ...u, likesCount: cd.likesCount, likedByMe: cd.likedByMe } : u);
            }
          }
          for (const cd of targetCloudUploads) {
            if (!uploadsMap.has(cd.id)) uploadsMap.set(cd.id, cd);
          }
          const mergedUploads = Array.from(uploadsMap.values()).sort((a, b) =>
            b.createdAt.localeCompare(a.createdAt)
          );
          const targetUploadsLikesSum = mergedUploads.reduce(
            (sum, d) => sum + Math.max(0, d.likesCount || 0),
            0
          );
          const rawLevel = cloudPub
            ? Math.max(1, Number(cloudPub.level) || 1)
            : Math.max(1, sp?.level || 1);
          const rawXp = cloudPub
            ? Math.max(1, Number(cloudPub.xp) || 1)
            : Math.max(1, sp?.xp || 1);
          const finalXp = Math.max(rawXp, rawLevel > 1 ? (rawLevel - 1) * 100 : 1);
          const finalLevel = Math.max(rawLevel, Math.floor(finalXp / 100) + 1);
          const plan =
            cloudPub?.plan === 'pro' || cloudPub?.plan === 'premium' || cloudPub?.plan === 'free'
              ? cloudPub.plan
              : sp?.plan || 'free';
          const finalPoints =
            cloudPub && typeof cloudPub.points === 'number'
              ? Math.max(0, Math.floor(cloudPub.points))
              : Math.max(0, sp?.points || 0);

          setProfile({
            id: sp?.id || cloudPub?.uid || targetUserId,
            username: cloudPub?.username || sp?.username || 'Member',
            displayName: cloudPub?.displayName || sp?.displayName || '',
            avatarUrl: cloudPub?.avatarUrl || sp?.avatarUrl || '',
            avatarFrame:
              cloudPub?.avatarFrame !== undefined
                ? cloudPub.avatarFrame
                : sp?.avatarFrame || '',
            bannerUrl:
              cloudPub?.bannerUrl !== undefined
                ? cloudPub.bannerUrl
                : sp?.bannerUrl || '',
            bannerStyle:
              cloudPub?.bannerStyle !== undefined
                ? cloudPub.bannerStyle
                : sp?.bannerStyle || '',
            xp: finalXp,
            level: finalLevel,
            points: finalPoints,
            plan,
            role: cloudPub?.role || sp?.role || 'user',
            nameColor: cloudPub?.nameColor || sp?.nameColor || '#E2E8F0',
            badge: cloudPub?.badge ?? sp?.badge ?? '',
            bio: cloudPub?.bio || sp?.bio || '',
            createdAt: cloudPub?.createdAt || sp?.createdAt || new Date().toISOString(),
          });
          setStats({
            uploadsCount: Math.max(
              0,
              mergedUploads.length,
              (serverOk ? serverRes.uploadsCount : 0) || 0,
              cloudPub?.uploadsCount || 0
            ),
            totalLikes:
              targetCloudUploads.length > 0
                ? targetUploadsLikesSum
                : Math.max(0, targetUploadsLikesSum, (serverOk ? serverRes.totalLikes : 0) || 0, cloudPub?.totalLikes || 0),
            totalSales: serverOk ? serverRes.totalSales : 0,
            uploads: mergedUploads,
          });
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }

    return () => {
      active = false;
    };
  }, [isMe, targetUserId, user]);

  const shownName = profile.displayName || profile.username;
  const xpInLevel = profile.xp % 100;
  const xpToNext = 100 - xpInLevel;
  const isVip = profile.plan === 'premium' || profile.plan === 'pro';
  const joinedLabel = (() => {
    const d = new Date(profile.createdAt);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString(ar ? 'ar' : 'en-US', {
      month: 'long',
      year: 'numeric',
    });
  })();

  const achievements = [
    {
      id: 'member',
      unlocked: true,
      label: ar ? 'عضو Steam Family' : 'Family Member',
      hint: ar ? 'انضم إلى المنصة' : 'Joined the community',
      Icon: ShieldCheck,
      tone: 'teal' as const,
    },
    {
      id: 'uploader',
      unlocked: stats.uploadsCount >= 1,
      label: ar ? 'أول مشاركة' : 'First Upload',
      hint: ar ? 'انشر حساباً واحداً' : 'Publish 1 account',
      Icon: Gamepad2,
      tone: 'violet' as const,
    },
    {
      id: 'popular',
      unlocked: stats.totalLikes >= 5,
      label: ar ? 'محبوب المجتمع' : 'Fan Favorite',
      hint: ar ? '5 إعجابات على الأقل' : 'Earn 5+ likes',
      Icon: Heart,
      tone: 'rose' as const,
    },
    {
      id: 'level5',
      unlocked: profile.level >= 5,
      label: ar ? 'المستوى 5+' : 'Level 5+',
      hint: ar ? 'تصل إلى المستوى 5' : 'Reach Level 5',
      Icon: Flame,
      tone: 'violet' as const,
    },
    {
      id: 'collector',
      unlocked: profile.points >= 100,
      label: ar ? 'جامع النقاط' : 'Point Collector',
      hint: ar ? 'امتلك 100 نقطة' : 'Hold 100+ points',
      Icon: Coins,
      tone: 'gold' as const,
    },
    {
      id: 'vip',
      unlocked: isVip,
      label: profile.plan === 'pro' ? 'Pro Legend' : 'VIP Member',
      hint: ar ? 'ترقية إلى VIP أو Pro' : 'Upgrade to VIP/Pro',
      Icon: Crown,
      tone: 'gold' as const,
    },
  ];

  const unlockedCount = achievements.filter((a) => a.unlocked).length;

  const badgeToneClass = (tone: 'teal' | 'violet' | 'rose' | 'gold', unlocked: boolean) => {
    if (!unlocked) {
      return 'border-slate-200 bg-slate-50 text-slate-400 opacity-60 dark:border-white/[0.06] dark:bg-white/[0.02] dark:text-slate-500';
    }
    if (tone === 'gold') {
      return 'border-[#F5B731]/45 bg-[#F5B731]/12 text-amber-600 dark:text-[#FFD166]';
    }
    if (tone === 'violet') {
      return 'border-[#8B5CF6]/45 bg-[#8B5CF6]/12 text-violet-600 dark:text-[#C4B5FD]';
    }
    if (tone === 'rose') {
      return 'border-rose-400/45 bg-rose-500/12 text-rose-600 dark:text-rose-300';
    }
    return 'border-[#14C8A5]/45 bg-[#14C8A5]/12 text-[#0D9488] dark:text-[#5CF2D6]';
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl space-y-4 px-3.5 py-5">
        <div className="sd-shimmer h-72 rounded-2xl" />
        <div className="sd-shimmer h-36 rounded-2xl" />
      </div>
    );
  }

  if (err) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12 text-center">
        <p className="text-sm font-bold text-red-400">{err}</p>
        {onBack && (
          <button type="button" onClick={onBack} className="mt-4 text-sm font-bold text-[#14C8A5] hover:underline">
            ← {ar ? 'رجوع' : 'Back'}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5 overflow-x-clip px-3 pb-6 pt-4 sm:px-6 sm:pt-6">
      {!isMe && onBack && (
        <button
          type="button"
          onClick={onBack}
          className="sd-press inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 hover:text-[#14C8A5] dark:text-slate-400"
        >
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
          {ar ? 'رجوع' : 'Back'}
        </button>
      )}

      {/* Main Profile Card */}
      <div className="sd-fade-up sd-surface overflow-hidden rounded-2xl">
        {/* Profile Banner (supports custom static image, preset, or animated VIP banner/GIF) */}
        <ProfileBanner
          bannerUrl={profile.bannerUrl}
          bannerStyle={profile.bannerStyle}
          isVip={isVip}
          className="h-28 sm:h-36"
        >
          {isMe && onEditProfile && (
            <button
              type="button"
              onClick={onEditProfile}
              aria-label={ar ? 'تغيير البانر' : 'Change banner'}
              title={ar ? 'تغيير البانر' : 'Change banner'}
              className="sd-press absolute start-3 top-3 inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-black/45 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-sm hover:bg-black/65"
            >
              <Camera className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{ar ? 'البانر' : 'Banner'}</span>
            </button>
          )}
          {isVip && (
            <span className="absolute end-3 top-3 inline-flex items-center gap-1 rounded-full border border-[#F5B731]/55 bg-black/45 px-2.5 py-0.5 text-[11px] font-extrabold text-[#FFD166] backdrop-blur-sm">
              <Crown className="h-3.5 w-3.5" />
              <span>{profile.plan === 'pro' ? 'PRO' : 'VIP'}</span>
            </span>
          )}
        </ProfileBanner>

        <div className="px-4 pb-5 text-center sm:px-6">
          {/* Avatar overlapping header band */}
          <div className="relative z-10 mx-auto -mt-12 flex h-24 w-24 items-center justify-center sm:h-28 sm:w-28">
            <div className={`flex h-full w-full items-center justify-center rounded-full bg-gradient-to-br p-[3px] shadow-lg ${
              isVip ? 'from-[#F5B731] via-[#8B5CF6] to-[#14C8A5]' : 'from-[#14C8A5] to-[#8B5CF6]'
            }`}>
              <UserAvatar
                name={shownName}
                avatarUrl={profile.avatarUrl}
                avatarFrame={isVip ? profile.avatarFrame : undefined}
                sizeClass="h-full w-full text-3xl sm:text-4xl"
                className="ring-2 ring-white dark:ring-[#0F1624]"
              />
            </div>
            <span className="absolute bottom-0 end-0 z-30 flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-gradient-to-br from-[#14C8A5] to-[#8B5CF6] font-mono text-xs font-extrabold text-white shadow dark:border-[#0F1624]">
              {profile.level}
            </span>
          </div>

          <h1 className="mt-3.5 flex flex-wrap items-center justify-center gap-2 font-display text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            <span
              key={profile.nameColor}
              className={`max-w-full break-words ${getNameTextClass(profile.nameColor)}`}
              style={getNameTextStyle(profile.nameColor)}
            >
              {shownName}
            </span>
            <ProfileBadgeIcon badge={profile.badge} className="h-5 w-5 shrink-0" />
          </h1>
          {profile.displayName && (
            <p className="mt-0.5 text-xs font-semibold text-slate-400">@{profile.username}</p>
          )}
          <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            <Calendar className="h-3.5 w-3.5" />
            {ar ? `انضم في ${joinedLabel}` : `Joined ${joinedLabel}`}
          </p>

          {profile.bio && (
            <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-slate-600 dark:text-slate-300/85">
              {profile.bio}
            </p>
          )}

          {/* Animated XP Progress */}
          <div className="mx-auto mt-5 max-w-sm text-start">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="inline-flex items-center gap-1 text-slate-800 dark:text-white">
                <Zap className="h-3.5 w-3.5 text-[#14C8A5]" />
                {ar ? `المستوى ${profile.level}` : `Level ${profile.level}`}
              </span>
              <span className="font-mono text-[#0D9488] dark:text-[#45E6C6]">
                <AnimatedNumber value={profile.xp} /> XP
              </span>
            </div>
            <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/[0.08]">
              <div
                className="sd-xp-bar h-full rounded-full transition-all duration-700"
                style={{ width: `${Math.max(6, xpInLevel)}%` }}
              />
            </div>
            <p className="mt-1 text-end text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {ar ? `${xpToNext} XP للمستوى التالي` : `${xpToNext} XP to next level`}
            </p>
          </div>
        </div>

        {/* Ordered 4-Stat Grid (2x2 mobile, 4-col desktop) */}
        <div className="grid grid-cols-2 gap-2.5 border-t border-slate-200 p-4 dark:border-white/[0.08] sm:grid-cols-4">
          <div className="rounded-xl border border-amber-200/70 bg-amber-50/75 p-3 text-center dark:border-[#F5B731]/22 dark:bg-[#F5B731]/[0.07]">
            <Coins className="mx-auto h-4 w-4 text-[#F5B731]" />
            <p className="mt-1 font-mono text-lg font-extrabold text-slate-900 dark:text-white">
              <AnimatedNumber value={profile.points} />
            </p>
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {ar ? 'النقاط' : 'Points'}
            </p>
          </div>

          <div className="rounded-xl border border-violet-200/70 bg-violet-50/75 p-3 text-center dark:border-[#8B5CF6]/25 dark:bg-[#8B5CF6]/[0.08]">
            <Sparkles className="mx-auto h-4 w-4 text-[#A78BFA]" />
            <p className="mt-1 font-mono text-lg font-extrabold text-slate-900 dark:text-white">
              <AnimatedNumber value={profile.xp} />
            </p>
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              XP
            </p>
          </div>

          <div className="rounded-xl border border-teal-200/70 bg-teal-50/75 p-3 text-center dark:border-[#14C8A5]/25 dark:bg-[#14C8A5]/[0.08]">
            <Gamepad2 className="mx-auto h-4 w-4 text-[#14C8A5]" />
            <p className="mt-1 font-mono text-lg font-extrabold text-slate-900 dark:text-white">
              <AnimatedNumber value={stats.uploadsCount} />
            </p>
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {ar ? 'المرفوعة' : 'Uploads'}
            </p>
          </div>

          <div className="rounded-xl border border-rose-200/70 bg-rose-50/75 p-3 text-center dark:border-rose-400/22 dark:bg-rose-500/[0.08]">
            <Heart className="mx-auto h-4 w-4 text-rose-500" />
            <p className="mt-1 font-mono text-lg font-extrabold text-slate-900 dark:text-white">
              <AnimatedNumber value={stats.totalLikes} />
            </p>
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {ar ? 'الإعجابات' : 'Likes'}
            </p>
          </div>
        </div>

        {isMe ? (
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-200 px-4 py-3.5 dark:border-white/[0.08] sm:px-6">
            <button
              type="button"
              onClick={onEditProfile}
              className="sd-btn-secondary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold sm:text-sm"
            >
              <Settings className="h-4 w-4 text-[#14C8A5]" />
              {ar ? 'تعديل الملف' : 'Edit Profile'}
            </button>

            <button
              type="button"
              onClick={onLogout}
              className="sd-press inline-flex items-center gap-1.5 rounded-xl border border-red-500/40 px-4 py-2 text-xs font-bold text-red-500 hover:bg-red-500/10 dark:text-red-400"
            >
              <LogOut className="h-3.5 w-3.5" />
              {ar ? 'تسجيل الخروج' : 'Log out'}
            </button>
          </div>
        ) : (
          onMessageUser && (
            <div className="flex items-center justify-center border-t border-slate-200 px-4 py-3.5 dark:border-white/[0.08] sm:px-6">
              <button
                type="button"
                onClick={() => onMessageUser(shownName, profile.id)}
                className="sd-press inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#14C8A5] to-[#0EA5E9] px-5 py-2.5 text-sm font-extrabold text-[#051318] shadow-md hover:brightness-105 sm:w-auto sm:min-w-[220px]"
              >
                <MessageSquare className="h-4 w-4" />
                {ar ? 'مراسلة خاصة' : 'Send Private Message'}
              </button>
            </div>
          )
        )}
      </div>

      {/* Achievement Badges */}
      <ScrollReveal>
        <section className="sd-surface space-y-3 rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-display text-lg font-extrabold text-slate-900 dark:text-white">
              <Award className="h-5 w-5 text-[#A78BFA]" />
              <span>{ar ? 'شارات الإنجاز' : 'Achievements'}</span>
            </h2>
            <span className="rounded-full bg-[#8B5CF6]/14 px-2.5 py-0.5 font-mono text-xs font-bold text-violet-600 dark:text-[#C4B5FD]">
              {unlockedCount}/{achievements.length}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {achievements.map((ach) => {
              const Icon = ach.Icon;
              return (
                <div
                  key={ach.id}
                  className={`flex items-center gap-2.5 rounded-xl border p-2.5 transition-transform duration-200 hover:scale-[1.02] ${badgeToneClass(ach.tone, ach.unlocked)}`}
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/60 dark:bg-black/25">
                    <Icon className="h-4 w-4" strokeWidth={2.1} />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                      {ach.label}
                    </p>
                    <p className="truncate text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                      {ach.hint}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </ScrollReveal>

      {/* Upload History */}
      <ScrollReveal delayMs={40}>
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2.5 font-display text-lg font-extrabold text-slate-900 dark:text-white sm:text-xl">
              <span className="h-5 w-1.5 rounded-full bg-gradient-to-b from-[#14C8A5] to-[#8B5CF6]" />
              {ar ? 'سجل الرفع' : 'Upload History'}
            </h2>
            {stats.totalSales > 0 && (
              <span className="text-xs font-bold text-[#0D9488] dark:text-[#45E6C6]">
                {stats.totalSales} {ar ? 'مبيعات' : 'total sales'}
              </span>
            )}
          </div>

          {stats.uploads.length === 0 ? (
            <div className="sd-surface rounded-2xl px-6 py-9 text-center">
              <Gamepad2 className="mx-auto h-7 w-7 text-slate-400" />
              <p className="mt-2.5 text-sm font-semibold text-slate-500 dark:text-slate-400">
                {ar ? 'لا توجد حسابات مرفوعة بعد.' : 'No uploads yet.'}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {stats.uploads.map((drop) => (
                <button
                  key={drop.id}
                  type="button"
                  onClick={() => onOpenDrop?.(drop)}
                  className="sd-press sd-surface flex w-full items-center justify-between gap-3 rounded-2xl p-4 text-start hover:border-[#14C8A5]/60"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="line-clamp-1 font-display text-base font-extrabold text-slate-900 dark:text-white">
                        {drop.title}
                      </p>
                      {drop.steamVerified && (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-[#14C8A5]" />
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-xs font-semibold text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1 text-rose-400">
                        <Heart className="h-3.5 w-3.5" /> {drop.likesCount}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[#0D9488] dark:text-[#45E6C6]">
                        <Users className="h-3.5 w-3.5" /> {drop.salesCount ?? 0}{' '}
                        {ar ? 'مبيعات' : 'sales'}
                      </span>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-3 py-1 text-xs font-extrabold ${
                      drop.access === 'vip'
                        ? 'bg-[#F5B731]/18 text-amber-600 dark:text-[#FFD166]'
                        : drop.pointsCost > 0
                        ? 'bg-[#8B5CF6]/16 text-violet-600 dark:text-[#C4B5FD]'
                        : 'bg-[#14C8A5]/16 text-[#0D9488] dark:text-[#5CF2D6]'
                    }`}
                  >
                    {drop.access === 'vip'
                      ? 'VIP'
                      : drop.pointsCost > 0
                      ? `${drop.pointsCost} pts`
                      : ar
                      ? 'مجاني'
                      : 'Free'}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      </ScrollReveal>
    </div>
  );
}
