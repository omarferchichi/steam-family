import { initializeApp } from 'firebase/app';
import {
  initializeAuth,
  getAuth,
  browserLocalPersistence,
  browserSessionPersistence,
  inMemoryPersistence,
  browserPopupRedirectResolver,
  setPersistence,
  type Auth,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  orderBy,
  limit,
  getDocFromServer,
  onSnapshot,
  writeBatch,
  runTransaction,
  serverTimestamp,
  getCountFromServer,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  DropItem,
  GroupMessage,
  Lang,
  NotificationItem,
  NotificationType,
  ReferralPayoutItem,
  ReferralPayoutStatus,
  ReferralQualificationStatus,
  ReferralRecordItem,
} from '../types/steamdrop';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

function createAppAuth(): Auth {
  try {
    return initializeAuth(app, {
      persistence: [
        browserLocalPersistence,
        browserSessionPersistence,
        inMemoryPersistence,
      ],
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    const existing = getAuth(app);
    void setPersistence(existing, browserLocalPersistence).catch(() =>
      setPersistence(existing, inMemoryPersistence).catch(() => {})
    );
    return existing;
  }
}

export const auth = createAppAuth();

export async function runAuthWithRecovery<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err || '');
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code: unknown }).code)
        : '';
    if (
      code === 'auth/internal-error' ||
      code === 'auth/operation-not-supported-in-this-environment' ||
      msg.includes('DB_TIMEOUT') ||
      msg.toLowerCase().includes('indexeddb')
    ) {
      await setPersistence(auth, browserSessionPersistence).catch(() =>
        setPersistence(auth, inMemoryPersistence).catch(() => {})
      );
      try {
        return await fn();
      } catch (retryErr) {
        const retryMsg = retryErr instanceof Error ? retryErr.message : String(retryErr || '');
        const retryCode =
          typeof retryErr === 'object' && retryErr !== null && 'code' in retryErr
            ? String((retryErr as { code: unknown }).code)
            : '';
        if (
          retryCode === 'auth/internal-error' ||
          retryMsg.includes('DB_TIMEOUT') ||
          retryMsg.toLowerCase().includes('indexeddb')
        ) {
          await setPersistence(auth, inMemoryPersistence).catch(() => {});
          return await fn();
        }
        throw retryErr;
      }
    }
    throw err;
  }
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export interface FirestoreUserProfile {
  uid: string;
  email: string;
  username: string;
  usernameLower: string;
  displayName?: string;
  avatarUrl?: string;
  avatarFrame?: string;
  bannerUrl?: string;
  bannerStyle?: string;
  bio?: string;
  nameColor?: string;
  badge?: string;
  plan: 'free' | 'premium' | 'pro';
  planUntil?: string | null;
  role: 'user' | 'mod' | 'admin';
  xp: number;
  level: number;
  points: number;
  unlocksToday: number;
  uploadsCount?: number;
  totalLikes?: number;
  disabled: boolean;
}

export const USERNAME_REGEX = /^[A-Za-z0-9._-]{3,24}$/;

export function normalizeUsername(raw: string): string {
  return raw.trim().slice(0, 24);
}

export function isValidUsernameFormat(raw: string): boolean {
  return USERNAME_REGEX.test(raw.trim());
}

export async function resolveEmailForIdentifier(identifier: string): Promise<string | null> {
  const trimmed = identifier.trim();
  if (!trimmed) return null;
  if (trimmed.includes('@')) {
    return trimmed.toLowerCase();
  }
  const usernameLower = trimmed.toLowerCase();
  if (!/^[a-z0-9._-]{3,24}$/.test(usernameLower)) {
    return null;
  }
  const path = `usernames/${usernameLower}`;
  try {
    const snap = await getDoc(doc(db, 'usernames', usernameLower));
    if (!snap.exists()) return null;
    const data = snap.data() as { email?: unknown };
    return typeof data.email === 'string' && data.email.includes('@')
      ? data.email.toLowerCase()
      : null;
  } catch (error) {
    const raw = error instanceof Error ? error.message.toLowerCase() : '';
    if (raw.includes('offline') || raw.includes('unavailable')) {
      return null;
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function isUsernameTakenInFirestore(username: string): Promise<boolean> {
  const usernameLower = username.trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,24}$/.test(usernameLower)) return false;
  const path = `usernames/${usernameLower}`;
  try {
    const snap = await getDoc(doc(db, 'usernames', usernameLower));
    return snap.exists();
  } catch (error) {
    const raw = error instanceof Error ? error.message.toLowerCase() : '';
    if (raw.includes('offline') || raw.includes('unavailable')) {
      return false;
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createFirebaseUserRecords(
  fbUser: FirebaseUser,
  rawUsername: string,
  extra?: {
    displayName?: string;
    avatarUrl?: string;
    bio?: string;
  }
): Promise<void> {
  const username = normalizeUsername(rawUsername);
  const usernameLower = username.toLowerCase();
  const email = (fbUser.email || '').trim().toLowerCase();
  if (!fbUser.uid || !email || !USERNAME_REGEX.test(username)) {
    throw new Error('Invalid account data for profile creation.');
  }

  const displayName = (extra?.displayName || '').trim().slice(0, 32);
  const avatarUrl = (extra?.avatarUrl || '').trim().slice(0, 700000);
  const bio = (extra?.bio || '').trim().slice(0, 240);

  const batch = writeBatch(db);
  batch.set(doc(db, 'users', fbUser.uid), {
    uid: fbUser.uid,
    email,
    username,
    usernameLower,
    displayName,
    avatarUrl,
    avatarFrame: '',
    bannerUrl: '',
    bannerStyle: '',
    bio,
    nameColor: '#E2E8F0',
    badge: '',
    plan: 'free',
    planUntil: null,
    role: 'user',
    xp: 1,
    level: 1,
    points: 0,
    unlocksToday: 0,
    disabled: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'publicProfiles', fbUser.uid), {
    uid: fbUser.uid,
    username,
    displayName,
    avatarUrl,
    avatarFrame: '',
    bannerUrl: '',
    bannerStyle: '',
    bio,
    nameColor: '#E2E8F0',
    badge: '',
    xp: 1,
    level: 1,
    plan: 'free',
    role: 'user',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'usernames', usernameLower), {
    uid: fbUser.uid,
    email,
    username,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${fbUser.uid}`);
  }
}

export async function loadFirestoreUserProfile(uid: string): Promise<FirestoreUserProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    return snap.data() as FirestoreUserProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function syncProfileFieldsToFirestore(
  uid: string,
  updates: {
    username?: string;
    previousUsername?: string;
    displayName?: string;
    avatarUrl?: string;
    avatarFrame?: string;
    bannerUrl?: string;
    bannerStyle?: string;
    bio?: string;
    nameColor?: string;
    badge?: string;
  }
): Promise<boolean> {
  const fbUser = auth.currentUser;
  if (!fbUser || fbUser.uid !== uid || !fbUser.emailVerified) {
    return false;
  }
  const userPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
  const publicPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };

  const batch = writeBatch(db);

  if (typeof updates.username === 'string' && USERNAME_REGEX.test(updates.username.trim())) {
    const clean = updates.username.trim();
    const nextLower = clean.toLowerCase();
    userPatch.username = clean;
    userPatch.usernameLower = nextLower;
    publicPatch.username = clean;

    const prevLower = updates.previousUsername?.trim().toLowerCase();
    if (prevLower && prevLower !== nextLower && fbUser.email) {
      batch.delete(doc(db, 'usernames', prevLower));
      batch.set(doc(db, 'usernames', nextLower), {
        uid,
        email: fbUser.email.trim().toLowerCase(),
        username: clean,
        createdAt: serverTimestamp(),
      });
    }
  }
  if (typeof updates.displayName === 'string') {
    const clean = updates.displayName.trim().slice(0, 32);
    userPatch.displayName = clean;
    publicPatch.displayName = clean;
  }
  if (typeof updates.avatarUrl === 'string') {
    const clean = updates.avatarUrl.trim().slice(0, 700000);
    userPatch.avatarUrl = clean;
    publicPatch.avatarUrl = clean;
  }
  if (typeof updates.avatarFrame === 'string') {
    const clean = updates.avatarFrame.trim().slice(0, 700000);
    userPatch.avatarFrame = clean;
    publicPatch.avatarFrame = clean;
  }
  if (typeof updates.bannerUrl === 'string') {
    const clean = updates.bannerUrl.trim().slice(0, 700000);
    userPatch.bannerUrl = clean;
    publicPatch.bannerUrl = clean;
  }
  if (typeof updates.bannerStyle === 'string') {
    const clean = updates.bannerStyle.trim().slice(0, 32);
    userPatch.bannerStyle = clean;
    publicPatch.bannerStyle = clean;
  }
  if (typeof updates.bio === 'string') {
    const clean = updates.bio.trim().slice(0, 240);
    userPatch.bio = clean;
    publicPatch.bio = clean;
  }
  if (typeof updates.nameColor === 'string') {
    const clean = updates.nameColor.trim().slice(0, 32);
    userPatch.nameColor = clean;
    publicPatch.nameColor = clean;
  }
  if (typeof updates.badge === 'string') {
    const clean = updates.badge.trim().slice(0, 24);
    userPatch.badge = clean;
    publicPatch.badge = clean;
  }

  batch.update(doc(db, 'users', uid), userPatch);
  batch.update(doc(db, 'publicProfiles', uid), publicPatch);
  try {
    await batch.commit();
    invalidatePublicProfilesCache();
    invalidateDropsCache();
    return true;
  } catch (err) {
    console.warn('Firestore profile mirror warning:', err);
    return false;
  }
}

export async function ensureUserDocsExistInFirestore(
  fbUser: FirebaseUser,
  preferredUsername?: string
): Promise<boolean> {
  if (!fbUser?.uid || !fbUser.email) return false;
  try {
    const existing = await getDoc(doc(db, 'users', fbUser.uid)).catch(() => null);
    if (existing?.exists()) return true;
    const rawPref = (preferredUsername || fbUser.displayName || fbUser.email.split('@')[0] || 'player')
      .replace(/[^A-Za-z0-9._-]/g, '')
      .slice(0, 18);
    let candidate = rawPref.length >= 3 ? rawPref : `player_${fbUser.uid.slice(0, 4)}`;
    const taken = await isUsernameTakenInFirestore(candidate).catch(() => false);
    if (taken) {
      const suffix = fbUser.uid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toLowerCase() || 'sd01';
      candidate = `${candidate.slice(0, 19)}_${suffix}`;
    }
    await createFirebaseUserRecords(fbUser, candidate, {
      displayName: (fbUser.displayName || '').trim().slice(0, 32),
      avatarUrl: (fbUser.photoURL || '').trim().slice(0, 700000),
    });
    return true;
  } catch (err) {
    console.warn('ensureUserDocsExistInFirestore warning:', err);
    return false;
  }
}

export async function ensureGoogleUserRecords(fbUser: FirebaseUser): Promise<boolean> {
  const existing = await loadFirestoreUserProfile(fbUser.uid);
  if (existing) return false;

  const emailPrefix = (fbUser.email || 'user')
    .split('@')[0]
    .replace(/[^A-Za-z0-9._-]/g, '')
    .slice(0, 18);
  const rawBase = (fbUser.displayName || '')
    .replace(/[^A-Za-z0-9._-]/g, '')
    .slice(0, 18);
  let candidate = rawBase.length >= 3 ? rawBase : emailPrefix.length >= 3 ? emailPrefix : 'player';

  const taken = await isUsernameTakenInFirestore(candidate).catch(() => false);
  if (taken) {
    const suffix = fbUser.uid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toLowerCase() || 'sd01';
    candidate = `${candidate.slice(0, 19)}_${suffix}`;
  }

  await createFirebaseUserRecords(fbUser, candidate, {
    displayName: (fbUser.displayName || '').trim().slice(0, 32),
    avatarUrl: (fbUser.photoURL || '').trim().slice(0, 700000),
  });
  return true;
}

export function mapFirebaseAuthError(error: unknown, lang: Lang): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  const ar = lang === 'ar';

  let rawMessage = error instanceof Error ? error.message : String(error || '');
  if (rawMessage.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(rawMessage) as { error?: unknown };
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        rawMessage = parsed.error;
      }
    } catch {
      // Keep original message if not valid JSON
    }
  }
  const lower = rawMessage.toLowerCase();

  switch (code) {
    case 'auth/email-already-in-use':
      return ar
        ? 'هذا البريد الإلكتروني مسجل مسبقاً. جرّب تسجيل الدخول.'
        : 'An account with this email already exists. Try signing in.';
    case 'auth/invalid-email':
      return ar ? 'البريد الإلكتروني غير صالح.' : 'Please enter a valid email address.';
    case 'auth/weak-password':
      return ar
        ? 'كلمة المرور ضعيفة جداً (يجب أن تكون 6 أحرف على الأقل).'
        : 'Password must be at least 6 characters.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return ar
        ? 'بيانات الدخول غير صحيحة. تأكد من البريد أو اسم المستخدم وكلمة المرور.'
        : 'Invalid credentials. Please check your email/username and password.';
    case 'auth/too-many-requests':
      return ar
        ? 'محاولات كثيرة جداً. انتظر قليلاً ثم حاول مرة أخرى.'
        : 'Too many attempts. Please wait a moment and try again.';
    case 'auth/operation-not-allowed':
      return ar
        ? 'تسجيل الدخول بالبريد الإلكتروني غير مفعّل بعد في Firebase Console (Authentication → Sign-in method → Email/Password).'
        : 'Email/Password sign-in is not enabled yet in Firebase Console (Authentication → Sign-in method → Email/Password).';
    case 'auth/unauthorized-domain': {
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      const hostNote = host ? ` (${host})` : '';
      return ar
        ? `النطاق${hostNote} غير مضاف في Authorized domains داخل Firebase Console (المشروع: ${firebaseConfig.projectId}). أضفه بدون https:// ثم حدّث الصفحة، أو استخدم تسجيل الدخول بالبريد الإلكتروني وكلمة المرور.`
        : `Domain${hostNote} is not in Firebase Authorized domains (project: ${firebaseConfig.projectId}). Add it without https:// and reload, or sign in with Email & Password.`;
    }
    case 'auth/popup-closed-by-user':
      return ar ? 'تم إغلاق نافذة تسجيل الدخول بـ Google قبل الإكمال.' : 'Google sign-in popup was closed before completing.';
    case 'auth/cancelled-popup-request':
      return ar
        ? 'تم إلغاء نافذة تسجيل الدخول السابقة. حاول مجدداً.'
        : 'Previous sign-in popup was cancelled. Please try again.';
    case 'auth/popup-blocked':
      return ar
        ? 'المتصفح منع نافذة Google المنبثقة. اسمح بالنوافذ المنبثقة أو استخدم البريد الإلكتروني.'
        : 'Popup was blocked by your browser. Allow popups or use email sign-in.';
    case 'auth/operation-not-supported-in-this-environment':
      return ar
        ? 'المتصفح أو الإطار الحالي يمنع هذه الطريقة. جرّب تسجيل الدخول بالبريد الإلكتروني وكلمة المرور.'
        : 'This browser environment blocks popup storage. Please sign in using Email & Password.';
    case 'auth/network-request-failed':
      return ar
        ? 'تعذر الاتصال بالشبكة. تأكد من الإنترنت وحاول مجدداً.'
        : 'Network error. Please check your connection and try again.';
    case 'auth/internal-error':
      return ar
        ? 'حدث تعثّر مؤقت في تخزين المتصفح. حدّث الصفحة أو أعد المحاولة الآن.'
        : 'Temporary browser storage timeout occurred. Please retry or refresh the page.';
    default:
      if (lower.includes('db_timeout') || lower.includes('indexeddb')) {
        return ar
          ? 'انتهت مهلة تخزين المتصفح. أعد المحاولة الآن أو حدّث الصفحة.'
          : 'Browser storage timed out. Please try again or refresh the page.';
      }
      if (lower.includes('offline') || lower.includes('unavailable')) {
        return ar
          ? 'تعذر الوصول إلى الخدمة مؤقتاً. تحقّق من الاتصال بالإنترنت وحاول مرة أخرى.'
          : 'Service is temporarily unreachable. Check your connection and try again.';
      }
      if (lower.includes('missing or insufficient permissions') || lower.includes('permission-denied')) {
        return ar
          ? 'لا توجد صلاحية لإتمام العملية. تأكد من تأكيد بريدك الإلكتروني.'
          : 'Permission denied. Please make sure your email is verified and try again.';
      }
      return rawMessage || (ar ? 'فشل تسجيل الدخول.' : 'Authentication failed.');
  }
}

export const OWNER_EMAIL = 'omar56417943@gmail.com';
export const CO_OWNER_EMAIL = 'mouhebmouheb121@gmail.com';
export const ADMIN_EMAILS = [OWNER_EMAIL, CO_OWNER_EMAIL];

export function isOwnerEmail(email?: string | null): boolean {
  if (typeof email !== 'string') return false;
  return ADMIN_EMAILS.includes(email.trim().toLowerCase());
}

export interface CloudAppConfig {
  dailyFreeUnlockLimit: number;
  autoDisableReportThreshold: number;
  telegramHandle: string;
  telegramUrl?: string;
  announcement?: string;
  announcementImageUrl?: string;
  maintenanceMode?: boolean;
  promoEnabled?: boolean;
  promoShowPopup?: boolean;
  promoTitle?: string;
  promoAuthor?: string;
  promoPoints?: number;
  promoUrl?: string;
  promoCode?: string;
  promoTelegram?: string;
  promoBody?: string;
}

export interface CloudStoreProduct {
  id: string;
  title: string;
  category?: string;
  pricePoints: number;
  inStock: boolean;
  stockCount: number;
  rating?: number;
  gradient?: string;
  tag?: string;
  description?: string;
  imageUrl?: string;
}

export interface CloudGiveaway {
  id: string;
  title: string;
  description?: string;
  prize: string;
  status: 'active' | 'ended';
  maxEntries: number;
  endsAt?: string;
  taskLabel?: string;
  taskUrl?: string;
  winner?: string | null;
  imageUrl?: string;
}

const VALID_DOC_ID = /^[a-zA-Z0-9_-]{1,128}$/;

function sanitizeHttpUrl(raw: unknown, fallback = ''): string {
  const s = String(raw ?? '').trim().slice(0, 300);
  if (!s) return fallback;
  if (s.startsWith('https://') || s.startsWith('http://')) return s;
  return fallback;
}

function parseCloudAppConfig(d: Record<string, unknown>): CloudAppConfig {
  const parsedPromoPoints = Number(d.promoPoints);
  return {
    dailyFreeUnlockLimit: Number(d.dailyFreeUnlockLimit) || 5,
    autoDisableReportThreshold: Number(d.autoDisableReportThreshold) || 3,
    telegramHandle: typeof d.telegramHandle === 'string' ? d.telegramHandle : '@omarr_rr1',
    telegramUrl: typeof d.telegramUrl === 'string' ? d.telegramUrl : 'https://t.me/omarr_rr1',
    announcement: typeof d.announcement === 'string' ? d.announcement : '',
    announcementImageUrl: typeof d.announcementImageUrl === 'string' ? d.announcementImageUrl : '',
    maintenanceMode: Boolean(d.maintenanceMode),
    promoEnabled: d.promoEnabled !== false,
    promoShowPopup: d.promoShowPopup !== false,
    promoTitle: typeof d.promoTitle === 'string' ? d.promoTitle : '',
    promoAuthor: typeof d.promoAuthor === 'string' ? d.promoAuthor : '',
    promoPoints: Number.isFinite(parsedPromoPoints) && parsedPromoPoints >= 0 ? Math.floor(parsedPromoPoints) : undefined,
    promoUrl: typeof d.promoUrl === 'string' ? d.promoUrl : '',
    promoCode: typeof d.promoCode === 'string' ? d.promoCode : '',
    promoTelegram: typeof d.promoTelegram === 'string' ? d.promoTelegram : '',
    promoBody: typeof d.promoBody === 'string' ? d.promoBody : '',
  };
}

export async function saveConfigToFirestore(cfg: CloudAppConfig): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !isOwnerEmail(fbUser.email)) return;
  const payload: Record<string, unknown> = {
    dailyFreeUnlockLimit: Math.max(1, Math.min(1000, Math.floor(Number(cfg.dailyFreeUnlockLimit) || 5))),
    autoDisableReportThreshold: Math.max(1, Math.min(100, Math.floor(Number(cfg.autoDisableReportThreshold) || 3))),
    telegramHandle: String(cfg.telegramHandle || '@omarr_rr1').trim().slice(0, 64) || '@omarr_rr1',
    telegramUrl: sanitizeHttpUrl(cfg.telegramUrl, 'https://t.me/omarr_rr1').slice(0, 200),
    announcement: String(cfg.announcement || '').trim().slice(0, 300),
    announcementImageUrl: String(cfg.announcementImageUrl || '').trim().slice(0, 700000),
    maintenanceMode: Boolean(cfg.maintenanceMode),
    promoEnabled: cfg.promoEnabled !== false,
    promoShowPopup: cfg.promoShowPopup !== false,
    promoTitle: String(cfg.promoTitle || '').trim().slice(0, 120),
    promoAuthor: String(cfg.promoAuthor || '').trim().slice(0, 40),
    promoPoints: Math.max(0, Math.min(100000, Math.floor(Number(cfg.promoPoints ?? 500) || 0))),
    promoUrl: sanitizeHttpUrl(cfg.promoUrl, '').slice(0, 300),
    promoCode: String(cfg.promoCode || '').trim().slice(0, 64),
    promoTelegram: String(cfg.promoTelegram || '').trim().slice(0, 120),
    promoBody: String(cfg.promoBody || '').trim().slice(0, 1200),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'config', 'app'), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'config/app');
  }
}

export async function loadConfigFromFirestore(): Promise<CloudAppConfig | null> {
  try {
    const snap = await getDoc(doc(db, 'config', 'app'));
    if (!snap.exists()) return null;
    return parseCloudAppConfig(snap.data() as Record<string, unknown>);
  } catch {
    return null;
  }
}

function buildFirestoreDropPayload(
  drop: DropItem,
  publisherId: string,
  createdAtVal: unknown,
  likesCount = 0,
  viewsCount = 0
): Record<string, unknown> {
  const games = Array.isArray(drop.games)
    ? drop.games.map((g) => String(g).trim().slice(0, 80)).filter(Boolean).slice(0, 40)
    : [];

  let title = String(drop.title || 'Steam Drop').trim().slice(0, 100);
  if (title.length < 3) title = 'Steam Drop';
  let description = String(drop.description || 'Steam account listing').trim().slice(0, 2000);
  if (description.length < 5) description = 'Steam account listing';

  return {
    title,
    description,
    games,
    gamesCount: Math.max(0, Math.min(100, games.length || Number(drop.gamesCount) || 0)),
    pointsCost: Math.max(0, Math.min(5000, Math.floor(Number(drop.pointsCost) || 0))),
    unlockRequirement:
      drop.unlockRequirement === 'like' ||
      drop.unlockRequirement === 'comment' ||
      drop.unlockRequirement === 'vip'
        ? drop.unlockRequirement
        : 'login',
    access: drop.access === 'vip' ? 'vip' : 'free',
    status: drop.status === 'disabled' ? 'disabled' : 'active',
    pinned: Boolean(drop.pinned),
    publisherId,
    publisherName: String(drop.publisherName || '').trim().slice(0, 32),
    instructions: String(drop.instructions || '').trim().slice(0, 600),
    views: Math.max(0, Math.min(100_000_000, Math.floor(Number(viewsCount) || 0))),
    likesCount: Math.max(0, Math.min(10_000_000, Math.floor(Number(likesCount) || 0))),
    steamVerified: Boolean(drop.steamVerified),
    steamPersonaName: String(drop.steamPersonaName || '').trim().slice(0, 64),
    steamProfileUrl: String(drop.steamProfileUrl || '').trim().slice(0, 300),
    steamAvatarUrl: String(drop.steamAvatarUrl || '').trim().slice(0, 500),
    createdAt: createdAtVal,
    updatedAt: serverTimestamp(),
  };
}

// Mirrors ONLY public safe metadata of a drop to Firestore (never Steam passwords).
export async function saveDropToFirestore(drop: DropItem, isUpdate = false): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) return;
  if (!VALID_DOC_ID.test(drop.id)) return;
  const isAdminUser = isOwnerEmail(fbUser.email);
  if (isUpdate && !isAdminUser) return;

  const fallbackPub = VALID_DOC_ID.test(drop.publisherId) ? drop.publisherId : fbUser.uid;
  const ref = doc(db, 'drops', drop.id);

  try {
    const existingSnap = await getDoc(ref).catch(() => null);
    const createdAtVal = existingSnap?.exists()
      ? existingSnap.data()?.createdAt || serverTimestamp()
      : serverTimestamp();
    const resolvedPub =
      isUpdate && existingSnap?.exists()
        ? existingSnap.data()?.publisherId || fallbackPub
        : isAdminUser && VALID_DOC_ID.test(drop.publisherId)
        ? drop.publisherId
        : fbUser.uid;
    const existingLikes = existingSnap?.exists() ? Number(existingSnap.data()?.likesCount) || 0 : 0;
    const preservedLikes = existingSnap?.exists()
      ? Math.max(existingLikes, isAdminUser ? Number(drop.likesCount) || 0 : 0)
      : isAdminUser
      ? Number(drop.likesCount) || 0
      : 0;
    const existingViews = existingSnap?.exists() ? Number(existingSnap.data()?.views) || 0 : 0;
    const preservedViews = existingSnap?.exists()
      ? Math.max(existingViews, isAdminUser ? Number(drop.views) || 0 : 0)
      : isAdminUser
      ? Number(drop.views) || 0
      : 0;

    await setDoc(
      ref,
      buildFirestoreDropPayload(drop, resolvedPub, createdAtVal, preservedLikes, preservedViews)
    );
    invalidateDropsCache();
  } catch (error) {
    console.warn('Firestore drop mirror warning:', error);
  }
}

function normalizeSteamAccountKey(raw: string): string {
  return String(raw || '').trim().toLowerCase().replace(/\s+/g, '');
}

export async function computeSteamAccountKeyHash(steamUsername: string): Promise<string | null> {
  const normalized = normalizeSteamAccountKey(steamUsername);
  if (!normalized || typeof crypto === 'undefined' || !crypto.subtle) return null;
  try {
    const bytes = new TextEncoder().encode(`steam_acct:${normalized}`);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return null;
  }
}

export async function checkSteamAccountStatusInFirestore(
  steamUsername: string
): Promise<'none' | 'self' | 'other'> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) return 'none';
  const keyHash = await computeSteamAccountKeyHash(steamUsername);
  if (!keyHash || !/^[a-f0-9]{64}$/.test(keyHash)) return 'none';
  try {
    const snap = await getDoc(doc(db, 'steamAccountKeys', keyHash));
    if (!snap.exists()) return 'none';
    const publisherId = snap.data()?.publisherId;
    return publisherId === fbUser.uid ? 'self' : 'other';
  } catch {
    return 'none';
  }
}

export async function checkSteamAccountExistsInFirestore(steamUsername: string): Promise<boolean> {
  const status = await checkSteamAccountStatusInFirestore(steamUsername);
  return status !== 'none';
}

export async function backfillSteamAccountKeysForAdmin(
  secrets: Array<{ dropId: string; steamUsername: string }>,
  drops: Array<{ id: string; publisherId?: string }>
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !isOwnerEmail(fbUser.email)) return;
  if (secrets.length === 0) return;

  const storageKey = 'sd_backfilled_drop_keys_v1';
  let doneIds = new Set<string>();
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        doneIds = new Set(parsed.filter((x): x is string => typeof x === 'string'));
      }
    }
  } catch {
    // ignore storage errors
  }

  const publisherByDrop = new Map<string, string>();
  for (const d of drops) {
    if (d.id && d.publisherId && VALID_DOC_ID.test(d.publisherId)) {
      publisherByDrop.set(d.id, d.publisherId);
    }
  }

  let changed = false;
  for (const sec of secrets) {
    if (!sec.dropId || !VALID_DOC_ID.test(sec.dropId) || !sec.steamUsername) continue;
    if (doneIds.has(sec.dropId)) continue;
    const keyHash = await computeSteamAccountKeyHash(sec.steamUsername);
    if (!keyHash || !/^[a-f0-9]{64}$/.test(keyHash)) continue;
    const ref = doc(db, 'steamAccountKeys', keyHash);
    try {
      const existing = await getDoc(ref);
      if (!existing.exists()) {
        await setDoc(ref, {
          keyHash,
          dropId: sec.dropId,
          publisherId: publisherByDrop.get(sec.dropId) || fbUser.uid,
          createdAt: serverTimestamp(),
        });
      }
      doneIds.add(sec.dropId);
      changed = true;
    } catch {
      // skip if drop was deleted or duplicate already exists
    }
  }

  if (changed) {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(Array.from(doneIds).slice(-500)));
    } catch {
      // ignore storage errors
    }
  }
}

export async function deleteDropFromFirestore(dropId: string): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !isOwnerEmail(fbUser.email)) return;
  if (!VALID_DOC_ID.test(dropId)) return;
  let keyHash: string | null = null;
  try {
    const secSnap = await getDoc(doc(db, 'dropSecrets', dropId));
    const uname = secSnap.exists() ? (secSnap.data()?.steamUsername as string | undefined) : undefined;
    if (uname) {
      keyHash = await computeSteamAccountKeyHash(uname);
    }
  } catch {
    keyHash = null;
  }
  const tasks: Promise<unknown>[] = [
    deleteDoc(doc(db, 'drops', dropId)),
    deleteDoc(doc(db, 'dropSecrets', dropId)),
  ];
  if (keyHash && /^[a-f0-9]{64}$/.test(keyHash)) {
    tasks.push(deleteDoc(doc(db, 'steamAccountKeys', keyHash)));
  }
  await Promise.allSettled(tasks);
  invalidateDropsCache();
}

export async function saveProductToFirestore(product: CloudStoreProduct): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !isOwnerEmail(fbUser.email)) return;
  if (!VALID_DOC_ID.test(product.id)) return;
  const payload: Record<string, unknown> = {
    title: String(product.title || '').trim().slice(0, 100),
    category: String(product.category || 'Item').trim().slice(0, 60),
    pricePoints: Math.max(0, Math.min(1_000_000, Math.floor(Number(product.pricePoints) || 0))),
    inStock: Boolean(product.inStock),
    stockCount: Math.max(0, Math.min(1_000_000, Math.floor(Number(product.stockCount) || 0))),
    rating: Math.max(0, Math.min(5, Number(product.rating) || 5)),
    gradient: String(product.gradient || 'from-teal-500/40 via-slate-800 to-indigo-900').slice(0, 120),
    tag: String(product.tag || 'ITEM').trim().slice(0, 16),
    description: String(product.description || '').trim().slice(0, 500),
    imageUrl: String(product.imageUrl || '').trim().slice(0, 700000),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'products', product.id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `products/${product.id}`);
  }
}

export async function deleteProductFromFirestore(productId: string): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !isOwnerEmail(fbUser.email)) return;
  if (!VALID_DOC_ID.test(productId)) return;
  try {
    await deleteDoc(doc(db, 'products', productId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `products/${productId}`);
  }
}

export async function saveGiveawayToFirestore(gw: CloudGiveaway): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !isOwnerEmail(fbUser.email)) return;
  if (!VALID_DOC_ID.test(gw.id)) return;
  const payload: Record<string, unknown> = {
    title: String(gw.title || '').trim().slice(0, 120),
    description: String(gw.description || '').trim().slice(0, 800),
    prize: String(gw.prize || '').trim().slice(0, 80),
    status: gw.status === 'ended' ? 'ended' : 'active',
    maxEntries: Math.max(1, Math.min(1_000_000, Math.floor(Number(gw.maxEntries) || 500))),
    endsAt: String(gw.endsAt || '').trim().slice(0, 60),
    taskLabel: String(gw.taskLabel || '').trim().slice(0, 180),
    taskUrl: String(gw.taskUrl || 'https://t.me/omarr_rr1').trim().slice(0, 300),
    winner: typeof gw.winner === 'string' && gw.winner.trim() ? gw.winner.trim().slice(0, 60) : null,
    imageUrl: String(gw.imageUrl || '').trim().slice(0, 700000),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'giveaways', gw.id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `giveaways/${gw.id}`);
  }
}

export async function deleteGiveawayFromFirestore(gwId: string): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !isOwnerEmail(fbUser.email)) return;
  if (!VALID_DOC_ID.test(gwId)) return;
  try {
    await deleteDoc(doc(db, 'giveaways', gwId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `giveaways/${gwId}`);
  }
}

export interface CloudPublicProfile {
  uid: string;
  username: string;
  displayName?: string;
  avatarUrl?: string;
  avatarFrame?: string;
  bannerUrl?: string;
  bannerStyle?: string;
  bio?: string;
  nameColor?: string;
  badge?: string;
  xp: number;
  level: number;
  points?: number;
  uploadsCount?: number;
  totalLikes?: number;
  plan: 'free' | 'premium' | 'pro';
  role: 'user' | 'mod' | 'admin';
  createdAt?: string;
}

const PLAN_RANK: Record<'free' | 'premium' | 'pro', number> = {
  free: 0,
  premium: 1,
  pro: 2,
};

function mapDocToPublicProfile(uid: string, data: Record<string, unknown>): CloudPublicProfile {
  const rawXp = Math.max(1, Math.floor(Number(data.xp) || 1));
  const rawLevel = Math.max(1, Math.floor(Number(data.level) || 1));
  const levelFromRawXp = Math.max(1, Math.floor(rawXp / 100) + 1);
  const level = Math.max(rawLevel, levelFromRawXp);
  const xp = Math.max(rawXp, level > 1 ? (level - 1) * 100 : 1);
  return {
    uid: typeof data.uid === 'string' ? data.uid : uid,
    username: typeof data.username === 'string' ? data.username : 'Member',
    displayName: typeof data.displayName === 'string' ? data.displayName : '',
    avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : '',
    avatarFrame: typeof data.avatarFrame === 'string' ? data.avatarFrame : '',
    bannerUrl: typeof data.bannerUrl === 'string' ? data.bannerUrl : '',
    bannerStyle: typeof data.bannerStyle === 'string' ? data.bannerStyle : '',
    bio: typeof data.bio === 'string' ? data.bio : '',
    nameColor: typeof data.nameColor === 'string' ? data.nameColor : '#E2E8F0',
    badge: typeof data.badge === 'string' ? data.badge : '',
    xp,
    level,
    points: typeof data.points === 'number' && Number.isFinite(data.points) ? Math.max(0, Math.floor(data.points)) : 0,
    uploadsCount:
      typeof data.uploadsCount === 'number' && Number.isFinite(data.uploadsCount)
        ? Math.max(0, Math.floor(data.uploadsCount))
        : undefined,
    totalLikes:
      typeof data.totalLikes === 'number' && Number.isFinite(data.totalLikes)
        ? Math.max(0, Math.floor(data.totalLikes))
        : undefined,
    plan: data.plan === 'pro' ? 'pro' : data.plan === 'premium' ? 'premium' : 'free',
    role: data.role === 'admin' ? 'admin' : data.role === 'mod' ? 'mod' : 'user',
    createdAt: toIsoString(data.createdAt),
  };
}

export async function loadPublicProfileById(uid: string): Promise<CloudPublicProfile | null> {
  if (!auth.currentUser || !VALID_DOC_ID.test(uid)) return null;
  try {
    const snap = await getDoc(doc(db, 'publicProfiles', uid));
    if (!snap.exists()) return null;
    return mapDocToPublicProfile(snap.id, snap.data() as Record<string, unknown>);
  } catch (error) {
    console.error(`Failed to load publicProfiles/${uid}:`, error);
    return null;
  }
}

export async function syncUserStatsToFirestore(
  uid: string,
  stats: {
    xp?: number;
    level?: number;
    points?: number;
    uploadsCount?: number;
    totalLikes?: number;
    plan?: 'free' | 'premium' | 'pro';
    planUntil?: string | null;
    disabled?: boolean;
  },
  options?: {
    onlyIfHigher?: boolean;
  }
): Promise<{ userUpdated: boolean; publicUpdated: boolean }> {
  const fbUser = auth.currentUser;
  if (!fbUser || !VALID_DOC_ID.test(uid)) return { userUpdated: false, publicUpdated: false };
  const isSelf = fbUser.uid === uid;
  const isAdmin = isOwnerEmail(fbUser.email);
  if (!isSelf && !isAdmin) return { userUpdated: false, publicUpdated: false };

  const onlyIfHigher = Boolean(options?.onlyIfHigher);
  const userRef = doc(db, 'users', uid);
  const pubRef = doc(db, 'publicProfiles', uid);

  let existingUser: Record<string, unknown> | null = null;
  let existingPub: Record<string, unknown> | null = null;

  if (onlyIfHigher) {
    const [uSnap, pSnap] = await Promise.all([
      getDoc(userRef).catch(() => null),
      getDoc(pubRef).catch(() => null),
    ]);
    if (uSnap?.exists()) existingUser = uSnap.data() as Record<string, unknown>;
    if (pSnap?.exists()) existingPub = pSnap.data() as Record<string, unknown>;
  }

  const patchUser: Record<string, unknown> = {};
  const patchPublic: Record<string, unknown> = {};
  let hasUserField = false;
  let hasPublicField = false;

  const maybeSetNum = (
    key: 'xp' | 'level' | 'points' | 'uploadsCount' | 'totalLikes',
    rawVal: number | undefined,
    minVal: number,
    maxVal: number
  ) => {
    if (typeof rawVal !== 'number' || !Number.isFinite(rawVal) || rawVal < minVal) return;
    const safe = Math.min(maxVal, Math.floor(rawVal));
    if (!onlyIfHigher || safe > (Number(existingUser?.[key]) || 0)) {
      patchUser[key] = safe;
      hasUserField = true;
    }
    if (!onlyIfHigher || safe > (Number(existingPub?.[key]) || 0)) {
      patchPublic[key] = safe;
      hasPublicField = true;
    }
  };

  maybeSetNum('xp', stats.xp, 0, 100_000_000);
  maybeSetNum('level', stats.level, 1, 100_000);
  maybeSetNum('points', stats.points, 0, 100_000_000);
  maybeSetNum('uploadsCount', stats.uploadsCount, 0, 1_000_000);
  maybeSetNum('totalLikes', stats.totalLikes, 0, 1_000_000);

  // Only admins are permitted by firestore.rules to mutate plan/planUntil/disabled.
  if (isAdmin) {
    if (stats.plan === 'free' || stats.plan === 'premium' || stats.plan === 'pro') {
      const existingPlanRaw = existingUser?.plan;
      const existingPlan: 'free' | 'premium' | 'pro' =
        existingPlanRaw === 'pro' ? 'pro' : existingPlanRaw === 'premium' ? 'premium' : 'free';
      if (!onlyIfHigher || PLAN_RANK[stats.plan] > PLAN_RANK[existingPlan]) {
        patchUser.plan = stats.plan;
        hasUserField = true;
      }
      const existingPubPlanRaw = existingPub?.plan;
      const existingPubPlan: 'free' | 'premium' | 'pro' =
        existingPubPlanRaw === 'pro' ? 'pro' : existingPubPlanRaw === 'premium' ? 'premium' : 'free';
      if (!onlyIfHigher || PLAN_RANK[stats.plan] > PLAN_RANK[existingPubPlan]) {
        patchPublic.plan = stats.plan;
        hasPublicField = true;
      }
    }
    if (!onlyIfHigher && stats.planUntil !== undefined) {
      patchUser.planUntil = typeof stats.planUntil === 'string' ? stats.planUntil.slice(0, 64) : null;
      hasUserField = true;
    }
    if (!onlyIfHigher && typeof stats.disabled === 'boolean') {
      patchUser.disabled = stats.disabled;
      hasUserField = true;
    }
  }

  let userUpdated = false;
  let publicUpdated = false;

  if (hasUserField) {
    patchUser.updatedAt = serverTimestamp();
    try {
      await updateDoc(userRef, patchUser);
      userUpdated = true;
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code: unknown }).code)
          : '';
      if (code === 'not-found' && isSelf && fbUser.emailVerified) {
        const created = await ensureUserDocsExistInFirestore(fbUser).catch(() => false);
        if (created) {
          try {
            await updateDoc(userRef, patchUser);
            userUpdated = true;
          } catch (retryErr) {
            console.error(`Firestore update retry failed for users/${uid}:`, retryErr);
          }
        }
      } else {
        console.error(`Firestore update failed for users/${uid}:`, error);
      }
    }
  }

  if (hasPublicField) {
    patchPublic.updatedAt = serverTimestamp();
    try {
      await updateDoc(pubRef, patchPublic);
      publicUpdated = true;
    } catch (error) {
      console.error(`Firestore update failed for publicProfiles/${uid}:`, error);
    }
  }

  return { userUpdated, publicUpdated };
}

function toOptionalIsoString(val: unknown): string {
  if (typeof val === 'string' && val.trim()) {
    const ms = Date.parse(val);
    return Number.isFinite(ms) ? new Date(ms).toISOString() : '';
  }
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    try {
      const dt = (val as { toDate: () => Date }).toDate();
      return Number.isFinite(dt.getTime()) ? dt.toISOString() : '';
    } catch {
      return '';
    }
  }
  return '';
}

function toIsoString(val: unknown): string {
  return toOptionalIsoString(val) || new Date().toISOString();
}

function mapDocToDropItem(
  id: string,
  d: Record<string, unknown>,
  profiles: Record<string, CloudPublicProfile>,
  likesInfo?: { count: number; likedByMe: boolean },
  publisherTotals?: { uploadsCount: number; totalLikes: number }
): DropItem {
  const publisherId = typeof d.publisherId === 'string' ? d.publisherId : '';
  const pub = profiles[publisherId];
  const games = Array.isArray(d.games) ? d.games.map((g) => String(g)) : [];
  const createdAt = toIsoString(d.createdAt);
  const access = d.access === 'vip' ? 'vip' : 'free';
  const docLikesCount =
    typeof d.likesCount === 'number' && Number.isFinite(d.likesCount)
      ? Math.max(0, Math.floor(d.likesCount))
      : 0;
  const resolvedLikesCount = likesInfo ? Math.max(0, likesInfo.count) : docLikesCount;
  const resolvedPublisherTotalLikes =
    publisherTotals !== undefined
      ? Math.max(pub?.totalLikes || 0, publisherTotals.totalLikes)
      : pub?.totalLikes;
  const resolvedPublisherUploads =
    publisherTotals !== undefined
      ? Math.max(pub?.uploadsCount || 0, publisherTotals.uploadsCount)
      : pub?.uploadsCount;
  return {
    id,
    title: typeof d.title === 'string' ? d.title : 'Steam Drop',
    description: typeof d.description === 'string' ? d.description : '',
    games,
    gamesCount: Number(d.gamesCount) || games.length,
    pointsCost: Number(d.pointsCost) || 0,
    unlockRequirement:
      d.unlockRequirement === 'like' ||
      d.unlockRequirement === 'comment' ||
      d.unlockRequirement === 'vip'
        ? d.unlockRequirement
        : 'login',
    access,
    status: d.status === 'disabled' ? 'disabled' : 'active',
    pinned: Boolean(d.pinned),
    publisherId,
    publisherName: pub?.username || (typeof d.publisherName === 'string' && d.publisherName) || 'Member',
    publisherDisplayName: pub?.displayName || '',
    publisherAvatarUrl: pub?.avatarUrl || '',
    publisherAvatarFrame: pub?.plan !== 'free' ? pub?.avatarFrame || '' : '',
    publisherLevel: pub?.level || 1,
    publisherRole: pub?.role || 'user',
    publisherColor: pub?.nameColor || '#E2E8F0',
    publisherBadge: pub?.badge || '',
    publisherJoinedAt: pub?.createdAt || createdAt,
    publisherUploadsCount: resolvedPublisherUploads,
    publisherTotalLikes: resolvedPublisherTotalLikes,
    views: Math.max(0, Math.floor(Number(d.views) || 0)),
    likesCount: resolvedLikesCount,
    likedByMe: Boolean(likesInfo?.likedByMe),
    commentsCount: 0,
    salesCount: 0,
    reportsCount: 0,
    unlockedByMe: false,
    steamVerified: Boolean(d.steamVerified),
    steamId64: typeof d.steamId64 === 'string' ? d.steamId64 : '',
    steamPersonaName: typeof d.steamPersonaName === 'string' ? d.steamPersonaName : '',
    steamProfileUrl: typeof d.steamProfileUrl === 'string' ? d.steamProfileUrl : '',
    steamAvatarUrl: typeof d.steamAvatarUrl === 'string' ? d.steamAvatarUrl : '',
    steamPrivacy: Boolean(d.steamVerified) ? 'public' : 'login-only',
    vacBanned: false,
    instructions: typeof d.instructions === 'string' ? d.instructions : '',
    credentialsAvailable: true,
    createdAt,
  };
}

export async function saveDropSecretToFirestore(
  dropId: string,
  publisherId: string,
  secret: { steamUsername: string; steamPassword: string; instructions?: string }
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) return;
  if (!VALID_DOC_ID.test(dropId)) return;
  const isAdminUser = isOwnerEmail(fbUser.email);
  const safePublisherId = isAdminUser && VALID_DOC_ID.test(publisherId) ? publisherId : fbUser.uid;
  const steamUsername = String(secret.steamUsername || '').trim().slice(0, 200);
  const steamPassword = String(secret.steamPassword || '').slice(0, 500);
  if (!steamUsername || !steamPassword) return;
  const instructions = String(secret.instructions || '').trim().slice(0, 600);

  const ref = doc(db, 'dropSecrets', dropId);
  try {
    const existingSnap = await getDoc(ref).catch(() => null);
    if (existingSnap?.exists()) {
      await updateDoc(ref, {
        steamUsername,
        steamPassword,
        instructions,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        dropId,
        publisherId: safePublisherId,
        steamUsername,
        steamPassword,
        instructions,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    console.warn('Firestore dropSecret write warning:', error);
    throw error;
  }
}

export async function saveDropWithSecretToFirestore(
  drop: DropItem,
  secret?: { steamUsername: string; steamPassword: string; instructions?: string },
  isUpdate = false
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) {
    throw new Error('Verified Firebase sign-in is required to persist listings to cloud.');
  }
  if (!VALID_DOC_ID.test(drop.id)) {
    throw new Error('Invalid listing ID.');
  }
  const isAdminUser = isOwnerEmail(fbUser.email);
  const safePublisherId = isAdminUser && VALID_DOC_ID.test(drop.publisherId) ? drop.publisherId : fbUser.uid;
  const steamUsername = String(secret?.steamUsername || '').trim().slice(0, 200);
  const steamPassword = String(secret?.steamPassword || '').slice(0, 500);
  const instructions = String(secret?.instructions ?? drop.instructions ?? '').trim().slice(0, 600);

  if (!isUpdate && steamUsername && steamPassword) {
    const keyHash = await computeSteamAccountKeyHash(steamUsername);
    const hasValidHash = Boolean(keyHash && /^[a-f0-9]{64}$/.test(keyHash));
    if (hasValidHash && keyHash) {
      const existingKey = await getDoc(doc(db, 'steamAccountKeys', keyHash)).catch(() => null);
      if (existingKey?.exists()) {
        throw new Error('DUPLICATE_STEAM_ACCOUNT');
      }
    }
    const batch = writeBatch(db);
    const now = serverTimestamp();
    const initialLikes = isAdminUser ? Math.max(0, Number(drop.likesCount) || 0) : 0;
    batch.set(doc(db, 'drops', drop.id), buildFirestoreDropPayload(drop, safePublisherId, now, initialLikes));
    batch.set(doc(db, 'dropSecrets', drop.id), {
      dropId: drop.id,
      publisherId: safePublisherId,
      steamUsername,
      steamPassword,
      instructions,
      createdAt: now,
      updatedAt: now,
    });
    if (hasValidHash && keyHash) {
      batch.set(doc(db, 'steamAccountKeys', keyHash), {
        keyHash,
        dropId: drop.id,
        publisherId: safePublisherId,
        createdAt: now,
      });
    }
    try {
      await batch.commit();
      invalidateDropsCache();
    } catch (err) {
      if (hasValidHash && keyHash) {
        const recheck = await getDoc(doc(db, 'steamAccountKeys', keyHash)).catch(() => null);
        if (recheck?.exists()) {
          throw new Error('DUPLICATE_STEAM_ACCOUNT');
        }
      }
      throw err;
    }
    return;
  }

  await saveDropToFirestore(drop, isUpdate);
  if (steamUsername && steamPassword) {
    await saveDropSecretToFirestore(drop.id, safePublisherId, {
      steamUsername,
      steamPassword,
      instructions,
    });
  }
}

export async function recordUnlockReceiptInFirestore(
  drop: DropItem,
  buyerName?: string
): Promise<{ ok: boolean; payoutRecorded: boolean; cloudPoints?: number }> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !VALID_DOC_ID.test(drop.id)) {
    return { ok: false, payoutRecorded: false };
  }
  const uid = fbUser.uid;
  const isAdminUser = isOwnerEmail(fbUser.email);
  try {
    const unlockRef = doc(db, 'users', uid, 'unlocks', drop.id);
    const [existing, dropSnap] = await Promise.all([
      getDoc(unlockRef).catch(() => null),
      getDoc(doc(db, 'drops', drop.id)).catch(() => null),
    ]);
    if (existing?.exists()) {
      return { ok: true, payoutRecorded: false };
    }
    if (!dropSnap?.exists()) {
      return { ok: false, payoutRecorded: false };
    }

    const dropData = dropSnap.data() as Record<string, unknown>;
    const sellerUid =
      typeof dropData.publisherId === 'string' && VALID_DOC_ID.test(dropData.publisherId)
        ? dropData.publisherId
        : drop.publisherId;
    const cloudPointsCost =
      typeof dropData.pointsCost === 'number' && Number.isFinite(dropData.pointsCost)
        ? Math.max(0, Math.floor(dropData.pointsCost))
        : 0;
    const isPublisher = sellerUid === uid;
    const shouldChargeAndPayout = !isAdminUser && !isPublisher && cloudPointsCost > 0;

    const batch = writeBatch(db);
    let nextCloudPoints: number | undefined;
    let payoutRecorded = false;

    if (shouldChargeAndPayout) {
      const userRef = doc(db, 'users', uid);
      const userSnap = await getDoc(userRef);
      if (!userSnap.exists()) {
        return { ok: false, payoutRecorded: false };
      }
      const currentCloudPoints = Math.max(0, Math.floor(Number(userSnap.data()?.points) || 0));
      if (currentCloudPoints < cloudPointsCost) {
        return { ok: false, payoutRecorded: false };
      }
      nextCloudPoints = currentCloudPoints - cloudPointsCost;
      batch.update(userRef, {
        points: nextCloudPoints,
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(unlockRef, {
      uid,
      dropId: drop.id,
      pointsPaid: cloudPointsCost,
      createdAt: serverTimestamp(),
    });

    if (shouldChargeAndPayout && VALID_DOC_ID.test(sellerUid)) {
      const payoutId = `sale_${drop.id}_${uid}`;
      if (VALID_DOC_ID.test(payoutId)) {
        const payoutRef = doc(db, 'salePayouts', payoutId);
        const safeBuyerName = String(buyerName || fbUser.displayName || 'Member')
          .trim()
          .slice(0, 40);
        const safeDropTitle = String(
          (typeof dropData.title === 'string' && dropData.title) || drop.title || 'Steam Account'
        )
          .trim()
          .slice(0, 120);
        batch.set(payoutRef, {
          dropId: drop.id,
          sellerUid,
          buyerUid: uid,
          ...(safeBuyerName ? { buyerName: safeBuyerName } : {}),
          ...(safeDropTitle ? { dropTitle: safeDropTitle } : {}),
          pointsAmount: cloudPointsCost,
          claimed: false,
          createdAt: serverTimestamp(),
        });
        payoutRecorded = true;
      }
    }

    await batch.commit();
    return { ok: true, payoutRecorded, cloudPoints: nextCloudPoints };
  } catch (err) {
    console.warn('recordUnlockReceiptInFirestore warning:', err);
    return { ok: false, payoutRecorded: false };
  }
}

export async function unlockDropInFirestore(
  drop: DropItem,
  buyerName?: string
): Promise<{
  accountUsername: string;
  accountPassword: string;
  instructions: string;
  pointsDeducted: number;
  cloudPoints?: number;
} | null> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !VALID_DOC_ID.test(drop.id)) return null;

  const uid = fbUser.uid;
  const isAdminUser = isOwnerEmail(fbUser.email);
  let pointsDeducted = 0;
  let cloudPoints: number | undefined;

  const unlockRef = doc(db, 'users', uid, 'unlocks', drop.id);
  const [existingUnlock, dropSnap] = await Promise.all([
    getDoc(unlockRef).catch(() => null),
    getDoc(doc(db, 'drops', drop.id)).catch(() => null),
  ]);

  const dropData = (dropSnap?.exists() ? dropSnap.data() : {}) as Record<string, unknown>;
  const sellerUid =
    typeof dropData.publisherId === 'string' && VALID_DOC_ID.test(dropData.publisherId)
      ? dropData.publisherId
      : drop.publisherId;
  const isPublisher = sellerUid === uid;
  const pointsCost =
    typeof dropData.pointsCost === 'number' && Number.isFinite(dropData.pointsCost)
      ? Math.max(0, Math.floor(dropData.pointsCost))
      : Math.max(0, Math.floor(Number(drop.pointsCost) || 0));

  if (!existingUnlock?.exists() && !isAdminUser && !isPublisher) {
    const batch = writeBatch(db);
    if (pointsCost > 0) {
      const userRef = doc(db, 'users', uid);
      const userSnap = await getDoc(userRef);
      if (!userSnap.exists()) {
        throw new Error('User cloud profile not found.');
      }
      const currentCloudPoints = Math.max(0, Math.floor(Number(userSnap.data()?.points) || 0));
      if (currentCloudPoints < pointsCost) {
        throw new Error(`Not enough points (${pointsCost} pts required).`);
      }
      cloudPoints = currentCloudPoints - pointsCost;
      batch.update(userRef, {
        points: cloudPoints,
        updatedAt: serverTimestamp(),
      });
      pointsDeducted = pointsCost;
    }
    batch.set(unlockRef, {
      uid,
      dropId: drop.id,
      pointsPaid: pointsCost,
      createdAt: serverTimestamp(),
    });

    if (pointsCost > 0 && dropSnap?.exists() && VALID_DOC_ID.test(sellerUid) && sellerUid !== uid) {
      const payoutId = `sale_${drop.id}_${uid}`;
      if (VALID_DOC_ID.test(payoutId)) {
        const payoutRef = doc(db, 'salePayouts', payoutId);
        const safeBuyerName = String(buyerName || fbUser.displayName || 'Member')
          .trim()
          .slice(0, 40);
        const safeDropTitle = String(
          (typeof dropData.title === 'string' && dropData.title) || drop.title || 'Steam Account'
        )
          .trim()
          .slice(0, 120);
        batch.set(payoutRef, {
          dropId: drop.id,
          sellerUid,
          buyerUid: uid,
          ...(safeBuyerName ? { buyerName: safeBuyerName } : {}),
          ...(safeDropTitle ? { dropTitle: safeDropTitle } : {}),
          pointsAmount: pointsCost,
          claimed: false,
          createdAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();
  }

  const secretSnap = await getDoc(doc(db, 'dropSecrets', drop.id));
  if (!secretSnap.exists()) return null;
  const d = secretSnap.data() as Record<string, unknown>;
  const accountUsername = typeof d.steamUsername === 'string' ? d.steamUsername : '';
  const accountPassword = typeof d.steamPassword === 'string' ? d.steamPassword : '';
  if (!accountUsername || !accountPassword) return null;

  return {
    accountUsername,
    accountPassword,
    instructions: typeof d.instructions === 'string' ? d.instructions : drop.instructions || '',
    pointsDeducted,
    cloudPoints,
  };
}

export async function toggleLikeInFirestore(
  dropId: string,
  liked: boolean
): Promise<{ liked: boolean; likesCount: number; ok: boolean }> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !VALID_DOC_ID.test(dropId)) {
    return { liked: false, likesCount: 0, ok: false };
  }
  const dropRef = doc(db, 'drops', dropId);
  const likeRef = doc(db, 'likes', dropId, 'users', fbUser.uid);
  try {
    const txRes = await runTransaction(db, async (tx) => {
      const [dropSnap, likeSnap] = await Promise.all([tx.get(dropRef), tx.get(likeRef)]);
      if (!dropSnap.exists()) {
        return null;
      }
      const rawCount = dropSnap.data()?.likesCount;
      const currentCount =
        typeof rawCount === 'number' && Number.isFinite(rawCount)
          ? Math.max(0, Math.floor(rawCount))
          : 0;
      const currentlyLiked = likeSnap.exists();

      if (liked && !currentlyLiked) {
        tx.set(likeRef, { uid: fbUser.uid, createdAt: serverTimestamp() });
        tx.update(dropRef, {
          likesCount: currentCount + 1,
          updatedAt: serverTimestamp(),
        });
        return { liked: true, likesCount: currentCount + 1 };
      }
      if (!liked && currentlyLiked) {
        const nextCount = Math.max(0, currentCount - 1);
        tx.delete(likeRef);
        tx.update(dropRef, {
          likesCount: nextCount,
          updatedAt: serverTimestamp(),
        });
        return { liked: false, likesCount: nextCount };
      }
      return { liked: currentlyLiked, likesCount: currentCount };
    });

    if (!txRes) {
      return { liked, likesCount: 0, ok: false };
    }

    // Reconcile against /likes/{dropId}/users in case older likes existed before likesCount field was added
    const likesCheck = await loadLikesFromFirestore(dropId);
    const reconciledCount = likesCheck.ok
      ? Math.max(likesCheck.count, txRes.likesCount)
      : txRes.likesCount;

    if (likesCheck.ok && isOwnerEmail(fbUser.email) && likesCheck.count !== txRes.likesCount) {
      void updateDoc(dropRef, { likesCount: likesCheck.count, updatedAt: serverTimestamp() }).catch(() => {});
    }

    invalidateDropsCache();

    return {
      liked: likesCheck.ok ? likesCheck.likedByMe : txRes.liked,
      likesCount: likesCheck.ok ? likesCheck.count : reconciledCount,
      ok: true,
    };
  } catch (err) {
    // Fallback: write user's own like doc directly if drop doc update failed (e.g., legacy doc schema mismatch)
    console.warn('Transactional like update fallback:', err);
    try {
      const existingLike = await getDoc(likeRef).catch(() => null);
      if (liked && !existingLike?.exists()) {
        await setDoc(likeRef, { uid: fbUser.uid, createdAt: serverTimestamp() });
      } else if (!liked && existingLike?.exists()) {
        await deleteDoc(likeRef);
      }
      const likesCheck = await loadLikesFromFirestore(dropId);
      if (likesCheck.ok) {
        return { liked: likesCheck.likedByMe, likesCount: likesCheck.count, ok: true };
      }
    } catch {
      // non-fatal fallback
    }
    return { liked, likesCount: 0, ok: false };
  }
}

export async function loadLikesFromFirestore(
  dropId: string
): Promise<{ count: number; likedByMe: boolean; ok: boolean }> {
  const fbUser = auth.currentUser;
  if (!fbUser || !VALID_DOC_ID.test(dropId)) return { count: 0, likedByMe: false, ok: false };
  try {
    const snap = await getDocs(query(collection(db, 'likes', dropId, 'users'), limit(500)));
    return {
      count: snap.size,
      likedByMe: snap.docs.some((d) => d.id === fbUser.uid),
      ok: true,
    };
  } catch {
    return { count: 0, likedByMe: false, ok: false };
  }
}

export async function syncDropLikesCountForAdmin(dropId: string, exactCount: number): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !isOwnerEmail(fbUser.email) || !VALID_DOC_ID.test(dropId)) return;
  try {
    await updateDoc(doc(db, 'drops', dropId), {
      likesCount: Math.max(0, Math.floor(exactCount)),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // non-fatal sync
  }
}

export async function saveCommentToFirestore(
  dropId: string,
  commentId: string,
  text: string,
  username: string,
  uidOverride?: string
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !VALID_DOC_ID.test(dropId) || !VALID_DOC_ID.test(commentId)) return;
  const uid = uidOverride && VALID_DOC_ID.test(uidOverride) && isOwnerEmail(fbUser.email) ? uidOverride : fbUser.uid;
  try {
    await setDoc(doc(db, 'comments', dropId, 'items', commentId), {
      uid,
      dropId,
      username: String(username || 'Member').trim().slice(0, 32) || 'Member',
      text: String(text || '').trim().slice(0, 1000),
      createdAt: serverTimestamp(),
    });
  } catch {
    // non-fatal mirror
  }
}

export async function loadCommentsFromFirestore(dropId: string) {
  if (!auth.currentUser || !VALID_DOC_ID.test(dropId)) return [];
  try {
    const [profiles, snap] = await Promise.all([
      loadPublicProfilesFromFirestore(),
      getDocs(query(collection(db, 'comments', dropId, 'items'), limit(150))),
    ]);
    return snap.docs
      .map((d) => {
        const data = d.data() as Record<string, unknown>;
        const uid = typeof data.uid === 'string' ? data.uid : '';
        const author = profiles[uid];
        return {
          id: d.id,
          dropId,
          uid,
          username: author?.username || (typeof data.username === 'string' ? data.username : 'Member'),
          displayName: author?.displayName || '',
          avatarUrl: author?.avatarUrl || '',
          avatarFrame: author?.plan !== 'free' ? author?.avatarFrame || '' : '',
          level: author?.level || 1,
          role: author?.role || ('user' as const),
          nameColor: author?.nameColor || '#E2E8F0',
          badge: author?.badge || '',
          text: typeof data.text === 'string' ? data.text : '',
          parentId: null,
          likesCount: 0,
          likedByMe: false,
          createdAt: toIsoString(data.createdAt),
        };
      })
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  } catch {
    return [];
  }
}

export interface FullBackupDrop extends Partial<DropItem> {
  id: string;
  title: string;
  description?: string;
  games?: string[];
  steamUsername?: string;
  steamPassword?: string;
  instructions?: string;
  publisherId?: string;
  publisherName?: string;
}

export interface FullBackupUser {
  id: string;
  email: string;
  username: string;
  displayName?: string;
  avatarUrl?: string;
  avatarFrame?: string;
  bio?: string;
  nameColor?: string;
  badge?: string;
  plan?: 'free' | 'premium' | 'pro';
  planUntil?: string | null;
  role?: 'user' | 'mod' | 'admin';
  xp?: number;
  level?: number;
  points?: number;
  unlocksToday?: number;
  disabled?: boolean;
}

export interface FullBackupComment {
  id: string;
  dropId: string;
  uid: string;
  username: string;
  text: string;
}

export interface FullBackupPayload {
  exportedAt?: string;
  config?: CloudAppConfig;
  products?: CloudStoreProduct[];
  giveaways?: CloudGiveaway[];
  users?: FullBackupUser[];
  drops?: FullBackupDrop[];
  comments?: FullBackupComment[];
}

export async function restoreFullBackupToFirestore(backup: FullBackupPayload): Promise<{
  dropsSaved: number;
  secretsSaved: number;
  commentsSaved: number;
  usersSaved: number;
}> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !isOwnerEmail(fbUser.email)) {
    throw new Error('Owner authentication required.');
  }

  let dropsSaved = 0;
  let secretsSaved = 0;
  let commentsSaved = 0;
  let usersSaved = 0;

  if (backup.config) {
    await saveConfigToFirestore(backup.config).catch(() => {});
  }
  if (Array.isArray(backup.products)) {
    await Promise.allSettled(backup.products.map((p) => saveProductToFirestore(p)));
  }
  if (Array.isArray(backup.giveaways)) {
    await Promise.allSettled(backup.giveaways.map((g) => saveGiveawayToFirestore(g)));
  }

  if (Array.isArray(backup.users)) {
    for (const u of backup.users) {
      if (!u || !VALID_DOC_ID.test(u.id)) continue;
      const username = normalizeUsername(u.username || 'player');
      const usernameLower = username.toLowerCase();
      if (!USERNAME_REGEX.test(username) || !u.email || u.email.endsWith('@public.steamdrop.local')) continue;
      try {
        const userRef = doc(db, 'users', u.id);
        const pubRef = doc(db, 'publicProfiles', u.id);
        const [existingUser, existingPub] = await Promise.all([
          getDoc(userRef).catch(() => null),
          getDoc(pubRef).catch(() => null),
        ]);
        const eu = existingUser?.exists() ? (existingUser.data() as Record<string, unknown>) : null;
        const ep = existingPub?.exists() ? (existingPub.data() as Record<string, unknown>) : null;
        const createdAtVal = eu?.createdAt || ep?.createdAt || serverTimestamp();

        const incomingXp = Math.max(1, Math.floor(Number(u.xp) || 1));
        const incomingLevel = Math.max(1, Math.floor(Number(u.level) || Math.floor(incomingXp / 100) + 1));
        const level = Math.max(
          incomingLevel,
          Math.floor(Number(eu?.level) || 1),
          Math.floor(Number(ep?.level) || 1)
        );
        const xp = Math.max(
          incomingXp,
          Math.floor(Number(eu?.xp) || 1),
          Math.floor(Number(ep?.xp) || 1),
          level > 1 ? (level - 1) * 100 : 1
        );
        const points = Math.max(
          0,
          Math.floor(Number(u.points) || 0),
          Math.floor(Number(eu?.points) || 0),
          Math.floor(Number(ep?.points) || 0)
        );
        const uploadsCount = Math.max(
          0,
          Math.floor(Number(eu?.uploadsCount) || 0),
          Math.floor(Number(ep?.uploadsCount) || 0)
        );
        const totalLikes = Math.max(
          0,
          Math.floor(Number(eu?.totalLikes) || 0),
          Math.floor(Number(ep?.totalLikes) || 0)
        );

        const incomingPlan: 'free' | 'premium' | 'pro' =
          u.plan === 'pro' ? 'pro' : u.plan === 'premium' ? 'premium' : 'free';
        const existingPlanRaw = eu?.plan || ep?.plan;
        const existingPlan: 'free' | 'premium' | 'pro' =
          existingPlanRaw === 'pro' ? 'pro' : existingPlanRaw === 'premium' ? 'premium' : 'free';
        const plan = PLAN_RANK[incomingPlan] >= PLAN_RANK[existingPlan] ? incomingPlan : existingPlan;
        const planUntil =
          typeof u.planUntil === 'string' && u.planUntil
            ? u.planUntil.slice(0, 64)
            : typeof eu?.planUntil === 'string' && eu.planUntil
            ? eu.planUntil.slice(0, 64)
            : null;
        const role = u.role === 'admin' || eu?.role === 'admin' ? 'admin' : u.role === 'mod' || eu?.role === 'mod' ? 'mod' : 'user';
        const displayName = String(u.displayName || eu?.displayName || '').trim().slice(0, 32);
        const avatarUrl = String(u.avatarUrl || eu?.avatarUrl || '').trim().slice(0, 700000);
        const avatarFrame = String(u.avatarFrame || eu?.avatarFrame || '').trim().slice(0, 700000);
        const bio = String(u.bio || eu?.bio || '').trim().slice(0, 240);
        const nameColor = String(
          u.nameColor && u.nameColor !== '#E2E8F0' ? u.nameColor : eu?.nameColor || u.nameColor || '#E2E8F0'
        ).trim().slice(0, 32);
        const badge = String(u.badge || eu?.badge || '').trim().slice(0, 24);

        await setDoc(userRef, {
          uid: u.id,
          email: u.email.trim().toLowerCase().slice(0, 254),
          username,
          usernameLower,
          displayName,
          avatarUrl,
          avatarFrame,
          bio,
          nameColor,
          badge,
          plan,
          planUntil,
          role,
          xp,
          level,
          points,
          uploadsCount,
          totalLikes,
          unlocksToday: Math.max(0, Math.floor(Number(u.unlocksToday) || Number(eu?.unlocksToday) || 0)),
          disabled: Boolean(u.disabled),
          createdAt: createdAtVal,
          updatedAt: serverTimestamp(),
        });
        await setDoc(pubRef, {
          uid: u.id,
          username,
          displayName,
          avatarUrl,
          avatarFrame,
          bio,
          nameColor,
          badge,
          xp,
          level,
          points,
          uploadsCount,
          totalLikes,
          plan,
          role,
          createdAt: createdAtVal,
          updatedAt: serverTimestamp(),
        });
        usersSaved += 1;
      } catch (err) {
        console.error(`Failed to sync backup user ${u.id} to Firestore:`, err);
      }
    }
  }

  if (Array.isArray(backup.drops)) {
    for (const d of backup.drops) {
      if (!d || !VALID_DOC_ID.test(d.id)) continue;
      const publisherId = d.publisherId && VALID_DOC_ID.test(d.publisherId) ? d.publisherId : fbUser.uid;
      await saveDropToFirestore(
        {
          id: d.id,
          title: d.title || 'Steam Drop',
          description: d.description || 'Steam account listing',
          games: Array.isArray(d.games) ? d.games : ['Steam Game'],
          gamesCount: Array.isArray(d.games) ? d.games.length : Number(d.gamesCount) || 1,
          pointsCost: Number(d.pointsCost) || 0,
          unlockRequirement:
            d.unlockRequirement === 'like' ||
            d.unlockRequirement === 'comment' ||
            d.unlockRequirement === 'vip'
              ? d.unlockRequirement
              : 'login',
          access: d.access === 'vip' ? 'vip' : 'free',
          status: d.status === 'disabled' ? 'disabled' : 'active',
          pinned: Boolean(d.pinned),
          publisherId,
          publisherName: d.publisherName || 'Member',
          publisherLevel: Number(d.publisherLevel) || 1,
          publisherRole: d.publisherRole || 'user',
          publisherColor: d.publisherColor || '#E2E8F0',
          publisherBadge: d.publisherBadge || '',
          publisherJoinedAt: d.publisherJoinedAt || new Date().toISOString(),
          views: Number(d.views) || 0,
          likesCount: Number(d.likesCount) || 0,
          likedByMe: false,
          commentsCount: Number(d.commentsCount) || 0,
          reportsCount: 0,
          unlockedByMe: false,
          steamVerified: Boolean(d.steamVerified),
          steamId64: d.steamId64 || '',
          steamPersonaName: d.steamPersonaName || '',
          steamProfileUrl: d.steamProfileUrl || '',
          steamAvatarUrl: d.steamAvatarUrl || '',
          steamPrivacy: d.steamPrivacy || 'login-only',
          vacBanned: Boolean(d.vacBanned),
          instructions: d.instructions || '',
          createdAt: d.createdAt || new Date().toISOString(),
        },
        true
      );
      dropsSaved += 1;

      if (d.steamUsername && d.steamPassword) {
        await saveDropSecretToFirestore(d.id, publisherId, {
          steamUsername: d.steamUsername,
          steamPassword: d.steamPassword,
          instructions: d.instructions || '',
        });
        secretsSaved += 1;
      }
    }
  }

  if (Array.isArray(backup.comments)) {
    for (const c of backup.comments) {
      if (!c || !VALID_DOC_ID.test(c.dropId) || !VALID_DOC_ID.test(c.id)) continue;
      await saveCommentToFirestore(c.dropId, c.id, c.text, c.username, c.uid);
      commentsSaved += 1;
    }
  }

  return { dropsSaved, secretsSaved, commentsSaved, usersSaved };
}

export async function loadTotalMembersCountFromFirestore(): Promise<number> {
  if (!auth.currentUser) return 0;
  try {
    const snap = await getCountFromServer(collection(db, 'publicProfiles'));
    const count = snap.data().count;
    return typeof count === 'number' && Number.isFinite(count) && count >= 0
      ? Math.floor(count)
      : 0;
  } catch {
    return 0;
  }
}

const PROFILE_CACHE_TTL_MS = 60_000;
const DROPS_CACHE_TTL_MS = 30_000;
let publicProfilesCache: { data: Record<string, CloudPublicProfile>; expiresAt: number } | null = null;
let publicProfilesInFlight: Promise<Record<string, CloudPublicProfile>> | null = null;
let dropsCache: { data: DropItem[]; uid: string; expiresAt: number } | null = null;
let dropsInFlight: Promise<DropItem[]> | null = null;

export function invalidatePublicProfilesCache(): void {
  publicProfilesCache = null;
  publicProfilesInFlight = null;
}

export function invalidateDropsCache(): void {
  dropsCache = null;
  dropsInFlight = null;
}

export async function loadPublicProfilesFromFirestore(forceRefresh = false): Promise<Record<string, CloudPublicProfile>> {
  if (!auth.currentUser) return {};
  const now = Date.now();
  if (!forceRefresh && publicProfilesCache && publicProfilesCache.expiresAt > now) {
    return publicProfilesCache.data;
  }
  if (!forceRefresh && publicProfilesInFlight) {
    return publicProfilesInFlight;
  }
  publicProfilesInFlight = (async () => {
    const out: Record<string, CloudPublicProfile> = {};
    try {
      const snap = await getDocs(query(collection(db, 'publicProfiles'), limit(200)));
      for (const d of snap.docs) {
        const data = d.data() as Record<string, unknown>;
        const uid = typeof data.uid === 'string' ? data.uid : d.id;
        out[uid] = mapDocToPublicProfile(uid, data);
      }
      publicProfilesCache = { data: out, expiresAt: Date.now() + PROFILE_CACHE_TTL_MS };
    } catch {
      // Safe fallback when offline or unauthenticated
    } finally {
      publicProfilesInFlight = null;
    }
    return out;
  })();
  return publicProfilesInFlight;
}

export async function loadDropsFromFirestore(includeDisabled = false, forceRefresh = false): Promise<DropItem[]> {
  const fbUser = auth.currentUser;
  if (!fbUser) return [];
  const now = Date.now();
  if (
    !includeDisabled &&
    !forceRefresh &&
    dropsCache &&
    dropsCache.uid === fbUser.uid &&
    dropsCache.expiresAt > now
  ) {
    return dropsCache.data;
  }
  if (!includeDisabled && !forceRefresh && dropsInFlight) {
    return dropsInFlight;
  }

  const runFetch = async (): Promise<DropItem[]> => {
    try {
      const isAdminUser = isOwnerEmail(fbUser.email);
      const dropsQuery = includeDisabled && isAdminUser
        ? query(collection(db, 'drops'), limit(200))
        : query(collection(db, 'drops'), where('status', '==', 'active'), limit(150));

      const [profiles, snap] = await Promise.all([
        loadPublicProfilesFromFirestore(forceRefresh),
        getDocs(dropsQuery),
      ]);

      const likesByDropId = new Map<string, { count: number; likedByMe: boolean }>();
      const docsNeedingLikeLookup: typeof snap.docs = [];

      for (const d of snap.docs) {
        const data = d.data() as Record<string, unknown>;
        const hasField = typeof data.likesCount === 'number' && Number.isFinite(data.likesCount);
        const docCount = hasField ? Math.max(0, Math.floor(data.likesCount as number)) : 0;
        if (!hasField || docCount > 0) {
          docsNeedingLikeLookup.push(d);
        } else {
          likesByDropId.set(d.id, { count: 0, likedByMe: false });
        }
      }

      // Check per-drop liked state in bounded batches (cap subcollection reads to top 48 active docs)
      const cappedLookupDocs = docsNeedingLikeLookup.slice(0, 48);
      for (const d of docsNeedingLikeLookup.slice(48)) {
        const data = d.data() as Record<string, unknown>;
        const hasField = typeof data.likesCount === 'number' && Number.isFinite(data.likesCount);
        const docCount = hasField ? Math.max(0, Math.floor(data.likesCount as number)) : 0;
        likesByDropId.set(d.id, { count: docCount, likedByMe: false });
      }

      const BATCH_SIZE = 16;
      for (let i = 0; i < cappedLookupDocs.length; i += BATCH_SIZE) {
        const chunk = cappedLookupDocs.slice(i, i + BATCH_SIZE);
        await Promise.allSettled(
          chunk.map(async (d) => {
            const data = d.data() as Record<string, unknown>;
            const hasField = typeof data.likesCount === 'number' && Number.isFinite(data.likesCount);
            const docCount = hasField ? Math.max(0, Math.floor(data.likesCount as number)) : 0;
            if (!hasField) {
              const res = await loadLikesFromFirestore(d.id);
              if (res.ok) {
                likesByDropId.set(d.id, { count: res.count, likedByMe: res.likedByMe });
                if (isAdminUser && res.count > 0) {
                  void syncDropLikesCountForAdmin(d.id, res.count);
                }
              }
            } else {
              const myLikeSnap = await getDoc(doc(db, 'likes', d.id, 'users', fbUser.uid)).catch(() => null);
              likesByDropId.set(d.id, {
                count: docCount,
                likedByMe: Boolean(myLikeSnap?.exists()),
              });
            }
          })
        );
      }

      const publisherTotalsMap = new Map<string, { uploadsCount: number; totalLikes: number }>();
      for (const d of snap.docs) {
        const data = d.data() as Record<string, unknown>;
        if (data.status === 'disabled') continue;
        const pubId = typeof data.publisherId === 'string' ? data.publisherId : '';
        if (!pubId) continue;
        const likesInfo = likesByDropId.get(d.id);
        const docCount =
          likesInfo?.count ??
          (typeof data.likesCount === 'number' && Number.isFinite(data.likesCount)
            ? Math.max(0, Math.floor(data.likesCount))
            : 0);
        const cur = publisherTotalsMap.get(pubId) || { uploadsCount: 0, totalLikes: 0 };
        cur.uploadsCount += 1;
        cur.totalLikes += docCount;
        publisherTotalsMap.set(pubId, cur);
      }

      const result = snap.docs
        .map((d) => {
          const data = d.data() as Record<string, unknown>;
          const pubId = typeof data.publisherId === 'string' ? data.publisherId : '';
          return mapDocToDropItem(
            d.id,
            data,
            profiles,
            likesByDropId.get(d.id),
            pubId ? publisherTotalsMap.get(pubId) : undefined
          );
        })
        .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt.localeCompare(a.createdAt));

      if (!includeDisabled) {
        dropsCache = { data: result, uid: fbUser.uid, expiresAt: Date.now() + DROPS_CACHE_TTL_MS };
      }
      return result;
    } catch {
      return [];
    }
  };

  if (includeDisabled) {
    return runFetch();
  }
  dropsInFlight = runFetch().finally(() => {
    dropsInFlight = null;
  });
  return dropsInFlight;
}

export async function loadDropByIdFromFirestore(dropId: string): Promise<DropItem | null> {
  const fbUser = auth.currentUser;
  if (!fbUser || !VALID_DOC_ID.test(dropId)) return null;
  try {
    const snap = await getDoc(doc(db, 'drops', dropId));
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    const profiles: Record<string, CloudPublicProfile> = {};
    const publisherId = typeof data.publisherId === 'string' ? data.publisherId : '';
    const [pubSnap, likesRes] = await Promise.all([
      publisherId && VALID_DOC_ID.test(publisherId)
        ? getDoc(doc(db, 'publicProfiles', publisherId)).catch(() => null)
        : Promise.resolve(null),
      loadLikesFromFirestore(dropId).catch(() => ({ count: 0, likedByMe: false, ok: false })),
    ]);
    if (pubSnap?.exists()) {
      const p = pubSnap.data() as Record<string, unknown>;
      profiles[publisherId] = mapDocToPublicProfile(publisherId, p);
    }
    const docCount =
      typeof data.likesCount === 'number' && Number.isFinite(data.likesCount)
        ? Math.max(0, Math.floor(data.likesCount))
        : 0;
    const likesInfo = likesRes.ok
      ? { count: Math.max(likesRes.count, docCount), likedByMe: likesRes.likedByMe }
      : { count: docCount, likedByMe: false };
    return mapDocToDropItem(snap.id, data, profiles, likesInfo);
  } catch {
    return null;
  }
}

export async function loadAllCloudCatalog(): Promise<{
  config: CloudAppConfig | null;
  products: CloudStoreProduct[];
  giveaways: CloudGiveaway[];
  drops: DropItem[];
  publicProfiles: CloudPublicProfile[];
}> {
  const config = await loadConfigFromFirestore();
  let products: CloudStoreProduct[] = [];
  let giveaways: CloudGiveaway[] = [];
  let drops: DropItem[] = [];
  let publicProfiles: CloudPublicProfile[] = [];

  if (auth.currentUser) {
    try {
      const pSnap = await getDocs(query(collection(db, 'products'), limit(100)));
      products = pSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<CloudStoreProduct, 'id'>),
      }));
    } catch {
      // Safe fallback when offline or unauthenticated
    }

    try {
      const gSnap = await getDocs(query(collection(db, 'giveaways'), limit(100)));
      giveaways = gSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<CloudGiveaway, 'id'>),
      }));
    } catch {
      // Safe fallback when offline or unauthenticated
    }

    try {
      const profilesMap = await loadPublicProfilesFromFirestore();
      publicProfiles = Object.values(profilesMap);
      const isAdminUser = isOwnerEmail(auth.currentUser.email);
      const dSnap = await getDocs(
        isAdminUser
          ? query(collection(db, 'drops'), limit(200))
          : query(collection(db, 'drops'), where('status', '==', 'active'), limit(150))
      );
      drops = dSnap.docs.map((d) =>
        mapDocToDropItem(d.id, d.data() as Record<string, unknown>, profilesMap)
      );
    } catch {
      // Safe fallback when offline or unauthenticated
    }
  }

  return { config, products, giveaways, drops, publicProfiles };
}

export async function checkCloudUnlockCredentials(
  dropId: string,
  publisherId?: string
): Promise<{ accountUsername: string; accountPassword: string; instructions: string } | null> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !VALID_DOC_ID.test(dropId)) return null;
  try {
    const isAdminUser = isOwnerEmail(fbUser.email);
    const isPublisher = Boolean(publisherId && publisherId === fbUser.uid);
    if (!isAdminUser && !isPublisher) {
      const unlockSnap = await getDoc(doc(db, 'users', fbUser.uid, 'unlocks', dropId));
      if (!unlockSnap.exists()) return null;
    }
    const secretSnap = await getDoc(doc(db, 'dropSecrets', dropId));
    if (!secretSnap.exists()) return null;
    const d = secretSnap.data() as Record<string, unknown>;
    const accountUsername = typeof d.steamUsername === 'string' ? d.steamUsername : '';
    const accountPassword = typeof d.steamPassword === 'string' ? d.steamPassword : '';
    if (!accountUsername || !accountPassword) return null;
    return {
      accountUsername,
      accountPassword,
      instructions: typeof d.instructions === 'string' ? d.instructions : '',
    };
  } catch {
    return null;
  }
}

export async function loadDropSecretsForAdmin(
  dropIds: string[]
): Promise<Array<{ dropId: string; steamUsername: string; steamPassword: string; instructions: string }>> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !isOwnerEmail(fbUser.email)) return [];
  const results: Array<{ dropId: string; steamUsername: string; steamPassword: string; instructions: string }> = [];
  const validIds = dropIds.filter((id) => VALID_DOC_ID.test(id)).slice(0, 200);
  await Promise.allSettled(
    validIds.map(async (dropId) => {
      try {
        const snap = await getDoc(doc(db, 'dropSecrets', dropId));
        if (!snap.exists()) return;
        const d = snap.data() as Record<string, unknown>;
        const steamUsername = typeof d.steamUsername === 'string' ? d.steamUsername : '';
        const steamPassword = typeof d.steamPassword === 'string' ? d.steamPassword : '';
        if (steamUsername && steamPassword) {
          results.push({
            dropId,
            steamUsername,
            steamPassword,
            instructions: typeof d.instructions === 'string' ? d.instructions : '',
          });
        }
      } catch {
        // skip inaccessible secret
      }
    })
  );
  return results;
}

export async function purgeLegacyDropsWithoutSecretsFromFirestore(): Promise<number> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !isOwnerEmail(fbUser.email)) return 0;
  let purged = 0;
  try {
    const snap = await getDocs(query(collection(db, 'drops'), limit(200)));
    await Promise.allSettled(
      snap.docs.map(async (d) => {
        if (!VALID_DOC_ID.test(d.id)) return;
        const secretSnap = await getDoc(doc(db, 'dropSecrets', d.id)).catch(() => null);
        const sData = secretSnap?.exists() ? (secretSnap.data() as Record<string, unknown>) : null;
        const hasCreds =
          Boolean(sData) &&
          typeof sData?.steamUsername === 'string' &&
          sData.steamUsername.trim().length > 0 &&
          typeof sData?.steamPassword === 'string' &&
          sData.steamPassword.length > 0;
        if (!hasCreds) {
          await deleteDoc(doc(db, 'drops', d.id));
          if (secretSnap?.exists()) {
            await deleteDoc(doc(db, 'dropSecrets', d.id)).catch(() => {});
          }
          purged += 1;
        }
      })
    );
  } catch {
    return purged;
  }
  return purged;
}

export async function wipeAllDropsFromFirestore(): Promise<number> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !isOwnerEmail(fbUser.email)) {
    throw new Error('Owner authentication required.');
  }
  let deleted = 0;
  const snap = await getDocs(query(collection(db, 'drops'), limit(200)));
  await Promise.allSettled(
    snap.docs.map(async (d) => {
      if (!VALID_DOC_ID.test(d.id)) return;
      await deleteDoc(doc(db, 'drops', d.id));
      await deleteDoc(doc(db, 'dropSecrets', d.id)).catch(() => {});
      const commentSnap = await getDocs(query(collection(db, 'comments', d.id, 'items'), limit(200))).catch(() => null);
      if (commentSnap) {
        await Promise.allSettled(commentSnap.docs.map((c) => deleteDoc(doc(db, 'comments', d.id, 'items', c.id))));
      }
      deleted += 1;
    })
  );
  return deleted;
}

function toReferralIso(val: unknown): string {
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate?: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string' && val) return val;
  return new Date().toISOString();
}

function mapFirestoreReferral(id: string, data: Record<string, unknown>): ReferralRecordItem {
  const rawStatus = typeof data.status === 'string' ? data.status : '';
  const status: ReferralQualificationStatus =
    rawStatus === 'qualified' || rawStatus === 'rejected' ? rawStatus : 'pending_return';
  const createdAt = toReferralIso(data.createdAt);
  const qualifiedAt = data.qualifiedAt ? toReferralIso(data.qualifiedAt) : null;
  return {
    id,
    inviterUid: typeof data.inviterUid === 'string' ? data.inviterUid : '',
    inviteeUid: typeof data.inviteeUid === 'string' ? data.inviteeUid : id,
    inviteeName: typeof data.inviteeName === 'string' ? data.inviteeName : 'Member',
    rewardPts: typeof data.inviterRewardPts === 'number' ? data.inviterRewardPts : 15,
    status,
    signupDayUtc: typeof data.signupDayUtc === 'string' ? data.signupDayUtc : createdAt.slice(0, 10),
    qualifiedDayUtc: typeof data.qualifiedDayUtc === 'string' ? data.qualifiedDayUtc : null,
    qualifiedAt,
    rejectReason: typeof data.rejectReason === 'string' ? data.rejectReason : null,
    createdAt,
  };
}

function mapFirestoreReferralPayout(id: string, data: Record<string, unknown>): ReferralPayoutItem {
  const rawStatus = typeof data.status === 'string' ? data.status : '';
  const status: ReferralPayoutStatus =
    rawStatus === 'paid' || rawStatus === 'rejected' ? rawStatus : 'pending';
  return {
    id,
    inviterUid: typeof data.inviterUid === 'string' ? data.inviterUid : '',
    inviterName: typeof data.inviterName === 'string' ? data.inviterName : 'Member',
    inviterEmail: typeof data.inviterEmail === 'string' ? data.inviterEmail : '',
    cycleNumber: Math.max(1, Number(data.cycleNumber) || 1),
    amountUsd: typeof data.amountUsd === 'number' ? data.amountUsd : 5,
    qualifiedCount: typeof data.qualifiedCount === 'number' ? data.qualifiedCount : 1000,
    status,
    payoutMethod: typeof data.payoutMethod === 'string' ? data.payoutMethod : '',
    rejectReason: typeof data.rejectReason === 'string' ? data.rejectReason : null,
    createdAt: toReferralIso(data.createdAt),
    reviewedAt: data.reviewedAt ? toReferralIso(data.reviewedAt) : null,
    reviewedBy: typeof data.reviewedBy === 'string' ? data.reviewedBy : null,
  };
}

export async function recordReferralInFirestore(params: {
  inviterUid: string;
  inviteeUid: string;
  referralCode: string;
  inviteeName: string;
  status?: 'pending_return' | 'rejected';
  signupDayUtc?: string;
  emailHash?: string;
  deviceHash?: string;
  rejectReason?: string | null;
}): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || fbUser.uid !== params.inviteeUid) return;
  if (!VALID_DOC_ID.test(params.inviterUid) || !VALID_DOC_ID.test(params.inviteeUid)) return;
  if (params.inviterUid === params.inviteeUid) return;
  const code = params.referralCode.trim().slice(0, 32);
  const name = params.inviteeName.trim().slice(0, 32) || 'Member';
  if (code.length < 3) return;
  const status = params.status === 'rejected' ? 'rejected' : 'pending_return';
  const signupDayUtc =
    params.signupDayUtc && params.signupDayUtc.length === 10
      ? params.signupDayUtc
      : new Date().toISOString().slice(0, 10);
  try {
    const payload: Record<string, unknown> = {
      inviterUid: params.inviterUid,
      inviteeUid: params.inviteeUid,
      referralCode: code,
      inviteeName: name,
      inviterRewardPts: status === 'rejected' ? 0 : 15,
      inviteeRewardPts: status === 'rejected' ? 0 : 10,
      status,
      signupDayUtc,
      createdAt: serverTimestamp(),
    };
    if (params.emailHash && params.emailHash.length <= 64) {
      payload.emailHash = params.emailHash;
    }
    if (params.deviceHash && params.deviceHash.length <= 64) {
      payload.deviceHash = params.deviceHash;
    }
    if (params.rejectReason) {
      payload.rejectReason = params.rejectReason.slice(0, 240);
    }
    await setDoc(doc(db, 'referrals', params.inviteeUid), payload);
  } catch {
    // Ignore if already recorded or rules deny duplicate
  }
}

export async function loadMyReferralFromFirestore(inviteeUid: string): Promise<ReferralRecordItem | null> {
  const fbUser = auth.currentUser;
  if (!fbUser || !VALID_DOC_ID.test(inviteeUid)) return null;
  if (fbUser.uid !== inviteeUid && !isOwnerEmail(fbUser.email)) return null;
  try {
    const snap = await getDoc(doc(db, 'referrals', inviteeUid));
    if (!snap.exists()) return null;
    return mapFirestoreReferral(snap.id, snap.data() as Record<string, unknown>);
  } catch {
    return null;
  }
}

export async function qualifyReferralInFirestore(
  inviteeUid: string,
  qualifiedDayUtc: string
): Promise<boolean> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || fbUser.uid !== inviteeUid) return false;
  if (!VALID_DOC_ID.test(inviteeUid) || qualifiedDayUtc.length !== 10) return false;
  try {
    await updateDoc(doc(db, 'referrals', inviteeUid), {
      status: 'qualified',
      qualifiedDayUtc,
      qualifiedAt: serverTimestamp(),
    });
    return true;
  } catch {
    return false;
  }
}

export async function loadInviterReferralsFromFirestore(
  inviterUid: string
): Promise<ReferralRecordItem[]> {
  const fbUser = auth.currentUser;
  if (!fbUser || !VALID_DOC_ID.test(inviterUid)) return [];
  if (fbUser.uid !== inviterUid && !isOwnerEmail(fbUser.email)) return [];
  try {
    const snap = await getDocs(
      query(collection(db, 'referrals'), where('inviterUid', '==', inviterUid), limit(2500))
    );
    return snap.docs
      .map((d) => mapFirestoreReferral(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  } catch {
    return [];
  }
}

export async function createReferralPayoutInFirestore(params: {
  id: string;
  inviterUid: string;
  inviterName: string;
  inviterEmail?: string;
  cycleNumber: number;
  payoutMethod?: string;
}): Promise<boolean> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) return false;
  if (!VALID_DOC_ID.test(params.id) || !VALID_DOC_ID.test(params.inviterUid)) return false;
  if (fbUser.uid !== params.inviterUid && !isOwnerEmail(fbUser.email)) return false;
  try {
    const ref = doc(db, 'referralPayouts', params.id);
    const existing = await getDoc(ref).catch(() => null);
    if (existing?.exists()) return false;
    await setDoc(ref, {
      inviterUid: params.inviterUid,
      inviterName: (params.inviterName || 'Member').trim().slice(0, 40) || 'Member',
      inviterEmail: (params.inviterEmail || fbUser.email || '').trim().slice(0, 254),
      cycleNumber: Math.max(1, Math.floor(params.cycleNumber)),
      amountUsd: 5,
      qualifiedCount: 1000,
      status: 'pending',
      payoutMethod: (params.payoutMethod || '').trim().slice(0, 160),
      rejectReason: null,
      createdAt: serverTimestamp(),
      reviewedAt: null,
      reviewedBy: null,
    });
    return true;
  } catch {
    return false;
  }
}

export async function loadMyReferralPayoutsFromFirestore(
  inviterUid: string
): Promise<ReferralPayoutItem[]> {
  const fbUser = auth.currentUser;
  if (!fbUser || !VALID_DOC_ID.test(inviterUid)) return [];
  if (fbUser.uid !== inviterUid && !isOwnerEmail(fbUser.email)) return [];
  try {
    const snap = await getDocs(
      query(collection(db, 'referralPayouts'), where('inviterUid', '==', inviterUid), limit(100))
    );
    return snap.docs
      .map((d) => mapFirestoreReferralPayout(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  } catch {
    return [];
  }
}

export async function loadReferralPayoutMethodFromFirestore(uid: string): Promise<string> {
  const fbUser = auth.currentUser;
  if (!fbUser || !VALID_DOC_ID.test(uid)) return '';
  if (fbUser.uid !== uid && !isOwnerEmail(fbUser.email)) return '';
  try {
    const snap = await getDoc(doc(db, 'referralSettings', uid));
    if (!snap.exists()) return '';
    const raw = (snap.data() as Record<string, unknown>).payoutMethod;
    return typeof raw === 'string' ? raw : '';
  } catch {
    return '';
  }
}

export async function saveReferralPayoutMethodInFirestore(
  uid: string,
  payoutMethod: string
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || fbUser.uid !== uid || !VALID_DOC_ID.test(uid)) return;
  const cleaned = payoutMethod.trim().slice(0, 160);
  try {
    await setDoc(doc(db, 'referralSettings', uid), {
      uid,
      payoutMethod: cleaned,
      updatedAt: serverTimestamp(),
    });
    // Also mirror payout method onto any still-pending payout requests for admin convenience
    const payoutsSnap = await getDocs(
      query(collection(db, 'referralPayouts'), where('inviterUid', '==', uid), limit(50))
    );
    await Promise.allSettled(
      payoutsSnap.docs
        .filter((d) => (d.data() as Record<string, unknown>).status === 'pending')
        .map((d) => updateDoc(doc(db, 'referralPayouts', d.id), { payoutMethod: cleaned }))
    );
  } catch {
    // ignore transient Firestore write failure
  }
}

export async function loadAdminReferralsFromFirestore(): Promise<{
  referrals: ReferralRecordItem[];
  payouts: ReferralPayoutItem[];
}> {
  const fbUser = auth.currentUser;
  if (!fbUser || !isOwnerEmail(fbUser.email)) return { referrals: [], payouts: [] };
  const [refSnap, paySnap] = await Promise.all([
    getDocs(query(collection(db, 'referrals'), limit(2000))).catch(() => null),
    getDocs(query(collection(db, 'referralPayouts'), limit(500))).catch(() => null),
  ]);
  const referrals = refSnap
    ? refSnap.docs
        .map((d) => mapFirestoreReferral(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    : [];
  const payouts = paySnap
    ? paySnap.docs
        .map((d) => mapFirestoreReferralPayout(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => {
          if (a.status === 'pending' && b.status !== 'pending') return -1;
          if (a.status !== 'pending' && b.status === 'pending') return 1;
          return Date.parse(b.createdAt) - Date.parse(a.createdAt);
        })
    : [];
  return { referrals, payouts };
}

export async function reviewReferralPayoutInFirestore(params: {
  payoutId: string;
  action: 'paid' | 'rejected';
  reason?: string;
  reviewerEmail?: string;
}): Promise<boolean> {
  const fbUser = auth.currentUser;
  if (!fbUser || !isOwnerEmail(fbUser.email) || !VALID_DOC_ID.test(params.payoutId)) return false;
  try {
    await updateDoc(doc(db, 'referralPayouts', params.payoutId), {
      status: params.action,
      rejectReason: params.action === 'rejected' ? (params.reason || 'Failed review').slice(0, 240) : null,
      reviewedAt: serverTimestamp(),
      reviewedBy: (params.reviewerEmail || fbUser.email || '').slice(0, 254),
    });
    return true;
  } catch {
    return false;
  }
}

export async function moderateReferralInFirestore(params: {
  inviteeUid: string;
  status: ReferralQualificationStatus;
  rejectReason?: string | null;
}): Promise<boolean> {
  const fbUser = auth.currentUser;
  if (!fbUser || !isOwnerEmail(fbUser.email) || !VALID_DOC_ID.test(params.inviteeUid)) return false;
  try {
    await updateDoc(doc(db, 'referrals', params.inviteeUid), {
      status: params.status,
      rejectReason: params.status === 'rejected' ? (params.rejectReason || 'Admin moderation').slice(0, 240) : null,
    });
    return true;
  } catch {
    return false;
  }
}
export async function loadProductsFromFirestore(): Promise<CloudStoreProduct[]> {
  if (!auth.currentUser) return [];
  try {
    const pSnap = await getDocs(query(collection(db, 'products'), limit(150)));
    return pSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<CloudStoreProduct, 'id'>),
    }));
  } catch {
    return [];
  }
}

export async function loadGiveawaysFromFirestore(): Promise<CloudGiveaway[]> {
  if (!auth.currentUser) return [];
  try {
    const gSnap = await getDocs(query(collection(db, 'giveaways'), limit(150)));
    return gSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<CloudGiveaway, 'id'>),
    }));
  } catch {
    return [];
  }
}

export interface CloudAdminUserRow {
  id: string;
  email: string;
  username: string;
  displayName?: string;
  plan: 'free' | 'premium' | 'pro';
  planUntil?: string | null;
  role: 'user' | 'mod' | 'admin';
  xp: number;
  level: number;
  points: number;
  disabled: boolean;
  createdAt: string;
  lastLoginAt: string;
  updatedAt: string;
}

function mapAdminUserDoc(id: string, data: Record<string, unknown>): CloudAdminUserRow {
  const rawXp = Math.max(1, Math.floor(Number(data.xp) || 1));
  const rawLevel = Math.max(1, Math.floor(Number(data.level) || Math.floor(rawXp / 100) + 1));
  const createdAt = toOptionalIsoString(data.createdAt);
  const updatedAt = toOptionalIsoString(data.updatedAt) || createdAt;
  const lastLoginAt = toOptionalIsoString(data.lastLoginAt) || updatedAt || createdAt;
  return {
    id,
    email: typeof data.email === 'string' ? data.email : '',
    username: typeof data.username === 'string' ? data.username : 'Member',
    displayName: typeof data.displayName === 'string' ? data.displayName : '',
    plan: data.plan === 'pro' ? 'pro' : data.plan === 'premium' ? 'premium' : 'free',
    planUntil: typeof data.planUntil === 'string' ? data.planUntil : null,
    role: data.role === 'admin' ? 'admin' : data.role === 'mod' ? 'mod' : 'user',
    xp: Math.max(rawXp, rawLevel > 1 ? (rawLevel - 1) * 100 : 1),
    level: rawLevel,
    points: Math.max(0, Math.floor(Number(data.points) || 0)),
    disabled: Boolean(data.disabled),
    createdAt,
    lastLoginAt,
    updatedAt,
  };
}

function sortAdminUsersByNewest(rows: CloudAdminUserRow[]): CloudAdminUserRow[] {
  return [...rows].sort((a, b) => {
    const tA = a.createdAt ? Date.parse(a.createdAt) || 0 : 0;
    const tB = b.createdAt ? Date.parse(b.createdAt) || 0 : 0;
    return tB - tA;
  });
}

export async function recordUserLoginTimestamp(uid: string): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || fbUser.uid !== uid || !VALID_DOC_ID.test(uid)) return;
  try {
    await updateDoc(doc(db, 'users', uid), {
      lastLoginAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // non-fatal if profile doc is not yet initialized
  }
}

export async function loadUsersForAdminFromFirestore(): Promise<CloudAdminUserRow[]> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !isOwnerEmail(fbUser.email)) return [];
  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(500)));
    return sortAdminUsersByNewest(
      snap.docs.map((d) => mapAdminUserDoc(d.id, d.data() as Record<string, unknown>))
    );
  } catch {
    return [];
  }
}

export function subscribeToAdminUsers(
  onUsers: (users: CloudAdminUserRow[]) => void
): () => void {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !isOwnerEmail(fbUser.email)) {
    return () => {};
  }
  return onSnapshot(
    query(collection(db, 'users'), limit(500)),
    (snap) => {
      const rows = sortAdminUsersByNewest(
        snap.docs.map((d) => mapAdminUserDoc(d.id, d.data() as Record<string, unknown>))
      );
      onUsers(rows);
    },
    (error) => {
      console.warn('Firestore admin users listener warning:', error);
    }
  );
}

export async function deleteCommentFromFirestore(dropId: string, commentId: string): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !isOwnerEmail(fbUser.email)) return;
  if (!VALID_DOC_ID.test(dropId) || !VALID_DOC_ID.test(commentId)) return;
  try {
    await deleteDoc(doc(db, 'comments', dropId, 'items', commentId));
  } catch {
    // non-fatal
  }
}

export async function deleteUserFromFirestore(uid: string): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !isOwnerEmail(fbUser.email)) return;
  if (!VALID_DOC_ID.test(uid)) return;
  await Promise.allSettled([
    deleteDoc(doc(db, 'users', uid)),
    deleteDoc(doc(db, 'publicProfiles', uid)),
  ]);
}

export function subscribeToUserProfile(
  uid: string,
  onUpdate: (profile: FirestoreUserProfile) => void
): () => void {
  if (!VALID_DOC_ID.test(uid)) return () => {};
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      if (!snap.exists()) return;
      onUpdate(snap.data() as FirestoreUserProfile);
    },
    (error) => {
      console.warn('Firestore user listener warning:', error);
    }
  );
}

export function subscribeToAppConfig(onUpdate: (cfg: CloudAppConfig) => void): () => void {
  return onSnapshot(
    doc(db, 'config', 'app'),
    (snap) => {
      if (!snap.exists()) return;
      onUpdate(parseCloudAppConfig(snap.data() as Record<string, unknown>));
    },
    (error) => {
      console.warn('Firestore config listener warning:', error);
    }
  );
}

type FirestoreNotifType = Exclude<NotificationType, 'store_order_admin'>;

function makeSafeNotifId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
}

function makeDeterministicId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
}

export async function saveNotificationToFirestore(params: {
  id?: string;
  recipientUid: string;
  actorUid?: string;
  actorName?: string;
  type: FirestoreNotifType;
  title: string;
  body: string;
  pointsDelta?: number;
  dropId?: string;
  itemTitle?: string;
}): Promise<boolean> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) return false;
  const recipientUid = params.recipientUid;
  const actorUid = params.actorUid || fbUser.uid;
  if (!VALID_DOC_ID.test(recipientUid) || !VALID_DOC_ID.test(actorUid)) return false;

  const notifId = params.id ? makeDeterministicId(params.id) : makeSafeNotifId('n');
  if (!VALID_DOC_ID.test(notifId)) return false;

  const safeTitle = String(params.title || 'Notification').trim().slice(0, 120) || 'Notification';
  const safeBody = String(params.body || safeTitle).trim().slice(0, 400) || safeTitle;
  const payload: Record<string, unknown> = {
    recipientUid,
    actorUid,
    type: params.type,
    title: safeTitle,
    body: safeBody,
    read: false,
    createdAt: serverTimestamp(),
  };

  if (typeof params.actorName === 'string' && params.actorName.trim()) {
    payload.actorName = params.actorName.trim().slice(0, 40);
  }
  if (typeof params.pointsDelta === 'number' && Number.isFinite(params.pointsDelta)) {
    payload.pointsDelta = Math.max(-1_000_000, Math.min(1_000_000, Math.floor(params.pointsDelta)));
  }
  if (typeof params.dropId === 'string' && VALID_DOC_ID.test(params.dropId)) {
    payload.dropId = params.dropId;
  }
  if (typeof params.itemTitle === 'string' && params.itemTitle.trim()) {
    payload.itemTitle = params.itemTitle.trim().slice(0, 120);
  }

  try {
    const ref = doc(db, 'users', recipientUid, 'notifications', notifId);
    if (params.id) {
      const existing = await getDoc(ref).catch(() => null);
      if (existing?.exists()) return true;
    }
    await setDoc(ref, payload);
    return true;
  } catch (err) {
    console.warn('saveNotificationToFirestore warning:', err);
    return false;
  }
}

export async function recordDropSaleNotificationInFirestore(
  drop: DropItem,
  buyer: { id: string; username: string; displayName?: string }
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !VALID_DOC_ID.test(drop.id)) return;
  const buyerName = (buyer.displayName || buyer.username || 'Member').trim().slice(0, 40);
  const cost = Math.max(0, Math.floor(Number(drop.pointsCost) || 0));

  // Notify buyer (persistent receipt / points spent)
  await saveNotificationToFirestore({
    id: `buy_${drop.id}_${fbUser.uid}`,
    recipientUid: fbUser.uid,
    actorUid: fbUser.uid,
    actorName: buyerName,
    type: 'drop_buy',
    title: cost > 0 ? `Purchased Account (-${cost} pts)` : 'Account Unlocked (+15 XP)',
    body:
      cost > 0
        ? `You unlocked "${drop.title}" for ${cost} pts.`
        : `You unlocked "${drop.title}" and earned +15 XP.`,
    pointsDelta: cost > 0 ? -cost : 0,
    dropId: drop.id,
    itemTitle: drop.title,
  });

  // Notify publisher/seller who bought their account & points earned
  if (VALID_DOC_ID.test(drop.publisherId) && drop.publisherId !== fbUser.uid) {
    await saveNotificationToFirestore({
      id: `sale_${drop.id}_${fbUser.uid}`,
      recipientUid: drop.publisherId,
      actorUid: fbUser.uid,
      actorName: buyerName,
      type: 'drop_sale',
      title: cost > 0 ? `${buyerName} bought your account (+${cost} pts)` : `${buyerName} unlocked your account (+20 XP)`,
      body:
        cost > 0
          ? `${buyerName} unlocked "${drop.title}" for ${cost} pts (+20 XP).`
          : `${buyerName} unlocked "${drop.title}" (+20 XP).`,
      pointsDelta: cost,
      dropId: drop.id,
      itemTitle: drop.title,
    });
  }
}

export async function recordReferralNotificationInFirestore(params: {
  inviterUid: string;
  inviterName: string;
  inviteeUid: string;
  inviteeName: string;
  inviterPts: number;
  inviteePts: number;
}): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || fbUser.uid !== params.inviteeUid) return;
  const inviteeName = (params.inviteeName || 'Member').trim().slice(0, 40);
  const inviterName = (params.inviterName || 'Member').trim().slice(0, 40);

  await saveNotificationToFirestore({
    id: `ref_welcome_${fbUser.uid}`,
    recipientUid: fbUser.uid,
    actorUid: fbUser.uid,
    actorName: inviterName,
    type: 'referral_welcome',
    title: `Welcome Bonus: +${params.inviteePts} pts!`,
    body: `Joined with ${inviterName}'s invite code (+${params.inviteePts} pts).`,
    pointsDelta: params.inviteePts,
  });

  if (VALID_DOC_ID.test(params.inviterUid) && params.inviterUid !== fbUser.uid) {
    await saveNotificationToFirestore({
      id: `ref_${fbUser.uid}`,
      recipientUid: params.inviterUid,
      actorUid: fbUser.uid,
      actorName: inviteeName,
      type: 'referral',
      title: `${inviteeName} joined via your invite (+${params.inviterPts} pts)`,
      body: `${inviteeName} used your referral link. You earned +${params.inviterPts} pts!`,
      pointsDelta: params.inviterPts,
    });
  }
}

export async function recordStoreOrderInFirestore(params: {
  kind: 'store' | 'premium';
  productId: string;
  productTitle: string;
  pricePoints: number;
  buyerName: string;
}): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) return;
  const productId = makeDeterministicId(params.productId);
  if (!VALID_DOC_ID.test(productId)) return;

  const safeTitle = String(params.productTitle || 'Store Item').trim().slice(0, 120) || 'Store Item';
  const safeBuyer = String(params.buyerName || fbUser.displayName || 'Member').trim().slice(0, 40) || 'Member';
  const safePrice =
    params.kind === 'premium'
      ? 499
      : Math.max(0, Math.min(1_000_000, Math.floor(Number(params.pricePoints) || 0)));
  const orderId = makeSafeNotifId(params.kind === 'premium' ? 'prem' : 'ord');

  try {
    await setDoc(doc(db, 'storeOrders', orderId), {
      buyerUid: fbUser.uid,
      buyerName: safeBuyer,
      kind: params.kind,
      productId,
      productTitle: safeTitle,
      pricePoints: safePrice,
      status: 'pending',
      readByAdmin: false,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('recordStoreOrderInFirestore warning:', err);
  }

  await saveNotificationToFirestore({
    id: orderId,
    recipientUid: fbUser.uid,
    actorUid: fbUser.uid,
    actorName: safeBuyer,
    type: params.kind === 'premium' ? 'premium_buy' : 'store_buy',
    title:
      params.kind === 'premium'
        ? `Premium Activated (-${safePrice} pts)`
        : `Store Order Placed (-${safePrice} pts)`,
    body:
      params.kind === 'premium'
        ? `You activated "${safeTitle}" for ${safePrice} pts.`
        : `You redeemed "${safeTitle}" for ${safePrice} pts. Contact @omarr_rr1 on Telegram to claim if needed.`,
    pointsDelta: safePrice > 0 ? -safePrice : 0,
    itemTitle: safeTitle,
  });
}

export async function loadNotificationsFromFirestore(
  uid: string,
  isAdminUser: boolean
): Promise<{
  items: NotificationItem[];
  unreadNotifIds: string[];
  unreadOrderIds: string[];
  unreadCount: number;
}> {
  const fbUser = auth.currentUser;
  if (!fbUser || !VALID_DOC_ID.test(uid)) {
    return { items: [], unreadNotifIds: [], unreadOrderIds: [], unreadCount: 0 };
  }

  const items: NotificationItem[] = [];
  const unreadNotifIds: string[] = [];
  const unreadOrderIds: string[] = [];

  const [notifSnap, ordersSnap] = await Promise.all([
    getDocs(query(collection(db, 'users', uid, 'notifications'), limit(60))).catch(() => null),
    isAdminUser
      ? getDocs(query(collection(db, 'storeOrders'), limit(60))).catch(() => null)
      : Promise.resolve(null),
  ]);

  if (notifSnap) {
    for (const d of notifSnap.docs) {
      const data = d.data() as Record<string, unknown>;
      const isRead = Boolean(data.read);
      if (!isRead) unreadNotifIds.push(d.id);
      items.push({
        id: d.id,
        uid: typeof data.recipientUid === 'string' ? data.recipientUid : uid,
        title: typeof data.title === 'string' ? data.title : 'Notification',
        body: typeof data.body === 'string' ? data.body : '',
        createdAt: toIsoString(data.createdAt),
        read: isRead,
        type: (typeof data.type === 'string' ? data.type : 'system') as NotificationType,
        actorUid: typeof data.actorUid === 'string' ? data.actorUid : undefined,
        actorName: typeof data.actorName === 'string' ? data.actorName : undefined,
        pointsDelta:
          typeof data.pointsDelta === 'number' && Number.isFinite(data.pointsDelta)
            ? data.pointsDelta
            : undefined,
        dropId: typeof data.dropId === 'string' && data.dropId ? data.dropId : undefined,
        itemTitle: typeof data.itemTitle === 'string' && data.itemTitle ? data.itemTitle : undefined,
        source: 'cloud_notif',
      });
    }
  }

  if (ordersSnap && isAdminUser) {
    for (const d of ordersSnap.docs) {
      const data = d.data() as Record<string, unknown>;
      const buyerName = typeof data.buyerName === 'string' ? data.buyerName : 'Member';
      const buyerUid = typeof data.buyerUid === 'string' ? data.buyerUid : '';
      const productTitle = typeof data.productTitle === 'string' ? data.productTitle : 'Store Item';
      const pricePoints =
        typeof data.pricePoints === 'number' && Number.isFinite(data.pricePoints)
          ? Math.max(0, Math.floor(data.pricePoints))
          : 0;
      const isPremium = data.kind === 'premium';
      const isRead = Boolean(data.readByAdmin);
      if (!isRead) unreadOrderIds.push(d.id);

      items.push({
        id: `order_${d.id}`,
        uid,
        title: isPremium
          ? `${buyerName} bought Premium (${pricePoints} pts)`
          : `${buyerName} bought "${productTitle}" (${pricePoints} pts)`,
        body: isPremium
          ? `${buyerName} upgraded to Premium (30 days) for ${pricePoints} pts.`
          : `${buyerName} purchased "${productTitle}" from the Store for ${pricePoints} pts.`,
        createdAt: toIsoString(data.createdAt),
        read: isRead,
        type: 'store_order_admin',
        actorUid: buyerUid || undefined,
        actorName: buyerName,
        pointsDelta: pricePoints,
        itemTitle: productTitle,
        source: 'cloud_order',
      });
    }
  }

  items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return {
    items,
    unreadNotifIds,
    unreadOrderIds,
    unreadCount: unreadNotifIds.length + unreadOrderIds.length,
  };
}

export async function loadUnreadNotificationsCountFromFirestore(
  uid: string,
  isAdminUser: boolean
): Promise<number> {
  const fbUser = auth.currentUser;
  if (!fbUser || !VALID_DOC_ID.test(uid)) return 0;
  try {
    const [notifCountSnap, orderCountSnap] = await Promise.all([
      getCountFromServer(
        query(collection(db, 'users', uid, 'notifications'), where('read', '==', false))
      ).catch(() => null),
      isAdminUser
        ? getCountFromServer(
            query(collection(db, 'storeOrders'), where('readByAdmin', '==', false))
          ).catch(() => null)
        : Promise.resolve(null),
    ]);
    const n = notifCountSnap?.data().count ?? 0;
    const o = orderCountSnap?.data().count ?? 0;
    return Math.max(0, Math.floor(n + o));
  } catch {
    return 0;
  }
}

export async function markNotificationsReadInFirestore(
  uid: string,
  unreadNotifIds: string[],
  unreadOrderIds: string[],
  isAdminUser: boolean
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !VALID_DOC_ID.test(uid)) return;
  const tasks: Promise<unknown>[] = [];

  for (const id of unreadNotifIds.slice(0, 60)) {
    if (!VALID_DOC_ID.test(id)) continue;
    tasks.push(
      updateDoc(doc(db, 'users', uid, 'notifications', id), { read: true }).catch(() => {})
    );
  }
  if (isAdminUser) {
    for (const id of unreadOrderIds.slice(0, 60)) {
      if (!VALID_DOC_ID.test(id)) continue;
      tasks.push(
        updateDoc(doc(db, 'storeOrders', id), { readByAdmin: true }).catch(() => {})
      );
    }
  }
  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }
}

export interface ClaimedPayoutSummary {
  claimedCount: number;
  claimedPoints: number;
  claimedXp: number;
  newPoints?: number;
  newXp?: number;
  newLevel?: number;
}

export async function claimPendingSalePayoutsForSeller(
  sellerUid: string,
  candidateIds?: string[]
): Promise<ClaimedPayoutSummary> {
  const empty: ClaimedPayoutSummary = { claimedCount: 0, claimedPoints: 0, claimedXp: 0 };
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || fbUser.uid !== sellerUid || !VALID_DOC_ID.test(sellerUid)) {
    return empty;
  }

  let payoutIds: string[] = [];
  if (candidateIds && candidateIds.length > 0) {
    payoutIds = candidateIds.filter((id) => VALID_DOC_ID.test(id));
  } else {
    try {
      const snap = await getDocs(
        query(collection(db, 'salePayouts'), where('sellerUid', '==', sellerUid), limit(50))
      );
      payoutIds = snap.docs
        .filter((d) => {
          const data = d.data() as Record<string, unknown>;
          return data.claimed === false && Number(data.pointsAmount) > 0;
        })
        .map((d) => d.id);
    } catch (err) {
      console.warn('claimPendingSalePayoutsForSeller query warning:', err);
      return empty;
    }
  }

  if (payoutIds.length === 0) return empty;

  const userRef = doc(db, 'users', sellerUid);
  const pubRef = doc(db, 'publicProfiles', sellerUid);
  let claimedCount = 0;
  let claimedPoints = 0;
  let claimedXp = 0;
  let lastPoints: number | undefined;
  let lastXp: number | undefined;
  let lastLevel: number | undefined;

  for (const payoutId of payoutIds) {
    if (!VALID_DOC_ID.test(payoutId)) continue;
    const payoutRef = doc(db, 'salePayouts', payoutId);
    try {
      const result = await runTransaction(db, async (tx) => {
        const [payoutSnap, userSnap, pubSnap] = await Promise.all([
          tx.get(payoutRef),
          tx.get(userRef),
          tx.get(pubRef),
        ]);
        if (!payoutSnap.exists() || !userSnap.exists()) return null;
        const pData = payoutSnap.data() as Record<string, unknown>;
        if (pData.sellerUid !== sellerUid || pData.claimed !== false) return null;
        const amount = Math.max(0, Math.floor(Number(pData.pointsAmount) || 0));
        if (amount <= 0) return null;

        const uData = userSnap.data() as Record<string, unknown>;
        const currentPoints = Math.max(0, Math.floor(Number(uData.points) || 0));
        const currentXp = Math.max(1, Math.floor(Number(uData.xp) || 1));
        const currentLevel = Math.max(1, Math.floor(Number(uData.level) || 1));

        const nextPoints = currentPoints + amount;
        const nextXp = currentXp + 20;
        const nextLevel = Math.max(currentLevel, Math.floor(nextXp / 100) + 1);

        tx.update(payoutRef, {
          claimed: true,
          claimedAt: serverTimestamp(),
        });
        tx.update(userRef, {
          points: nextPoints,
          xp: nextXp,
          level: nextLevel,
          updatedAt: serverTimestamp(),
        });
        if (pubSnap.exists()) {
          tx.update(pubRef, {
            points: nextPoints,
            xp: nextXp,
            level: nextLevel,
            updatedAt: serverTimestamp(),
          });
        }

        return { amount, nextPoints, nextXp, nextLevel };
      });

      if (result) {
        claimedCount += 1;
        claimedPoints += result.amount;
        claimedXp += 20;
        lastPoints = result.nextPoints;
        lastXp = result.nextXp;
        lastLevel = result.nextLevel;
      }
    } catch (err) {
      console.warn('claimPendingSalePayoutsForSeller tx warning:', err);
    }
  }

  return {
    claimedCount,
    claimedPoints,
    claimedXp,
    newPoints: lastPoints,
    newXp: lastXp,
    newLevel: lastLevel,
  };
}

export function subscribeToPendingSalePayouts(
  sellerUid: string,
  onPendingIds: (ids: string[]) => void
): () => void {
  if (!VALID_DOC_ID.test(sellerUid)) return () => {};
  const q = query(collection(db, 'salePayouts'), where('sellerUid', '==', sellerUid), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const pending = snap.docs
        .filter((d) => {
          const data = d.data() as Record<string, unknown>;
          return data.claimed === false && Number(data.pointsAmount) > 0;
        })
        .map((d) => d.id);
      if (pending.length > 0) {
        onPendingIds(pending);
      }
    },
    (error) => {
      console.warn('Firestore salePayouts listener warning:', error);
    }
  );
}

// ---------------- Drop Views Counter (Atomic +1) ----------------
export async function incrementDropViewsInFirestore(dropId: string): Promise<number | null> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !VALID_DOC_ID.test(dropId)) {
    return null;
  }
  const ref = doc(db, 'drops', dropId);
  try {
    const nextViews = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) return null;
      const data = snap.data() as Record<string, unknown>;
      if (data.status !== 'active') return null;
      const rawPrev = Number(data.views);
      const prev = Number.isFinite(rawPrev) && rawPrev >= 0 ? Math.floor(rawPrev) : 0;
      const next = Math.min(prev + 1, 100000000);
      if (next === prev) return prev;
      tx.update(ref, {
        views: next,
        updatedAt: serverTimestamp(),
      });
      return next;
    });
    return nextViews;
  } catch (err) {
    console.warn('incrementDropViewsInFirestore warning:', err);
    return null;
  }
}

// ---------------- Global Community Group Chat ----------------
export interface ChatProfileMeta {
  uid: string;
  username: string;
  displayName?: string;
  avatarUrl?: string;
  avatarFrame?: string;
  nameColor?: string;
  badge?: string;
  role: 'user' | 'mod' | 'admin';
  plan: 'free' | 'premium' | 'pro';
}

export async function loadPublicProfilesMapForChat(): Promise<Map<string, ChatProfileMeta>> {
  const map = new Map<string, ChatProfileMeta>();
  try {
    const q = query(collection(db, 'publicProfiles'), limit(200));
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      const data = d.data() as Record<string, unknown>;
      const roleRaw = data.role;
      const role: 'user' | 'mod' | 'admin' =
        roleRaw === 'admin' || roleRaw === 'mod' ? roleRaw : 'user';
      const planRaw = data.plan;
      const plan: 'free' | 'premium' | 'pro' =
        planRaw === 'pro' || planRaw === 'premium' ? planRaw : 'free';
      const username = typeof data.username === 'string' && data.username.trim() ? data.username.trim() : 'Member';
      map.set(d.id, {
        uid: d.id,
        username,
        displayName: typeof data.displayName === 'string' ? data.displayName : undefined,
        avatarUrl: typeof data.avatarUrl === 'string' && data.avatarUrl.trim() ? data.avatarUrl : undefined,
        avatarFrame:
          plan !== 'free' && typeof data.avatarFrame === 'string' && data.avatarFrame.trim()
            ? data.avatarFrame
            : undefined,
        nameColor: typeof data.nameColor === 'string' ? data.nameColor : undefined,
        badge: typeof data.badge === 'string' ? data.badge : undefined,
        role,
        plan,
      });
    }
  } catch (err) {
    console.warn('loadPublicProfilesMapForChat warning:', err);
  }
  return map;
}

export function subscribeGroupChat(
  onMessages: (items: GroupMessage[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const q = query(collection(db, 'groupChat'), orderBy('createdAt', 'desc'), limit(80));
  return onSnapshot(
    q,
    (snap) => {
      const items: GroupMessage[] = snap.docs
        .map((docSnap) => {
          const d = docSnap.data() as Record<string, unknown>;
          const roleRaw = d.role;
          const role: 'user' | 'mod' | 'admin' =
            roleRaw === 'admin' || roleRaw === 'mod' ? roleRaw : 'user';
          const planRaw = d.plan;
          const plan: 'free' | 'premium' | 'pro' =
            planRaw === 'pro' || planRaw === 'premium' ? planRaw : 'free';
          return {
            id: docSnap.id,
            uid: typeof d.uid === 'string' ? d.uid : '',
            username: typeof d.username === 'string' && d.username.trim() ? d.username.trim() : 'Member',
            displayName: typeof d.displayName === 'string' ? d.displayName : undefined,
            nameColor: typeof d.nameColor === 'string' ? d.nameColor : undefined,
            badge: typeof d.badge === 'string' ? d.badge : undefined,
            role,
            plan,
            text: typeof d.text === 'string' ? d.text : '',
            createdAt: toIsoString(d.createdAt),
          };
        })
        .reverse();
      onMessages(items);
    },
    (error) => {
      console.warn('subscribeGroupChat listener warning:', error);
      onError?.(error);
    }
  );
}

export async function sendGroupMessageToFirestore(
  sender: {
    id: string;
    username: string;
    displayName?: string;
    nameColor?: string;
    badge?: string;
    role: 'user' | 'mod' | 'admin';
    plan: 'free' | 'premium' | 'pro';
  },
  rawText: string
): Promise<GroupMessage> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) {
    throw new Error('Please sign in with a verified account to chat.');
  }
  const text = rawText.trim().slice(0, 800);
  if (!text) {
    throw new Error('Message cannot be empty.');
  }

  let authRole: 'user' | 'mod' | 'admin' = sender.role === 'admin' || sender.role === 'mod' ? sender.role : 'user';
  let authPlan: 'free' | 'premium' | 'pro' = sender.plan === 'pro' || sender.plan === 'premium' ? sender.plan : 'free';
  try {
    const userSnap = await getDoc(doc(db, 'users', fbUser.uid));
    if (userSnap.exists()) {
      const u = userSnap.data() as Record<string, unknown>;
      authRole = u.role === 'admin' || u.role === 'mod' ? u.role : 'user';
      authPlan = u.plan === 'pro' || u.plan === 'premium' ? u.plan : 'free';
    } else if (isOwnerEmail(fbUser.email)) {
      authRole = 'admin';
      authPlan = 'pro';
    }
  } catch (err) {
    if (isOwnerEmail(fbUser.email)) {
      authRole = 'admin';
      authPlan = 'pro';
    } else {
      handleFirestoreError(err, OperationType.GET, `users/${fbUser.uid}`);
    }
  }

  const username = (sender.username || 'Member').trim().slice(0, 32) || 'Member';
  const displayName = (sender.displayName || '').trim().slice(0, 32);
  const nameColor = (sender.nameColor || '').trim().slice(0, 32);
  const badge = (sender.badge || '').trim().slice(0, 24);
  const msgId = `gm_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const payload: Record<string, unknown> = {
    uid: fbUser.uid,
    username,
    role: authRole,
    plan: authPlan,
    text,
    createdAt: serverTimestamp(),
  };
  if (displayName) payload.displayName = displayName;
  if (nameColor) payload.nameColor = nameColor;
  if (badge) payload.badge = badge;

  try {
    await setDoc(doc(db, 'groupChat', msgId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `groupChat/${msgId}`);
  }

  return {
    id: msgId,
    uid: fbUser.uid,
    username,
    displayName: displayName || undefined,
    nameColor: nameColor || undefined,
    badge: badge || undefined,
    role: authRole,
    plan: authPlan,
    text,
    createdAt: new Date().toISOString(),
  };
}

export async function deleteGroupMessageFromFirestore(msgId: string): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !VALID_DOC_ID.test(msgId)) {
    throw new Error('Unauthorized.');
  }
  try {
    await deleteDoc(doc(db, 'groupChat', msgId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `groupChat/${msgId}`);
  }
}
