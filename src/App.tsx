import { Suspense, lazy, useEffect, useState, useCallback, useRef } from 'react';
import { onAuthStateChanged, signOut, type User as FirebaseUser } from 'firebase/auth';
import { AppPage, AuthUser, DropItem, Lang } from './types/steamdrop';
import { apiRequest, setAuthToken, UNAUTHORIZED_EVENT } from './lib/api';
import {
  auth,
  backfillSteamAccountKeysForAdmin,
  claimPendingSalePayoutsForSeller,
  ensureUserDocsExistInFirestore,
  invalidateDropsCache,
  isOwnerEmail,
  loadAllCloudCatalog,
  loadConfigFromFirestore,
  loadDropsFromFirestore,
  loadDropSecretsForAdmin,
  loadFirestoreUserProfile,
  loadMyReferralFromFirestore,
  loadPublicProfileById,
  loadTotalMembersCountFromFirestore,
  loadUnreadNotificationsCountFromFirestore,
  qualifyReferralInFirestore,
  recordReferralInFirestore,
  recordReferralNotificationInFirestore,
  recordUserLoginTimestamp,
  subscribeToAppConfig,
  subscribeToPendingSalePayouts,
  subscribeToUserProfile,
  syncUserStatsToFirestore,
  toggleLikeInFirestore,
  type CloudAppConfig,
} from './lib/firebase';
import { subscribeUnreadChatCount } from './lib/chatService';
import { TopBar } from './components/TopBar';
import { BottomNav } from './components/BottomNav';
import { Footer } from './components/Footer';
import { BannerAd } from './components/BannerAd';
import { NativeBannerAd } from './components/NativeBannerAd';
import { FaqSection } from './components/FaqSection';
import { LoginPage } from './pages/LoginPage';
import { HomePage } from './pages/HomePage';
import { WelcomeOnboardingModal } from './components/WelcomeOnboardingModal';

const DropDetailPage = lazy(() => import('./pages/DropDetailPage').then((m) => ({ default: m.DropDetailPage })));
const SubmitAccountPage = lazy(() => import('./pages/SubmitAccountPage').then((m) => ({ default: m.SubmitAccountPage })));
const LeaderboardPage = lazy(() => import('./pages/LeaderboardPage').then((m) => ({ default: m.LeaderboardPage })));
const GiveawaysPage = lazy(() => import('./pages/GiveawaysPage').then((m) => ({ default: m.GiveawaysPage })));
const StorePage = lazy(() => import('./pages/StorePage').then((m) => ({ default: m.StorePage })));
const LuckyWheelPage = lazy(() => import('./pages/LuckyWheelPage').then((m) => ({ default: m.LuckyWheelPage })));
const PremiumPage = lazy(() => import('./pages/PremiumPage').then((m) => ({ default: m.PremiumPage })));
const ProfilePage = lazy(() => import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage })));
const EditProfilePage = lazy(() => import('./pages/EditProfilePage').then((m) => ({ default: m.EditProfilePage })));
const MessagesPage = lazy(() => import('./pages/MessagesPage').then((m) => ({ default: m.MessagesPage })));
const NotificationsPage = lazy(() => import('./pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage })));
const OwnerCodesPage = lazy(() => import('./pages/OwnerCodesPage').then((m) => ({ default: m.OwnerCodesPage })));
const AdminPanelPage = lazy(() => import('./pages/AdminPanelPage').then((m) => ({ default: m.AdminPanelPage })));
const InviteEarnPage = lazy(() => import('./pages/InviteEarnPage').then((m) => ({ default: m.InviteEarnPage })));

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const VALID_URL_PAGES: AppPage[] = ['home', 'browse', 'store', 'wheel', 'giveaways', 'leaderboard', 'invite'];

export default function App() {
  const [lang, setLang] = useState<Lang>('en');
  const [dark, setDark] = useState<boolean>(true);
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [pendingVerifyUser, setPendingVerifyUser] = useState<FirebaseUser | null>(null);
  const [unreadNotifs, setUnreadNotifs] = useState(0);
  const [unreadMsgs, setUnreadMsgs] = useState(0);
  const [totalMembers, setTotalMembers] = useState(0);
  const [siteConfig, setSiteConfig] = useState<Partial<CloudAppConfig>>({});
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  const initialParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const initialUrlQuery = initialParams?.get('q') || '';
  const rawRefParam = initialParams?.get('ref')?.trim() || '';
  if (typeof window !== 'undefined' && rawRefParam && /^[A-Za-z0-9._-]{3,32}$/.test(rawRefParam)) {
    try {
      window.localStorage.setItem('sd_ref_code', rawRefParam.toUpperCase());
      const cleaned = new URL(window.location.href);
      cleaned.searchParams.delete('ref');
      window.history.replaceState({}, '', cleaned.pathname + (cleaned.search || '') + cleaned.hash);
    } catch {
      // ignore storage errors
    }
  }
  const rawUrlPage = initialParams?.get('page') as AppPage | null;
  const initialUrlPage: AppPage =
    rawUrlPage && VALID_URL_PAGES.includes(rawUrlPage) ? rawUrlPage : 'home';

  const [page, setPage] = useState<AppPage>(initialUrlPage);
  const [initialSearchQuery] = useState(initialUrlQuery);
  const [selectedDropId, setSelectedDropId] = useState<string | null>(null);
  const [profileUserId, setProfileUserId] = useState<string | null>(null);
  const [profileReturnPage, setProfileReturnPage] = useState<AppPage>('home');
  const [drops, setDrops] = useState<DropItem[]>([]);
  const [dropsLoading, setDropsLoading] = useState(false);
  const [messageRecipient, setMessageRecipient] = useState('');
  const [messageRecipientUid, setMessageRecipientUid] = useState<string | null>(null);
  const [openDirectChat, setOpenDirectChat] = useState(false);
  const [mentionAdminInGroup, setMentionAdminInGroup] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [earnNotice, setEarnNotice] = useState<string | null>(null);
  const likingDropIdsRef = useRef<Set<string>>(new Set());
  const claimingPayoutIdsRef = useRef<Set<string>>(new Set());
  const lastDropsFetchAtRef = useRef(0);
  const hasLoadedDropsRef = useRef(false);
  const dropsInFlightRef = useRef<Promise<void> | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);

  useEffect(() => {
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setInstallPrompt(null);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  useEffect(() => {
    const canonicalUrl = `${window.location.origin}${window.location.pathname}`;
    let canonical = document.getElementById('sd-canonical') as HTMLLinkElement | null;
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.id = 'sd-canonical';
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = canonicalUrl;
    document.getElementById('sd-og-url')?.setAttribute('content', canonicalUrl);

    const titles: Record<AppPage, string> = {
      home: 'Steam Family',
      browse: 'Browse Steam Accounts — Steam Family',
      store: 'Digital Store & Rewards — Steam Family',
      wheel: 'Free Points — Steam Family',
      giveaways: 'Community Giveaways — Steam Family',
      leaderboard: 'Top Players Leaderboard — Steam Family',
      premium: 'VIP & Pro Membership — Steam Family',
      submit: 'Submit Steam Account — Steam Family',
      detail: 'Account Details — Steam Family',
      profile: 'Player Profile — Steam Family',
      'edit-profile': 'Edit Profile — Steam Family',
      messages: 'Messages — Steam Family',
      notifications: 'Notifications — Steam Family',
      invite: 'Invite & Earn $5 — Steam Family',
      'owner-codes': 'Code Generator — Steam Family',
      admin: 'Admin Panel — Steam Family',
    };
    document.title = user ? titles[page] || titles.home : titles.home;
  }, [page, user]);

  const refreshTotalMembers = useCallback(async () => {
    const [serverRes, cloudCount] = await Promise.all([
      apiRequest<{ totalMembers: number }>('/api/config').catch(() => null),
      auth.currentUser ? loadTotalMembersCountFromFirestore().catch(() => 0) : Promise.resolve(0),
    ]);
    const serverCount =
      serverRes && typeof serverRes.totalMembers === 'number' && Number.isFinite(serverRes.totalMembers)
        ? Math.max(0, Math.floor(serverRes.totalMembers))
        : 0;
    const best = Math.max(serverCount, cloudCount);
    if (best > 0) {
      setTotalMembers(best);
    }
  }, []);

  const loadDrops = useCallback(async (force = false) => {
    const now = Date.now();
    if (!force && hasLoadedDropsRef.current && now - lastDropsFetchAtRef.current < 45_000) {
      return;
    }
    if (!force && dropsInFlightRef.current) {
      return dropsInFlightRef.current;
    }
    if (!hasLoadedDropsRef.current) {
      setDropsLoading(true);
    }
    const task = (async () => {
      try {
        if (force) invalidateDropsCache();
        const [serverData, cloudDrops] = await Promise.all([
          apiRequest<{ drops: DropItem[] }>('/api/drops').catch(() => ({ drops: [] as DropItem[] })),
          loadDropsFromFirestore(false, force).catch(() => [] as DropItem[]),
        ]);

        const serverDrops = Array.isArray(serverData.drops) ? serverData.drops : [];
        const cloudById = new Map(cloudDrops.map((d) => [d.id, d]));
        const seenIds = new Set<string>();

        const mergedServer = serverDrops
          .map((sd) => {
            seenIds.add(sd.id);
            const cd = cloudById.get(sd.id);
            if (!cd) return sd;
            return {
              ...sd,
              title: cd.title || sd.title,
              description: cd.description || sd.description,
              games: cd.games.length > 0 ? cd.games : sd.games,
              gamesCount: cd.games.length > 0 ? cd.gamesCount : sd.gamesCount,
              pointsCost: cd.pointsCost,
              unlockRequirement: cd.unlockRequirement,
              access: cd.access,
              status: cd.status,
              pinned: cd.pinned,
              instructions: cd.instructions || sd.instructions,
              publisherDisplayName: sd.publisherDisplayName || cd.publisherDisplayName,
              publisherAvatarUrl: sd.publisherAvatarUrl || cd.publisherAvatarUrl,
              publisherAvatarFrame: sd.publisherAvatarFrame || cd.publisherAvatarFrame,
              publisherColor: sd.publisherColor && sd.publisherColor !== '#E2E8F0' ? sd.publisherColor : cd.publisherColor,
              publisherBadge: sd.publisherBadge || cd.publisherBadge,
              publisherLevel: Math.max(sd.publisherLevel || 1, cd.publisherLevel || 1),
              publisherUploadsCount: Math.max(sd.publisherUploadsCount || 0, cd.publisherUploadsCount || 0),
              publisherTotalLikes: Math.max(sd.publisherTotalLikes || 0, cd.publisherTotalLikes || 0),
              views: Math.max(sd.views || 0, cd.views || 0),
              likesCount: cd.likesCount,
              likedByMe: cd.likedByMe,
            };
          })
          .filter((d) => d.status === 'active');

        const extraCloud = cloudDrops.filter((d) => !seenIds.has(d.id) && d.status === 'active');

        const merged = [...mergedServer, ...extraCloud].sort(
          (a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt.localeCompare(a.createdAt)
        );
        setDrops(merged);
        hasLoadedDropsRef.current = true;
        lastDropsFetchAtRef.current = Date.now();
      } catch {
        if (!hasLoadedDropsRef.current) setDrops([]);
      } finally {
        setDropsLoading(false);
        dropsInFlightRef.current = null;
      }
    })();
    dropsInFlightRef.current = task;
    return task;
  }, []);

  const syncFirebaseUser = useCallback(async (fbUser: FirebaseUser, forceTokenRefresh = false) => {
    const idToken = await fbUser.getIdToken(forceTokenRefresh);
    let [fsProfile, pubProfile] = await Promise.all([
      loadFirestoreUserProfile(fbUser.uid).catch(() => null),
      loadPublicProfileById(fbUser.uid).catch(() => null),
    ]);
    if (!fsProfile) {
      await ensureUserDocsExistInFirestore(fbUser).catch(() => {});
      [fsProfile, pubProfile] = await Promise.all([
        loadFirestoreUserProfile(fbUser.uid).catch(() => null),
        loadPublicProfileById(fbUser.uid).catch(() => null),
      ]);
    }
    let pendingRefCode = '';
    try {
      pendingRefCode = (window.localStorage.getItem('sd_ref_code') || '').trim();
    } catch {
      pendingRefCode = '';
    }
    const d = await apiRequest<{
      user: AuthUser;
      token?: string;
      unreadNotifs?: number;
      unreadMsgs?: number;
      referralReward?: {
        inviterUid: string;
        inviterName: string;
        referralCode: string;
        status?: 'pending_return' | 'rejected';
        signupDayUtc?: string;
        emailHash?: string;
        deviceHash?: string;
        rejectReason?: string | null;
        ptsEarned: number;
        xpEarned: number;
      };
    }>('/api/auth/firebase-sync', {
      method: 'POST',
      headers: { Authorization: `Bearer ${idToken}` },
      body: JSON.stringify({
        idToken,
        username: fsProfile?.username || pubProfile?.username || '',
        displayName: fsProfile?.displayName || pubProfile?.displayName || fbUser.displayName || '',
        avatarUrl: fsProfile?.avatarUrl || pubProfile?.avatarUrl || fbUser.photoURL || '',
        avatarFrame: fsProfile?.avatarFrame ?? pubProfile?.avatarFrame ?? '',
        bannerUrl: fsProfile?.bannerUrl ?? pubProfile?.bannerUrl ?? '',
        bannerStyle: fsProfile?.bannerStyle ?? pubProfile?.bannerStyle ?? '',
        bio: fsProfile?.bio || pubProfile?.bio || '',
        nameColor: fsProfile?.nameColor || pubProfile?.nameColor || '',
        badge: fsProfile?.badge || pubProfile?.badge || '',
        ...(pendingRefCode ? { referralCode: pendingRefCode } : {}),
      }),
    });
    if (d.referralReward) {
      try {
        window.localStorage.removeItem('sd_ref_code');
      } catch {
        // ignore storage errors
      }
      const isRejected = d.referralReward.status === 'rejected';
      await recordReferralInFirestore({
        inviterUid: d.referralReward.inviterUid,
        inviteeUid: d.user.id,
        referralCode: d.referralReward.referralCode,
        inviteeName: d.user.displayName || d.user.username,
        status: d.referralReward.status,
        signupDayUtc: d.referralReward.signupDayUtc,
        emailHash: d.referralReward.emailHash,
        deviceHash: d.referralReward.deviceHash,
        rejectReason: d.referralReward.rejectReason,
      }).catch(() => {});
      if (!isRejected && d.referralReward.ptsEarned > 0) {
        await recordReferralNotificationInFirestore({
          inviterUid: d.referralReward.inviterUid,
          inviterName: d.referralReward.inviterName,
          inviteeUid: d.user.id,
          inviteeName: d.user.displayName || d.user.username,
          inviterPts: 15,
          inviteePts: d.referralReward.ptsEarned,
        }).catch(() => {});
        await syncUserStatsToFirestore(d.user.id, {
          xp: d.user.xp,
          level: d.user.level,
          points: d.user.points,
        }).catch(() => {});
        setEarnNotice(
          lang === 'ar'
            ? `مبروك! ربحت +${d.referralReward.ptsEarned} نقطة و +${d.referralReward.xpEarned} XP من دعوة ${d.referralReward.inviterName}!`
            : `Welcome Bonus! You earned +${d.referralReward.ptsEarned} pts & +${d.referralReward.xpEarned} XP from ${d.referralReward.inviterName}'s invite!`
        );
      }
    }
    // Silent once-per-UTC-day server check for day-2 referral qualification
    if (fbUser.emailVerified) {
      const todayKey = new Date().toISOString().slice(0, 10);
      const returnFlagKey = `sd_ref_checked_${d.user.id}`;
      let alreadyCheckedToday = false;
      try {
        alreadyCheckedToday = window.localStorage.getItem(returnFlagKey) === todayKey;
      } catch {
        alreadyCheckedToday = false;
      }
      if (!alreadyCheckedToday) {
        void (async () => {
          try {
            const fsRef = await loadMyReferralFromFirestore(d.user.id).catch(() => null);
            const checkRes = await apiRequest<{
              qualified?: boolean;
              alreadyQualified?: boolean;
              reason?: string;
              qualifiedDayUtc?: string;
            }>('/api/referrals/check-return', {
              method: 'POST',
              body: JSON.stringify(fsRef ? { firestoreReferral: { inviterUid: fsRef.inviterUid } } : {}),
            });
            if (checkRes.qualified && checkRes.qualifiedDayUtc) {
              await qualifyReferralInFirestore(d.user.id, checkRes.qualifiedDayUtc).catch(() => {});
            }
            if (
              checkRes.qualified ||
              checkRes.alreadyQualified ||
              checkRes.reason === 'no_referral' ||
              checkRes.reason === 'rejected'
            ) {
              try {
                window.localStorage.setItem(returnFlagKey, todayKey);
              } catch {
                // ignore storage errors
              }
            }
          } catch {
            // silent background check
          }
        })();
      }
    }
    const useServerReferral = Boolean(d.referralReward && d.referralReward.status !== 'rejected');
    const cloudAuthoritative = useServerReferral ? null : fsProfile || pubProfile;
    const rawLevel = cloudAuthoritative
      ? Math.max(1, Number(cloudAuthoritative.level) || 1)
      : Math.max(1, d.user.level || 1);
    const rawXp = cloudAuthoritative
      ? Math.max(1, Number(cloudAuthoritative.xp) || 1)
      : Math.max(1, d.user.xp || 1);
    const finalXp = Math.max(rawXp, rawLevel > 1 ? (rawLevel - 1) * 100 : 1);
    const finalLevel = Math.max(rawLevel, Math.floor(finalXp / 100) + 1);
    const finalPoints = useServerReferral
      ? Math.max(0, d.user.points || 0)
      : fsProfile && typeof fsProfile.points === 'number'
      ? Math.max(0, Math.floor(fsProfile.points))
      : pubProfile && typeof pubProfile.points === 'number'
      ? Math.max(0, Math.floor(pubProfile.points))
      : Math.max(0, d.user.points || 0);
    const finalPlan: 'free' | 'premium' | 'pro' =
      fsProfile?.plan === 'pro' || fsProfile?.plan === 'premium' || fsProfile?.plan === 'free'
        ? fsProfile.plan
        : pubProfile?.plan === 'pro' || pubProfile?.plan === 'premium' || pubProfile?.plan === 'free'
        ? pubProfile.plan
        : d.user.plan;

    const mergedUser: AuthUser = {
      ...d.user,
      xp: finalXp,
      level: finalLevel,
      points: finalPoints,
      plan: finalPlan,
      planUntil:
        fsProfile && fsProfile.planUntil !== undefined
          ? fsProfile.planUntil
          : d.user.planUntil || null,
      displayName: fsProfile?.displayName || pubProfile?.displayName || d.user.displayName || '',
      avatarUrl: fsProfile?.avatarUrl || pubProfile?.avatarUrl || d.user.avatarUrl || '',
      avatarFrame:
        fsProfile?.avatarFrame !== undefined
          ? fsProfile.avatarFrame
          : pubProfile?.avatarFrame !== undefined
          ? pubProfile.avatarFrame
          : d.user.avatarFrame || '',
      bannerUrl:
        fsProfile?.bannerUrl !== undefined
          ? fsProfile.bannerUrl
          : pubProfile?.bannerUrl !== undefined
          ? pubProfile.bannerUrl
          : d.user.bannerUrl || '',
      bannerStyle:
        fsProfile?.bannerStyle !== undefined
          ? fsProfile.bannerStyle
          : pubProfile?.bannerStyle !== undefined
          ? pubProfile.bannerStyle
          : d.user.bannerStyle || '',
      bio: fsProfile?.bio || pubProfile?.bio || d.user.bio || '',
      nameColor: fsProfile?.nameColor || pubProfile?.nameColor || d.user.nameColor,
      badge: fsProfile?.badge ?? pubProfile?.badge ?? d.user.badge ?? '',
    };

    if (d.token) setAuthToken(d.token);
    setPendingVerifyUser(null);
    setUser(mergedUser);
    try {
      const doneKey = `sd_onboarding_done_${mergedUser.id}`;
      const pendingKey = `sd_onboarding_pending_${mergedUser.id}`;
      const isFreshSignup =
        Date.now() - Date.parse(mergedUser.createdAt || '') < 15 * 60 * 1000;
      if (
        (window.localStorage.getItem(pendingKey) === '1' || isFreshSignup) &&
        window.localStorage.getItem(doneKey) !== '1'
      ) {
        setShowOnboarding(true);
      }
    } catch {
      // ignore storage errors
    }
    void recordUserLoginTimestamp(fbUser.uid).catch(() => {});
    setUnreadNotifs(d.unreadNotifs ?? 0);
    setUnreadMsgs(d.unreadMsgs ?? 0);
    void loadUnreadNotificationsCountFromFirestore(
      fbUser.uid,
      isOwnerEmail(fbUser.email)
    ).then((cloudUnread) => {
      setUnreadNotifs((prev) => Math.max(prev, cloudUnread));
    });

    // Keep server cache aligned with Firestore at most once per session and deferred after paint
    if (isOwnerEmail(fbUser.email)) {
      let alreadySynced = false;
      try {
        alreadySynced = window.sessionStorage.getItem('sd_admin_cloud_synced_v1') === '1';
      } catch {
        alreadySynced = false;
      }
      if (!alreadySynced) {
        window.setTimeout(() => {
          void (async () => {
            try {
              const cloud = await loadAllCloudCatalog();
              const secrets =
                cloud.drops.length > 0
                  ? await loadDropSecretsForAdmin(cloud.drops.map((item) => item.id)).catch(() => [])
                  : [];
              if (secrets.length > 0) {
                void backfillSteamAccountKeysForAdmin(secrets, cloud.drops);
              }
              if (
                cloud.config ||
                cloud.products.length > 0 ||
                cloud.giveaways.length > 0 ||
                cloud.drops.length > 0 ||
                cloud.publicProfiles.length > 0
              ) {
                await apiRequest('/api/admin/sync-from-cloud', {
                  method: 'POST',
                  body: JSON.stringify({ ...cloud, secrets }),
                });
                try {
                  window.sessionStorage.setItem('sd_admin_cloud_synced_v1', '1');
                } catch {
                  // ignore storage errors
                }
                if (cloud.config) {
                  setSiteConfig((prev) => ({ ...prev, ...cloud.config }));
                }
                if (cloud.drops.length > 0) {
                  void loadDrops(true);
                }
              }
            } catch {
              // Non-fatal background sync
            }
          })();
        }, 2500);
      }
    }
  }, [lang, loadDrops]);

  const handleUserUpdated = useCallback((updated: AuthUser) => {
    setUser(updated);
    const fbUser = auth.currentUser;
    if (!fbUser || fbUser.uid !== updated.id) return;
    const isAdminSelf = isOwnerEmail(fbUser.email);
    void syncUserStatsToFirestore(updated.id, {
      xp: updated.xp,
      level: updated.level,
      points: updated.points,
      ...(isAdminSelf ? { plan: updated.plan, planUntil: updated.planUntil } : {}),
    });
  }, []);

  const handleDropLikeSynced = useCallback((dropId: string, liked: boolean, likesCount: number) => {
    setDrops((prev) => {
      const target = prev.find((item) => item.id === dropId);
      if (!target) return prev;
      if (target.likedByMe === liked && target.likesCount === likesCount) return prev;
      const delta = likesCount - target.likesCount;
      const pubId = target.publisherId;
      return prev.map((item) => {
        if (item.id === dropId) {
          return {
            ...item,
            likedByMe: liked,
            likesCount,
            publisherTotalLikes: Math.max(0, (item.publisherTotalLikes ?? 0) + delta),
          };
        }
        if (delta !== 0 && item.publisherId === pubId) {
          return {
            ...item,
            publisherTotalLikes: Math.max(0, (item.publisherTotalLikes ?? 0) + delta),
          };
        }
        return item;
      });
    });
  }, []);

  const handleDropViewSynced = useCallback((dropId: string, views: number) => {
    setDrops((prev) => {
      const target = prev.find((item) => item.id === dropId);
      if (!target || (target.views || 0) >= views) return prev;
      return prev.map((item) =>
        item.id === dropId ? { ...item, views } : item
      );
    });
  }, []);

  const handleToggleDropLike = useCallback(
    async (drop: DropItem) => {
      if (likingDropIdsRef.current.has(drop.id)) return;
      likingDropIdsRef.current.add(drop.id);
      const nextLiked = !drop.likedByMe;
      const optimisticCount = Math.max(0, drop.likesCount + (nextLiked ? 1 : -1));
      handleDropLikeSynced(drop.id, nextLiked, optimisticCount);

      try {
        const [cloudRes, serverRes] = await Promise.all([
          toggleLikeInFirestore(drop.id, nextLiked).catch(() => ({
            liked: nextLiked,
            likesCount: optimisticCount,
            ok: false,
          })),
          apiRequest<{ liked: boolean; likesCount: number; user: AuthUser }>(
            `/api/drops/${drop.id}/like`,
            {
              method: 'POST',
              body: JSON.stringify({ liked: nextLiked }),
            }
          ).catch(() => null),
        ]);

        const finalLiked = cloudRes.ok ? cloudRes.liked : serverRes ? serverRes.liked : nextLiked;
        const finalCount = cloudRes.ok ? cloudRes.likesCount : serverRes ? serverRes.likesCount : optimisticCount;
        handleDropLikeSynced(drop.id, finalLiked, finalCount);
        if (serverRes?.user) {
          handleUserUpdated(serverRes.user);
        }
      } finally {
        likingDropIdsRef.current.delete(drop.id);
      }
    },
    [handleDropLikeSynced, handleUserUpdated]
  );

  useEffect(() => {
    apiRequest<{
      totalMembers: number;
      announcement?: string;
      announcementImageUrl?: string;
      maintenanceMode?: boolean;
    }>('/api/config')
      .then((c) => {
        if (typeof c.totalMembers === 'number' && c.totalMembers > 0) {
          setTotalMembers((prev) => Math.max(prev, Math.floor(c.totalMembers)));
        }
        setSiteConfig((prev) => ({
          ...prev,
          announcement: c.announcement ?? prev.announcement,
          announcementImageUrl: c.announcementImageUrl ?? prev.announcementImageUrl,
          maintenanceMode: c.maintenanceMode ?? prev.maintenanceMode,
        }));
      })
      .catch(() => {});

    loadConfigFromFirestore()
      .then((cloudCfg) => {
        if (cloudCfg) {
          setSiteConfig((prev) => ({ ...prev, ...cloudCfg }));
        }
      })
      .catch(() => {});

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      try {
        if (!fbUser) {
          setPendingVerifyUser(null);
          setAuthToken(null);
          setUser(null);
          return;
        }
        if (!fbUser.emailVerified) {
          setUser(null);
          setPendingVerifyUser(fbUser);
          return;
        }
        await syncFirebaseUser(fbUser);
      } catch {
        setAuthToken(null);
        setUser(null);
      } finally {
        setBooting(false);
      }
    });

    return () => unsubscribe();
  }, [syncFirebaseUser]);

  useEffect(() => {
    const onUnauthorized = async () => {
      const fbUser = auth.currentUser;
      if (fbUser && fbUser.emailVerified) {
        try {
          await syncFirebaseUser(fbUser, true);
          return;
        } catch {
          // fall through to sign-in prompt
        }
      }
      setAuthToken(null);
      setUser(null);
      setPage('home');
      setAuthNotice(
        lang === 'ar'
          ? 'انتهت صلاحية جلستك أو تم تحديث الخادم. يرجى تسجيل الدخول مرة أخرى.'
          : 'Your session expired or the server restarted. Please sign in again.'
      );
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, [lang, syncFirebaseUser]);

  useEffect(() => {
    const unsubCfg = subscribeToAppConfig((cloudCfg) => {
      setSiteConfig((prev) => ({ ...prev, ...cloudCfg }));
    });
    return () => unsubCfg();
  }, []);

  useEffect(() => {
    if (!user?.id) return;
    const unsubUser = subscribeToUserProfile(user.id, (fsProfile) => {
      const nextXpRaw = Math.max(1, Number(fsProfile.xp) || 1);
      const nextLevelRaw = Math.max(1, Number(fsProfile.level) || 1);
      const nextXp = Math.max(nextXpRaw, nextLevelRaw > 1 ? (nextLevelRaw - 1) * 100 : 1);
      const nextLevel = Math.max(nextLevelRaw, Math.floor(nextXp / 100) + 1);
      const nextPoints = Math.max(0, Math.floor(Number(fsProfile.points) || 0));
      const nextPlan: 'free' | 'premium' | 'pro' =
        fsProfile.plan === 'pro' ? 'pro' : fsProfile.plan === 'premium' ? 'premium' : 'free';
      let statsChanged = false;
      setUser((prev) => {
        if (!prev || prev.id !== fsProfile.uid) return prev;
        if (
          prev.xp === nextXp &&
          prev.level === nextLevel &&
          prev.points === nextPoints &&
          prev.plan === nextPlan &&
          (prev.planUntil ?? null) === (fsProfile.planUntil ?? null) &&
          (prev.displayName || '') === (fsProfile.displayName || prev.displayName || '') &&
          (prev.avatarUrl || '') === (fsProfile.avatarUrl || prev.avatarUrl || '') &&
          (prev.avatarFrame || '') === (fsProfile.avatarFrame !== undefined ? fsProfile.avatarFrame : (prev.avatarFrame || '')) &&
          (prev.bannerUrl || '') === (fsProfile.bannerUrl !== undefined ? fsProfile.bannerUrl : (prev.bannerUrl || '')) &&
          (prev.bannerStyle || '') === (fsProfile.bannerStyle !== undefined ? fsProfile.bannerStyle : (prev.bannerStyle || '')) &&
          (prev.bio || '') === (fsProfile.bio || prev.bio || '') &&
          (prev.nameColor || '') === (fsProfile.nameColor || prev.nameColor || '') &&
          (prev.badge || '') === (fsProfile.badge ?? prev.badge ?? '')
        ) {
          return prev;
        }
        if (
          prev.xp !== nextXp ||
          prev.level !== nextLevel ||
          prev.points !== nextPoints ||
          prev.plan !== nextPlan
        ) {
          statsChanged = true;
        }
        return {
          ...prev,
          xp: nextXp,
          level: nextLevel,
          points: nextPoints,
          plan: nextPlan,
          planUntil: fsProfile.planUntil !== undefined ? fsProfile.planUntil : prev.planUntil,
          displayName: fsProfile.displayName ?? prev.displayName,
          avatarUrl: fsProfile.avatarUrl || prev.avatarUrl,
          avatarFrame: fsProfile.avatarFrame !== undefined ? fsProfile.avatarFrame : prev.avatarFrame,
          bannerUrl: fsProfile.bannerUrl !== undefined ? fsProfile.bannerUrl : prev.bannerUrl,
          bannerStyle: fsProfile.bannerStyle !== undefined ? fsProfile.bannerStyle : prev.bannerStyle,
          bio: fsProfile.bio ?? prev.bio,
          nameColor: fsProfile.nameColor || prev.nameColor,
          badge: fsProfile.badge ?? prev.badge,
        };
      });
      if (statsChanged) {
        void apiRequest('/api/auth/sync-stats', { method: 'POST' }).catch(() => {});
      }
    });
    return () => unsubUser();
  }, [user?.id]);

  useEffect(() => {
    const sellerId = user?.id;
    if (!sellerId) return;
    let active = true;

    const processPayoutIds = async (ids: string[]) => {
      const freshIds = ids.filter((id) => !claimingPayoutIdsRef.current.has(id));
      if (freshIds.length === 0) return;
      freshIds.forEach((id) => claimingPayoutIdsRef.current.add(id));
      try {
        const res = await claimPendingSalePayoutsForSeller(sellerId, freshIds);
        if (!active || res.claimedCount <= 0) return;
        setUser((prev) => {
          if (!prev || prev.id !== sellerId) return prev;
          return {
            ...prev,
            points: res.newPoints !== undefined ? res.newPoints : prev.points + res.claimedPoints,
            xp: res.newXp !== undefined ? res.newXp : prev.xp + res.claimedXp,
            level: res.newLevel !== undefined ? res.newLevel : prev.level,
          };
        });
        void apiRequest('/api/auth/sync-stats', { method: 'POST' }).catch(() => {});
        const fbUser = auth.currentUser;
        if (fbUser && fbUser.uid === sellerId) {
          void loadUnreadNotificationsCountFromFirestore(sellerId, isOwnerEmail(fbUser.email)).then(
            (cloudUnread) => {
              if (active) setUnreadNotifs((prev) => Math.max(prev, cloudUnread));
            }
          );
        }
      } finally {
        freshIds.forEach((id) => claimingPayoutIdsRef.current.delete(id));
      }
    };

    const unsubPayouts = subscribeToPendingSalePayouts(sellerId, (pendingIds) => {
      void processPayoutIds(pendingIds);
    });

    return () => {
      active = false;
      unsubPayouts();
    };
  }, [user?.id]);

  useEffect(() => {
    if (user?.id) {
      void refreshTotalMembers();
    }
  }, [user?.id, refreshTotalMembers]);

  useEffect(() => {
    if (!user?.id || page === 'messages') return;
    const unsub = subscribeUnreadChatCount(user.id, (count) => {
      setUnreadMsgs(count);
    });
    return () => unsub();
  }, [user?.id, page]);

  useEffect(() => {
    if (user?.id) {
      void loadDrops();
    }
  }, [user?.id, loadDrops]);

  const openUserProfile = (uid: string) => {
    setProfileReturnPage(page === 'profile' ? profileReturnPage : page);
    setProfileUserId(uid);
    setPage('profile');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const openEarnPoints = useCallback((reason?: string) => {
    setEarnNotice(reason || null);
    setPage('wheel');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const navigate = (next: AppPage) => {
    if (next !== 'wheel') setEarnNotice(null);
    setPage(next);
    if (next === 'home' || next === 'browse') void loadDrops();
    if (next === 'profile') setProfileUserId(null);
    if (next === 'notifications') setUnreadNotifs(0);
    if (next === 'messages') setUnreadMsgs(0);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleLogout = async () => {
    await Promise.all([
      signOut(auth).catch(() => {}),
      apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => {}),
    ]);
    setPendingVerifyUser(null);
    setAuthToken(null);
    setUser(null);
    setPage('home');
  };

  const handleInstallApp = async () => {
    if (!installPrompt) return;
    try {
      await installPrompt.prompt();
      await installPrompt.userChoice;
    } catch {
      // ignore dismissed prompt
    } finally {
      setInstallPrompt(null);
    }
  };

  if (booting) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#070E19] text-[#14C8A5]">
        <div className="relative flex h-20 w-20 items-center justify-center">
          <div className="absolute inset-0 animate-spin rounded-full border-2 border-[#14C8A5]/25 border-t-[#14C8A5]" />
          <img
            src="/logo.png"
            alt="Steam Family"
            className="h-14 w-14 rounded-2xl bg-black object-cover ring-1 ring-white/20"
          />
        </div>
        <p className="font-display text-sm font-extrabold tracking-wide text-white">
          Steam <span className="text-[#14C8A5]">Family</span>
        </p>
      </div>
    );
  }

  // First screen MUST be Login / Register / Email Verification until verified
  if (!user) {
    return (
      <LoginPage
        lang={lang}
        dark={dark}
        notice={authNotice}
        pendingVerifyUser={pendingVerifyUser}
        totalMembers={totalMembers}
        onToggleLang={() => setLang((l) => (l === 'en' ? 'ar' : 'en'))}
        onToggleTheme={() => setDark((d) => !d)}
        onEmailVerified={async (fbUser) => {
          setAuthNotice(null);
          await syncFirebaseUser(fbUser);
          setPage(initialUrlPage);
          void refreshTotalMembers();
        }}
        onAuthenticated={(u, isNewAccount) => {
          setAuthNotice(null);
          setPendingVerifyUser(null);
          setUser(u);
          if (isNewAccount) {
            try {
              window.localStorage.setItem(`sd_onboarding_pending_${u.id}`, '1');
              window.localStorage.removeItem(`sd_onboarding_done_${u.id}`);
            } catch {
              // ignore storage errors
            }
            setShowOnboarding(true);
          }
          setPage(initialUrlPage);
          void refreshTotalMembers();
        }}
      />
    );
  }

  return (
    <div
      className={`relative flex min-h-dvh w-full max-w-full flex-col overflow-x-clip text-slate-900 dark:text-slate-100 ${
        dark ? 'bg-[#080D16]' : 'bg-[#F4F7FB]'
      }`}
    >
      {dark && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
        >
          <div
            className="absolute -top-44 left-[18%] h-[420px] w-[580px] -translate-x-1/2 rounded-full"
            style={{ background: 'radial-gradient(circle, rgba(20, 200, 165, 0.085) 0%, transparent 68%)' }}
          />
          <div
            className="absolute -top-28 right-[6%] h-[380px] w-[520px] rounded-full"
            style={{ background: 'radial-gradient(circle, rgba(139, 92, 246, 0.095) 0%, transparent 68%)' }}
          />
        </div>
      )}
      <div className="relative z-10 flex min-h-dvh w-full max-w-full flex-col overflow-x-clip">
      {page !== 'messages' && (
      <TopBar
        page={page}
        lang={lang}
        dark={dark}
        user={user}
        unreadNotifs={unreadNotifs}
        unreadMsgs={unreadMsgs}
        canInstall={Boolean(installPrompt)}
        onInstallApp={handleInstallApp}
        onNavigate={navigate}
        onToggleLang={() => setLang((l) => (l === 'en' ? 'ar' : 'en'))}
        onToggleTheme={() => setDark((d) => !d)}
        onLogout={handleLogout}
      />
      )}

      {page !== 'admin' && page !== 'owner-codes' && page !== 'messages' && <BannerAd lang={lang} />}

      <main key={page} className="sd-page-enter min-w-0 flex-1">
        <Suspense
          fallback={
            <div className="flex min-h-[55vh] items-center justify-center">
              <div className="h-9 w-9 animate-spin rounded-full border-2 border-[#14C8A5]/25 border-t-[#14C8A5]" />
            </div>
          }
        >
        {(page === 'home' || page === 'browse') && (
          <HomePage
            mode={page === 'browse' ? 'browse' : 'home'}
            initialQuery={initialSearchQuery}
            user={user}
            drops={drops}
            lang={lang}
            totalMembers={totalMembers}
            loading={dropsLoading}
            announcement={siteConfig.announcement}
            announcementImageUrl={siteConfig.announcementImageUrl}
            maintenanceMode={siteConfig.maintenanceMode}
            promoConfig={siteConfig}
            onOpenDrop={(id) => {
              setSelectedDropId(id);
              navigate('detail');
            }}
            onOpenProfile={openUserProfile}
            onToggleLike={handleToggleDropLike}
            onNavigate={navigate}
          />
        )}

        {page === 'detail' && selectedDropId && (
          <DropDetailPage
            dropId={selectedDropId}
            lang={lang}
            user={user}
            onBack={() => navigate('home')}
            onUserUpdated={handleUserUpdated}
            onDropLikeSynced={handleDropLikeSynced}
            onDropViewSynced={handleDropViewSynced}
            onMessagePublisher={(name, uid) => {
              setMessageRecipient(name);
              setMessageRecipientUid(uid || null);
              setOpenDirectChat(true);
              navigate('messages');
            }}
            onOpenProfile={openUserProfile}
            onOpenPremium={() => navigate('premium')}
            onOpenEarnPoints={openEarnPoints}
            onDeleted={() => {
              void loadDrops(true);
              navigate('home');
            }}
          />
        )}

        {page === 'submit' && (
          <SubmitAccountPage
            lang={lang}
            onBack={() => navigate('home')}
            onPublished={(drop, updatedUser) => {
              handleUserUpdated(updatedUser);
              setDrops((prev) => [drop, ...prev]);
              setSelectedDropId(drop.id);
              navigate('detail');
            }}
          />
        )}

        {page === 'leaderboard' && (
          <LeaderboardPage
            lang={lang}
            currentUser={user}
            onOpenProfile={openUserProfile}
          />
        )}
        {page === 'giveaways' && (
          <GiveawaysPage lang={lang} onNavigate={navigate} />
        )}
        {page === 'store' && (
          <StorePage
            lang={lang}
            user={user}
            onUserUpdated={handleUserUpdated}
            onOpenWheel={openEarnPoints}
            onNavigate={navigate}
          />
        )}
        {page === 'wheel' && (
          <LuckyWheelPage
            lang={lang}
            user={user}
            notice={earnNotice}
            onClearNotice={() => setEarnNotice(null)}
            onUserUpdated={handleUserUpdated}
          />
        )}
        {page === 'premium' && (
          <PremiumPage
            lang={lang}
            user={user}
            onUserUpdated={handleUserUpdated}
            onOpenProfile={() => navigate('profile')}
            onOpenOwnerCodes={() => navigate('owner-codes')}
            onOpenEarnPoints={openEarnPoints}
            onMentionAdminInGroup={() => {
              setOpenDirectChat(false);
              setMessageRecipientUid(null);
              setMentionAdminInGroup(true);
              navigate('messages');
            }}
          />
        )}
        {page === 'invite' && (
          <InviteEarnPage
            lang={lang}
            user={user}
            onBack={() => navigate('home')}
            onUserUpdated={handleUserUpdated}
          />
        )}
        {page === 'owner-codes' && isOwnerEmail(user.email) && (
          <OwnerCodesPage lang={lang} />
        )}
        {page === 'admin' && isOwnerEmail(user.email) && (
          <AdminPanelPage
            lang={lang}
            user={user}
            onBack={() => navigate('home')}
            onOpenOwnerCodes={() => navigate('owner-codes')}
            onConfigUpdated={(cfg) => setSiteConfig(cfg)}
            onDropsChanged={() => void loadDrops(true)}
            onUserUpdated={setUser}
          />
        )}
        {page === 'profile' && (
          <ProfilePage
            lang={lang}
            user={user}
            targetUserId={profileUserId}
            onBack={() => navigate(profileReturnPage)}
            onEditProfile={() => navigate('edit-profile')}
            onLogout={handleLogout}
            onOpenDrop={(drop) => {
              setSelectedDropId(drop.id);
              navigate('detail');
            }}
            onMessageUser={(name, uid) => {
              setMessageRecipient(name);
              setMessageRecipientUid(uid);
              setOpenDirectChat(true);
              navigate('messages');
            }}
          />
        )}
        {page === 'edit-profile' && (
          <EditProfilePage
            lang={lang}
            user={user}
            onBack={() => navigate('profile')}
            onUserUpdated={handleUserUpdated}
            onOpenPremium={() => navigate('premium')}
          />
        )}
        {page === 'messages' && (
          <MessagesPage
            user={user}
            lang={lang}
            initialRecipient={messageRecipient}
            initialRecipientUid={messageRecipientUid}
            defaultTab={openDirectChat ? 'direct' : 'group'}
            mentionAdminOnOpen={mentionAdminInGroup}
            onMentionAdminConsumed={() => setMentionAdminInGroup(false)}
            onTabReset={() => {
              setOpenDirectChat(false);
              setMessageRecipientUid(null);
            }}
            onBack={() => navigate('home')}
            onOpenProfile={openUserProfile}
            onUnreadCountChange={(count) => setUnreadMsgs(count)}
          />
        )}
        {page === 'notifications' && (
          <NotificationsPage
            lang={lang}
            user={user}
            onOpenProfile={openUserProfile}
            onOpenDrop={(id) => {
              setSelectedDropId(id);
              navigate('detail');
            }}
            onUnreadCleared={() => setUnreadNotifs(0)}
          />
        )}
        </Suspense>
      </main>

      {page !== 'admin' && page !== 'owner-codes' && page !== 'messages' && <BannerAd lang={lang} />}
      {page !== 'admin' && page !== 'owner-codes' && page !== 'messages' && <FaqSection lang={lang} />}
      {page !== 'admin' && page !== 'owner-codes' && page !== 'messages' && <NativeBannerAd lang={lang} />}
      {page !== 'messages' && <Footer onNavigate={navigate} />}
      {page !== 'messages' && <BottomNav page={page} lang={lang} unreadMsgs={unreadMsgs} onNavigate={navigate} />}
      {showOnboarding && (
        <WelcomeOnboardingModal
          lang={lang}
          user={user}
          onComplete={(updatedUser, notice) => {
            try {
              window.localStorage.removeItem(`sd_onboarding_pending_${user.id}`);
              window.localStorage.setItem(`sd_onboarding_done_${user.id}`, '1');
            } catch {
              // ignore storage errors
            }
            setShowOnboarding(false);
            handleUserUpdated(updatedUser);
            if (notice) setEarnNotice(notice);
          }}
        />
      )}
      </div>
    </div>
  );
}
