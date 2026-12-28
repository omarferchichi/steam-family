import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ShieldCheck,
  Settings,
  Package,
  ShoppingBag,
  Gift,
  Users,
  KeyRound,
  Pin,
  PinOff,
  Trash2,
  Pencil,
  Check,
  X,
  Plus,
  RefreshCw,
  Ban,
  CheckCircle2,
  Cloud,
  AlertTriangle,
  ImagePlus,
  Download,
  Upload,
  Copy,
  Megaphone,
  Search,
  Clock,
  UserPlus,
  RotateCcw,
  MessageSquare,
  Wallet,
} from 'lucide-react';
import type { AuthUser, DropItem, Lang } from '../types/steamdrop';
import { AdminChatSettingsTab } from '../components/admin/AdminChatSettingsTab';
import { AdminReferralsTab } from '../components/admin/AdminReferralsTab';
import { apiRequest } from '../lib/api';
import {
  OWNER_EMAIL,
  CO_OWNER_EMAIL,
  ADMIN_EMAILS,
  isOwnerEmail,
  saveConfigToFirestore,
  saveDropToFirestore,
  deleteDropFromFirestore,
  saveProductToFirestore,
  deleteProductFromFirestore,
  saveGiveawayToFirestore,
  deleteGiveawayFromFirestore,
  deleteUserFromFirestore,
  loadAllCloudCatalog,
  loadDropSecretsForAdmin,
  loadUsersForAdminFromFirestore,
  loadAdminReferralsFromFirestore,
  subscribeToAdminUsers,
  restoreFullBackupToFirestore,
  syncUserStatsToFirestore,
  type CloudAppConfig,
  type CloudStoreProduct,
  type CloudGiveaway,
  type CloudAdminUserRow,
  type FullBackupPayload,
} from '../lib/firebase';
import {
  OKX_PROMO_AUTHOR,
  OKX_PROMO_CODE,
  OKX_PROMO_POINTS,
  OKX_PROMO_TELEGRAM_URL,
  OKX_PROMO_TITLE,
  OKX_PROMO_URL,
} from '../components/SiteNewsPromo';

interface AdminDrop extends DropItem {
  status: 'active' | 'disabled';
  pinned: boolean;
}

interface AdminGiveaway extends CloudGiveaway {
  entriesCount?: number;
}

interface AdminUserRow {
  id: string;
  email: string;
  username: string;
  displayName?: string;
  plan: 'free' | 'premium' | 'pro';
  role: 'user' | 'mod' | 'admin';
  xp: number;
  level: number;
  points: number;
  disabled: boolean;
  createdAt: string;
  lastLoginAt?: string;
  updatedAt?: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function parseIsoMs(iso?: string): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

function formatExactTime(iso: string | undefined, ar: boolean): string {
  const ms = parseIsoMs(iso);
  if (!ms) return ar ? 'غير مسجل' : 'Not recorded';
  try {
    return new Date(ms).toLocaleString(ar ? 'ar-u-nu-latn' : 'en-GB', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso || '—';
  }
}

function formatRelativeTime(iso: string | undefined, ar: boolean, nowMs: number): string {
  const ms = parseIsoMs(iso);
  if (!ms) return '';
  const diffSec = Math.max(0, Math.floor((nowMs - ms) / 1000));
  if (diffSec < 60) return ar ? 'الآن' : 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return ar ? `منذ ${diffMin} د` : `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return ar ? `منذ ${diffHr} س` : `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return ar ? `منذ ${diffDay} ي` : `${diffDay}d ago`;
  const diffMo = Math.floor(diffDay / 30);
  return ar ? `منذ ${diffMo} ش` : `${diffMo}mo ago`;
}

interface AdminOverview {
  config: CloudAppConfig;
  drops: AdminDrop[];
  products: CloudStoreProduct[];
  giveaways: AdminGiveaway[];
  users: AdminUserRow[];
  stats: {
    usersCount: number;
    dropsCount: number;
    activeDropsCount: number;
    productsCount: number;
    giveawaysCount: number;
    commentsCount: number;
    codesCount: number;
  };
}

type TabId = 'settings' | 'chat' | 'referrals' | 'drops' | 'store' | 'giveaways' | 'users';

interface AdminPanelPageProps {
  lang: Lang;
  user: AuthUser;
  onBack: () => void;
  onOpenOwnerCodes: () => void;
  onConfigUpdated: (cfg: CloudAppConfig) => void;
  onDropsChanged: () => void;
  onUserUpdated?: (u: AuthUser) => void;
}

function compressBannerFile(file: File, ar: boolean): Promise<string> {
  return new Promise((resolve, reject) => {
    if (file.size > 5 * 1024 * 1024) {
      reject(new Error(ar ? 'حجم الصورة كبير جداً (الحد الأقصى 5MB).' : 'Image file is too large (max 5MB).'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(ar ? 'تعذّرت قراءة الصورة.' : 'Could not read image file.'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (file.type === 'image/gif' && file.size <= 350 * 1024 && result.startsWith('data:image/gif;base64,')) {
        resolve(result);
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error(ar ? 'الملف المحدد ليس صورة صالحة.' : 'Selected file is not a valid image.'));
      img.onload = () => {
        const maxW = 960;
        const maxH = 480;
        const scale = Math.min(1, maxW / Math.max(1, img.width), maxH / Math.max(1, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error(ar ? 'تعذّرت معالجة الصورة.' : 'Could not process image.'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        let encoded = canvas.toDataURL('image/webp', 0.84);
        if (!encoded.startsWith('data:image/webp;base64,')) {
          encoded = canvas.toDataURL('image/jpeg', 0.84);
        }
        if (encoded.length > 680_000) {
          encoded = canvas.toDataURL('image/jpeg', 0.72);
        }
        resolve(encoded);
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
}

function AdminImagePicker({
  label,
  value,
  onChange,
  onError,
  ar,
}: {
  label: string;
  value: string;
  onChange: (val: string) => void;
  onError: (msg: string) => void;
  ar: boolean;
}) {
  return (
    <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-700/80 dark:bg-[#0F172A]/70">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300">
          <ImagePlus className="h-3.5 w-3.5 text-[#14C8A5]" />
          {label}
        </span>
        <div className="flex items-center gap-2">
          <label className="sd-press inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#14C8A5]/45 bg-[#14C8A5]/10 px-2.5 py-1 text-[11px] font-bold text-[#14C8A5] hover:bg-[#14C8A5]/20">
            <ImagePlus className="h-3.5 w-3.5" />
            <span>{ar ? 'رفع من الجهاز' : 'Upload Image'}</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                try {
                  const dataUrl = await compressBannerFile(file, ar);
                  onChange(dataUrl);
                } catch (err) {
                  onError(err instanceof Error ? err.message : ar ? 'فشل رفع الصورة.' : 'Image upload failed.');
                }
              }}
            />
          </label>
          {value && (
            <button
              type="button"
              onClick={() => onChange('')}
              className="inline-flex items-center gap-1 rounded-lg border border-red-500/40 px-2 py-1 text-[11px] font-bold text-red-400 hover:bg-red-500/10"
            >
              <Trash2 className="h-3 w-3" />
              {ar ? 'حذف الصورة' : 'Remove'}
            </button>
          )}
        </div>
      </div>
      <input
        value={value.startsWith('data:image/') ? '' : value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={
          value.startsWith('data:image/')
            ? ar
              ? 'تم رفع صورة من الجهاز (أو الصق رابطاً جديداً للاستبدال)'
              : 'Device image attached (or paste URL to replace)'
            : ar
            ? 'أو الصق رابط الصورة https://...'
            : 'Or paste image URL https://...'
        }
        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs outline-none focus:border-[#14C8A5] dark:border-slate-700 dark:bg-[#0F172A] dark:text-slate-200"
      />
      {value && (
        <div className="relative h-24 w-full overflow-hidden rounded-lg border border-slate-700/60 bg-slate-900">
          <img src={value} alt="" className="h-full w-full object-cover" />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
          <span className="absolute bottom-1.5 start-2 rounded bg-black/60 px-2 py-0.5 text-[10px] font-bold text-white">
            {ar ? 'معاينة الخلفية' : 'Background Preview'}
          </span>
        </div>
      )}
    </div>
  );
}

export function AdminPanelPage({
  lang,
  user,
  onBack,
  onOpenOwnerCodes,
  onConfigUpdated,
  onDropsChanged,
  onUserUpdated,
}: AdminPanelPageProps) {
  const ar = lang === 'ar';
  const [tab, setTab] = useState<TabId>('settings');
  const [openChatReportsCount, setOpenChatReportsCount] = useState(0);
  const [pendingReferralPayoutsCount, setPendingReferralPayoutsCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [data, setData] = useState<AdminOverview | null>(null);

  // Settings form
  const [announcement, setAnnouncement] = useState('');
  const [announcementImageUrl, setAnnouncementImageUrl] = useState('');
  const [telegramHandle, setTelegramHandle] = useState('@omarr_rr1');
  const [telegramUrl, setTelegramUrl] = useState('https://t.me/omarr_rr1');
  const [dailyLimit, setDailyLimit] = useState(5);
  const [reportThreshold, setReportThreshold] = useState(3);
  const [maintenanceMode, setMaintenanceMode] = useState(false);

  // Site News & Popup Promo controls
  const [promoEnabled, setPromoEnabled] = useState(true);
  const [promoShowPopup, setPromoShowPopup] = useState(true);
  const [promoTitle, setPromoTitle] = useState(OKX_PROMO_TITLE);
  const [promoAuthor, setPromoAuthor] = useState(OKX_PROMO_AUTHOR);
  const [promoPoints, setPromoPoints] = useState(OKX_PROMO_POINTS);
  const [promoUrl, setPromoUrl] = useState(OKX_PROMO_URL);
  const [promoCode, setPromoCode] = useState(OKX_PROMO_CODE);
  const [promoTelegram, setPromoTelegram] = useState(OKX_PROMO_TELEGRAM_URL);
  const [promoBody, setPromoBody] = useState('');

  // Users search, filter, sort & live new-member tracking
  const [userSearch, setUserSearch] = useState('');
  const [userFilter, setUserFilter] = useState<'all' | 'new24h' | 'active24h' | 'vip' | 'disabled'>('all');
  const [userSort, setUserSort] = useState<'newest' | 'lastLogin' | 'points' | 'level'>('newest');
  const [liveNewJoins, setLiveNewJoins] = useState<AdminUserRow[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const seenUserIdsRef = useRef<Set<string> | null>(null);

  // Inline drop edit
  const [editingDropId, setEditingDropId] = useState<string | null>(null);
  const [dropDraft, setDropDraft] = useState({ title: '', description: '', pointsCost: 0, instructions: '' });
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // New / Edit Product
  const [newProd, setNewProd] = useState({ title: '', category: 'VIP', pricePoints: 100, stockCount: 10, tag: 'HOT', description: '', imageUrl: '' });
  const [editingProdId, setEditingProdId] = useState<string | null>(null);
  const [prodDraft, setProdDraft] = useState({ title: '', pricePoints: 0, stockCount: 0, tag: '', description: '', imageUrl: '' });

  // New / Edit Giveaway
  const [newGw, setNewGw] = useState({ title: '', prize: '', maxEntries: 500, endsAt: 'Dec 31, 2027', taskLabel: 'Join Telegram @omarr_rr1', taskUrl: 'https://t.me/omarr_rr1', description: '', imageUrl: '' });
  const [editingGwId, setEditingGwId] = useState<string | null>(null);
  const [gwDraft, setGwDraft] = useState({ title: '', prize: '', description: '', imageUrl: '' });
  const [winnerDrafts, setWinnerDrafts] = useState<Record<string, string>>({});

  // User edit inline
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [userDraft, setUserDraft] = useState<{
    plan: 'free' | 'premium' | 'pro';
    points: number;
    xp: number;
    level: number;
  }>({
    plan: 'free',
    points: 0,
    xp: 1,
    level: 1,
  });

  // Backup & Old-Version Migration
  const [showPasteImport, setShowPasteImport] = useState(false);
  const [pasteJson, setPasteJson] = useState('');
  const [copiedExtractor, setCopiedExtractor] = useState(false);
  const [migrationSummary, setMigrationSummary] = useState<string | null>(null);

  const flash = (kind: 'ok' | 'err', text: string) => {
    setNotice({ kind, text });
    window.setTimeout(() => setNotice(null), 4000);
  };

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const [serverRes, cloud, cloudUsers, fsRefData] = await Promise.all([
        apiRequest<AdminOverview>('/api/admin/overview').catch(() => null),
        loadAllCloudCatalog().catch(() => null),
        loadUsersForAdminFromFirestore().catch(() => []),
        loadAdminReferralsFromFirestore().catch(() => ({ referrals: [], payouts: [] })),
      ]);
      setPendingReferralPayoutsCount(fsRefData.payouts.filter((p) => p.status === 'pending').length);

      const mergedConfig: CloudAppConfig = {
        dailyFreeUnlockLimit: cloud?.config?.dailyFreeUnlockLimit ?? serverRes?.config.dailyFreeUnlockLimit ?? 5,
        autoDisableReportThreshold: cloud?.config?.autoDisableReportThreshold ?? serverRes?.config.autoDisableReportThreshold ?? 3,
        telegramHandle: cloud?.config?.telegramHandle || serverRes?.config.telegramHandle || '@omarr_rr1',
        telegramUrl: cloud?.config?.telegramUrl || serverRes?.config.telegramUrl || 'https://t.me/omarr_rr1',
        announcement: cloud?.config?.announcement ?? serverRes?.config.announcement ?? '',
        announcementImageUrl: cloud?.config?.announcementImageUrl ?? serverRes?.config.announcementImageUrl ?? '',
        maintenanceMode: cloud?.config?.maintenanceMode ?? serverRes?.config.maintenanceMode ?? false,
        promoEnabled: cloud?.config?.promoEnabled !== false,
        promoShowPopup: cloud?.config?.promoShowPopup !== false,
        promoTitle: cloud?.config?.promoTitle || '',
        promoAuthor: cloud?.config?.promoAuthor || '',
        promoPoints: cloud?.config?.promoPoints,
        promoUrl: cloud?.config?.promoUrl || '',
        promoCode: cloud?.config?.promoCode || '',
        promoTelegram: cloud?.config?.promoTelegram || '',
        promoBody: cloud?.config?.promoBody || '',
      };

      const dropsMap = new Map<string, AdminDrop>();
      for (const d of serverRes?.drops || []) dropsMap.set(d.id, d);
      for (const cd of cloud?.drops || []) {
        const prev = dropsMap.get(cd.id);
        dropsMap.set(cd.id, {
          ...(prev || cd),
          ...cd,
          views: prev?.views ?? cd.views ?? 0,
          likesCount: Math.max(prev?.likesCount ?? 0, cd.likesCount ?? 0),
          commentsCount: Math.max(prev?.commentsCount ?? 0, cd.commentsCount ?? 0),
          reportsCount: prev?.reportsCount ?? cd.reportsCount ?? 0,
          status: cd.status === 'disabled' ? 'disabled' : 'active',
          pinned: Boolean(cd.pinned),
        });
      }
      const mergedDrops = Array.from(dropsMap.values()).sort(
        (a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt.localeCompare(a.createdAt)
      );

      const prodMap = new Map<string, CloudStoreProduct>();
      for (const p of serverRes?.products || []) prodMap.set(p.id, p);
      for (const cp of cloud?.products || []) prodMap.set(cp.id, cp);
      const mergedProducts = Array.from(prodMap.values());

      const gwMap = new Map<string, AdminGiveaway>();
      for (const g of serverRes?.giveaways || []) gwMap.set(g.id, g);
      for (const cg of cloud?.giveaways || []) {
        const prev = gwMap.get(cg.id);
        gwMap.set(cg.id, {
          ...prev,
          ...cg,
          entriesCount: prev?.entriesCount ?? 0,
        });
      }
      const mergedGiveaways = Array.from(gwMap.values());

      const userMap = new Map<string, AdminUserRow>();
      for (const u of serverRes?.users || []) userMap.set(u.id, u);
      for (const cu of cloudUsers) {
        const prev = userMap.get(cu.id);
        if (!prev) {
          userMap.set(cu.id, {
            id: cu.id,
            email: cu.email,
            username: cu.username,
            displayName: cu.displayName,
            plan: cu.plan,
            role: cu.role,
            xp: cu.xp,
            level: cu.level,
            points: cu.points,
            disabled: cu.disabled,
            createdAt: cu.createdAt,
            lastLoginAt: cu.lastLoginAt,
            updatedAt: cu.updatedAt,
          });
        } else {
          const cloudXp = Math.max(1, cu.xp || 1);
          const cloudLevel = Math.max(1, cu.level || 1, Math.floor(cloudXp / 100) + 1);
          userMap.set(cu.id, {
            ...prev,
            email: cu.email || prev.email,
            username: cu.username || prev.username,
            displayName: cu.displayName || prev.displayName,
            plan: cu.plan,
            xp: cloudXp,
            level: cloudLevel,
            points: Math.max(0, Math.floor(cu.points || 0)),
            disabled: cu.disabled,
            createdAt: cu.createdAt || prev.createdAt,
            lastLoginAt: cu.lastLoginAt || prev.lastLoginAt || cu.updatedAt || cu.createdAt,
            updatedAt: cu.updatedAt || prev.updatedAt,
          });
        }
      }
      const mergedUsers = Array.from(userMap.values()).sort(
        (a, b) => parseIsoMs(b.createdAt) - parseIsoMs(a.createdAt)
      );
      if (!seenUserIdsRef.current) {
        seenUserIdsRef.current = new Set(mergedUsers.map((u) => u.id));
      }

      const merged: AdminOverview = {
        config: mergedConfig,
        drops: mergedDrops,
        products: mergedProducts,
        giveaways: mergedGiveaways,
        users: mergedUsers,
        stats: {
          usersCount: mergedUsers.length,
          dropsCount: mergedDrops.length,
          activeDropsCount: mergedDrops.filter((d) => d.status === 'active').length,
          productsCount: mergedProducts.length,
          giveawaysCount: mergedGiveaways.length,
          commentsCount: serverRes?.stats.commentsCount ?? 0,
          codesCount: serverRes?.stats.codesCount ?? 0,
        },
      };
      setData(merged);
      setAnnouncement(mergedConfig.announcement || '');
      setAnnouncementImageUrl(mergedConfig.announcementImageUrl || '');
      setTelegramHandle(mergedConfig.telegramHandle || '@omarr_rr1');
      setTelegramUrl(mergedConfig.telegramUrl || 'https://t.me/omarr_rr1');
      setDailyLimit(mergedConfig.dailyFreeUnlockLimit || 5);
      setReportThreshold(mergedConfig.autoDisableReportThreshold || 3);
      setMaintenanceMode(Boolean(mergedConfig.maintenanceMode));
      setPromoEnabled(mergedConfig.promoEnabled !== false);
      setPromoShowPopup(mergedConfig.promoShowPopup !== false);
      setPromoTitle(mergedConfig.promoTitle || OKX_PROMO_TITLE);
      setPromoAuthor(mergedConfig.promoAuthor || OKX_PROMO_AUTHOR);
      setPromoPoints(
        typeof mergedConfig.promoPoints === 'number' && Number.isFinite(mergedConfig.promoPoints)
          ? mergedConfig.promoPoints
          : OKX_PROMO_POINTS
      );
      setPromoUrl(mergedConfig.promoUrl || OKX_PROMO_URL);
      setPromoCode(mergedConfig.promoCode || OKX_PROMO_CODE);
      setPromoTelegram(mergedConfig.promoTelegram || OKX_PROMO_TELEGRAM_URL);
      setPromoBody(mergedConfig.promoBody || '');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : ar ? 'فشل تحميل بيانات الإدارة.' : 'Failed to load admin overview.');
    } finally {
      setLoading(false);
    }
  }, [ar]);

  useEffect(() => {
    if (isOwnerEmail(user.email)) {
      void loadOverview();
    }
  }, [user.email, loadOverview]);

  // Keep relative timestamps fresh every minute
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  // Real-time Firestore listener for new members & login timestamps
  useEffect(() => {
    if (!isOwnerEmail(user.email)) return;
    const unsubscribe = subscribeToAdminUsers((cloudUsers: CloudAdminUserRow[]) => {
      setNowMs(Date.now());
      const newlyJoined: AdminUserRow[] = [];
      if (seenUserIdsRef.current) {
        for (const cu of cloudUsers) {
          if (!seenUserIdsRef.current.has(cu.id)) {
            seenUserIdsRef.current.add(cu.id);
            newlyJoined.push({
              id: cu.id,
              email: cu.email,
              username: cu.username,
              displayName: cu.displayName,
              plan: cu.plan,
              role: cu.role,
              xp: cu.xp,
              level: cu.level,
              points: cu.points,
              disabled: cu.disabled,
              createdAt: cu.createdAt,
              lastLoginAt: cu.lastLoginAt,
              updatedAt: cu.updatedAt,
            });
          }
        }
      } else {
        seenUserIdsRef.current = new Set(cloudUsers.map((u) => u.id));
      }

      if (newlyJoined.length > 0) {
        setLiveNewJoins((prev) => {
          const prevIds = new Set(prev.map((u) => u.id));
          return [...newlyJoined.filter((u) => !prevIds.has(u.id)), ...prev].slice(0, 12);
        });
        const first = newlyJoined[0];
        setNotice({
          kind: 'ok',
          text: ar
            ? `عضو جديد دخل الآن: ${first.username}${newlyJoined.length > 1 ? ` (+${newlyJoined.length - 1})` : ''}`
            : `New member joined live: ${first.username}${newlyJoined.length > 1 ? ` (+${newlyJoined.length - 1})` : ''}`,
        });
        window.setTimeout(() => setNotice(null), 6000);
      }

      setData((prev) => {
        if (!prev) return prev;
        const map = new Map<string, AdminUserRow>();
        for (const existing of prev.users) map.set(existing.id, existing);
        for (const cu of cloudUsers) {
          const prevRow = map.get(cu.id);
          const cloudXp = Math.max(1, cu.xp || 1);
          const cloudLevel = Math.max(1, cu.level || 1, Math.floor(cloudXp / 100) + 1);
          map.set(cu.id, {
            id: cu.id,
            email: cu.email || prevRow?.email || '',
            username: cu.username || prevRow?.username || 'Member',
            displayName: cu.displayName || prevRow?.displayName || '',
            plan: cu.plan,
            role: cu.role,
            xp: cloudXp,
            level: cloudLevel,
            points: Math.max(0, Math.floor(cu.points || 0)),
            disabled: cu.disabled,
            createdAt: cu.createdAt || prevRow?.createdAt || '',
            lastLoginAt: cu.lastLoginAt || prevRow?.lastLoginAt || cu.updatedAt || cu.createdAt,
            updatedAt: cu.updatedAt || prevRow?.updatedAt || '',
          });
        }
        const mergedUsers = Array.from(map.values()).sort(
          (a, b) => parseIsoMs(b.createdAt) - parseIsoMs(a.createdAt)
        );
        return {
          ...prev,
          users: mergedUsers,
          stats: {
            ...prev.stats,
            usersCount: mergedUsers.length,
          },
        };
      });
    });
    return () => unsubscribe();
  }, [user.email, ar]);

  const userMetrics = useMemo(() => {
    const all = data?.users || [];
    const new24h = all.filter((u) => {
      const ms = parseIsoMs(u.createdAt);
      return ms > 0 && nowMs - ms <= DAY_MS;
    });
    const active24h = all.filter((u) => {
      const ms = parseIsoMs(u.lastLoginAt || u.updatedAt || u.createdAt);
      return ms > 0 && nowMs - ms <= DAY_MS;
    });
    const recentJoined = [...all]
      .sort((a, b) => parseIsoMs(b.createdAt) - parseIsoMs(a.createdAt))
      .slice(0, 5);
    return {
      new24hCount: new24h.length,
      active24hCount: active24h.length,
      recentJoined,
    };
  }, [data?.users, nowMs]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    const list = (data?.users || []).filter((u) => {
      if (q) {
        const match =
          u.username.toLowerCase().includes(q) ||
          (u.displayName || '').toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q);
        if (!match) return false;
      }
      if (userFilter === 'new24h') {
        const ms = parseIsoMs(u.createdAt);
        return ms > 0 && nowMs - ms <= DAY_MS;
      }
      if (userFilter === 'active24h') {
        const ms = parseIsoMs(u.lastLoginAt || u.updatedAt || u.createdAt);
        return ms > 0 && nowMs - ms <= DAY_MS;
      }
      if (userFilter === 'vip') return u.plan !== 'free';
      if (userFilter === 'disabled') return u.disabled;
      return true;
    });

    list.sort((a, b) => {
      if (userSort === 'lastLogin') {
        return (
          parseIsoMs(b.lastLoginAt || b.updatedAt || b.createdAt) -
          parseIsoMs(a.lastLoginAt || a.updatedAt || a.createdAt)
        );
      }
      if (userSort === 'points') return b.points - a.points;
      if (userSort === 'level') return b.level - a.level || b.xp - a.xp;
      return parseIsoMs(b.createdAt) - parseIsoMs(a.createdAt);
    });

    return list;
  }, [data?.users, userSearch, userFilter, userSort, nowMs]);

  if (!isOwnerEmail(user.email)) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <div className="space-y-4 rounded-[22px] border border-red-500/40 bg-red-500/10 p-8">
          <AlertTriangle className="mx-auto h-10 w-10 text-red-400" />
          <h1 className="font-display text-xl font-extrabold text-white">
            {ar ? 'وصول مرفوض' : 'Access Denied'}
          </h1>
          <p className="text-sm text-slate-300">
            {ar
              ? `لوحة التحكم متاحة فقط لحسابات المالك والأدمن: ${ADMIN_EMAILS.join(' · ')}`
              : `This admin panel is strictly restricted to owner/admin accounts: ${ADMIN_EMAILS.join(' · ')}`}
          </p>
          <button
            type="button"
            onClick={onBack}
            className="rounded-xl bg-[#14C8A5] px-5 py-2.5 text-sm font-extrabold text-[#0B1120]"
          >
            {ar ? 'العودة للرئيسية' : 'Back Home'}
          </button>
        </div>
      </div>
    );
  }

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const cleanPromoUrl = promoUrl.trim();
      if (cleanPromoUrl && !cleanPromoUrl.startsWith('https://') && !cleanPromoUrl.startsWith('http://')) {
        flash('err', ar ? 'رابط الإعلان يجب أن يبدأ بـ https:// أو http://' : 'Promo link must start with https:// or http://');
        return;
      }
      const payload: CloudAppConfig = {
        announcement: announcement.trim().slice(0, 300),
        announcementImageUrl: announcementImageUrl.trim(),
        telegramHandle: telegramHandle.trim().slice(0, 64) || '@omarr_rr1',
        telegramUrl: telegramUrl.trim().slice(0, 200) || 'https://t.me/omarr_rr1',
        dailyFreeUnlockLimit: Math.max(1, Math.min(1000, Number(dailyLimit) || 5)),
        autoDisableReportThreshold: Math.max(1, Math.min(100, Number(reportThreshold) || 3)),
        maintenanceMode,
        promoEnabled,
        promoShowPopup,
        promoTitle: promoTitle.trim().slice(0, 120),
        promoAuthor: promoAuthor.trim().slice(0, 40),
        promoPoints: Math.max(0, Math.min(100000, Math.floor(Number(promoPoints) || 0))),
        promoUrl: cleanPromoUrl.slice(0, 300),
        promoCode: promoCode.trim().slice(0, 64),
        promoTelegram: promoTelegram.trim().slice(0, 120),
        promoBody: promoBody.trim().slice(0, 1200),
      };
      let savedCfg = payload;
      try {
        const res = await apiRequest<{ config: CloudAppConfig }>('/api/admin/config', {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        savedCfg = { ...res.config, ...payload };
      } catch {
        // Persist directly to Firestore even if server API fails
      }
      await saveConfigToFirestore(savedCfg);
      onConfigUpdated(savedCfg);
      flash('ok', ar ? 'تم حفظ الإعدادات وإعلان Site News في السحابة بنجاح!' : 'Settings & Site News promo saved to Cloud Firestore!');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : ar ? 'فشل الحفظ.' : 'Save failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetPromoDefaults = () => {
    setPromoEnabled(true);
    setPromoShowPopup(true);
    setPromoTitle(OKX_PROMO_TITLE);
    setPromoAuthor(OKX_PROMO_AUTHOR);
    setPromoPoints(OKX_PROMO_POINTS);
    setPromoUrl(OKX_PROMO_URL);
    setPromoCode(OKX_PROMO_CODE);
    setPromoTelegram(OKX_PROMO_TELEGRAM_URL);
    setPromoBody('');
  };

  const handleCloudSync = async () => {
    setBusy(true);
    try {
      const cloud = await loadAllCloudCatalog();
      const cloudSecrets =
        cloud.drops.length > 0
          ? await loadDropSecretsForAdmin(cloud.drops.map((d) => d.id)).catch(() => [])
          : [];
      if (
        cloud.config ||
        cloud.products.length > 0 ||
        cloud.giveaways.length > 0 ||
        cloud.drops.length > 0 ||
        cloud.publicProfiles.length > 0 ||
        cloudSecrets.length > 0
      ) {
        await apiRequest('/api/admin/sync-from-cloud', {
          method: 'POST',
          body: JSON.stringify({ ...cloud, secrets: cloudSecrets }),
        });
      }
      const fresh = await apiRequest<AdminOverview>('/api/admin/overview');
      setData(fresh);
      const localBackup = await apiRequest<FullBackupPayload>('/api/admin/export-backup').catch(() => null);
      if (localBackup) {
        await restoreFullBackupToFirestore(localBackup).catch(() => {});
      } else {
        await saveConfigToFirestore(fresh.config).catch(() => {});
        await Promise.allSettled([
          ...fresh.products.map((p) => saveProductToFirestore(p)),
          ...fresh.giveaways.map((g) => saveGiveawayToFirestore(g)),
          ...fresh.drops.map((d) => saveDropToFirestore(d, true)),
        ]);
      }
      onConfigUpdated(fresh.config);
      onDropsChanged();
      flash('ok', ar ? 'تمت المزامنة والنسخ الاحتياطي الكامل (شاملاً كلمات المرور) في السحابة بنجاح!' : 'Full cloud sync & credential backup complete!');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : ar ? 'فشلت المزامنة.' : 'Sync failed.');
    } finally {
      setBusy(false);
    }
  };

  const OLD_SITE_EXTRACTOR_SCRIPT =
    "(async()=>{const tok=localStorage.getItem('sd_auth_token')||'';const h={'Content-Type':'application/json','X-Requested-With':'SteamDrop'};if(tok)h.Authorization='Bearer '+tok;const req=async(p,o={})=>{const r=await fetch(p,{credentials:'include',...o,headers:{...h,...(o.headers||{})}});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||r.status);return d;};try{const b=await req('/api/admin/export-backup');if(Array.isArray(b.drops)&&b.drops.length&&b.drops.some(x=>x.steamPassword)){const j=JSON.stringify(b,null,2);try{await navigator.clipboard.writeText(j);}catch{}const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([j],{type:'application/json'}));a.download='steamdrop-old-backup.json';a.click();console.log('BACKUP READY',b.drops.length);return;}}catch{}let ov=null;try{ov=await req('/api/admin/overview');}catch{}const baseDrops=ov?.drops||(await req('/api/drops')).drops||[];const users=ov?.users||(await req('/api/leaderboard')).leaders||[];const products=ov?.products||(await req('/api/store')).products||[];const giveaways=ov?.giveaways||(await req('/api/giveaways')).giveaways||[];const config=ov?.config||await req('/api/config').catch(()=>({}));const drops=[];const comments=[];for(const d of baseDrops){let full=d;try{const det=await req('/api/drops/'+d.id);full=det.drop||d;if(Array.isArray(det.comments))comments.push(...det.comments);}catch{}let creds=null;try{creds=await req('/api/drops/'+d.id+'/unlock',{method:'POST'});}catch(e){if(/like/i.test(String(e.message))){try{await req('/api/drops/'+d.id+'/like',{method:'POST'});creds=await req('/api/drops/'+d.id+'/unlock',{method:'POST'});}catch{}}}drops.push({...full,steamUsername:creds?.accountUsername||'',steamPassword:creds?.accountPassword||'',instructions:creds?.instructions||full.instructions||''});}const out={exportedAt:new Date().toISOString(),config,users,drops,comments,products,giveaways};const j=JSON.stringify(out,null,2);try{await navigator.clipboard.writeText(j);}catch{}const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([j],{type:'application/json'}));a.download='steamdrop-old-backup.json';a.click();const n=document.createElement('div');n.textContent='Exported '+drops.length+' drops ('+drops.filter(x=>x.steamPassword).length+' passwords), '+users.length+' users';n.style.cssText='position:fixed;bottom:20px;left:20px;z-index:99999;background:#14C8A5;color:#0B1120;padding:12px 16px;border-radius:12px;font:700 13px sans-serif';document.body.appendChild(n);console.log(n.textContent);})();";

  const handleExportBackup = async () => {
    setBusy(true);
    try {
      const backup = await apiRequest<FullBackupPayload>('/api/admin/export-backup');
      const json = JSON.stringify(backup, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `steamdrop-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      flash(
        'ok',
        ar
          ? `تم تنزيل نسخة احتياطية كاملة (${backup.drops?.length || 0} حسابات، ${backup.users?.length || 0} أعضاء).`
          : `Downloaded backup (${backup.drops?.length || 0} drops, ${backup.users?.length || 0} users).`
      );
    } catch (err) {
      flash('err', err instanceof Error ? err.message : ar ? 'فشل تصدير النسخة.' : 'Backup export failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleImportBackupText = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed) {
      flash('err', ar ? 'أدخل ملف أو نص النسخة الاحتياطية أولاً.' : 'Provide a backup file or JSON first.');
      return;
    }
    let parsed: FullBackupPayload;
    try {
      parsed = JSON.parse(trimmed) as FullBackupPayload;
    } catch {
      flash('err', ar ? 'ملف JSON غير صالح.' : 'Invalid JSON format.');
      return;
    }
    if (!parsed || typeof parsed !== 'object' || (!Array.isArray(parsed.drops) && !Array.isArray(parsed.users) && !parsed.config)) {
      flash('err', ar ? 'هذه البيانات لا تحتوي على حسابات أو أعضاء.' : 'Backup JSON has no drops or users.');
      return;
    }

    setBusy(true);
    setMigrationSummary(null);
    try {
      const srvRes = await apiRequest<{
        ok: boolean;
        importedUsers: number;
        importedDrops: number;
        importedCredentials: number;
        importedComments: number;
      }>('/api/admin/import-backup', {
        method: 'POST',
        body: JSON.stringify(parsed),
      });
      const fsRes = await restoreFullBackupToFirestore(parsed);
      await loadOverview();
      onDropsChanged();
      const summary = ar
        ? `تم الاستيراد والحفظ الدائم: ${fsRes.dropsSaved} حسابات (${fsRes.secretsSaved} مع اسم مستخدم وكلمة مرور)، ${fsRes.usersSaved} أعضاء، ${fsRes.commentsSaved} تعليقات (خادم: +${srvRes.importedDrops} حسابات / +${srvRes.importedCredentials} كلمات مرور).`
        : `Imported & persisted: ${fsRes.dropsSaved} drops (${fsRes.secretsSaved} with credentials), ${fsRes.usersSaved} users, ${fsRes.commentsSaved} comments (server: +${srvRes.importedDrops} drops / +${srvRes.importedCredentials} passwords).`;
      setMigrationSummary(summary);
      setPasteJson('');
      setShowPasteImport(false);
      flash('ok', summary);
    } catch (err) {
      flash('err', err instanceof Error ? err.message : ar ? 'فشل استيراد النسخة.' : 'Backup import failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDropPatch = async (id: string, patch: Record<string, unknown>) => {
    setBusy(true);
    try {
      const existing = data?.drops.find((d) => d.id === id);
      let nextDrop: AdminDrop | null = existing ? ({ ...existing, ...(patch as Partial<AdminDrop>) } as AdminDrop) : null;
      try {
        const res = await apiRequest<{ drop: AdminDrop }>(`/api/admin/drops/${id}`, {
          method: 'PATCH',
          body: JSON.stringify(patch),
        });
        nextDrop = res.drop;
      } catch {
        // Drop may only exist in Firestore on a cold serverless instance
      }
      if (!nextDrop) throw new Error(ar ? 'لم يتم العثور على الحساب.' : 'Drop not found.');
      await saveDropToFirestore(nextDrop, true);
      setData((prev) =>
        prev ? { ...prev, drops: prev.drops.map((d) => (d.id === id ? nextDrop! : d)) } : prev
      );
      setEditingDropId(null);
      onDropsChanged();
      flash('ok', ar ? 'تم تحديث الحساب وحفظه في السحابة.' : 'Drop updated & saved to cloud.');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDropDelete = async (id: string) => {
    setBusy(true);
    try {
      await apiRequest(`/api/admin/drops/${id}`, { method: 'DELETE' }).catch(() => {});
      await deleteDropFromFirestore(id);
      setData((prev) =>
        prev
          ? {
              ...prev,
              drops: prev.drops.filter((d) => d.id !== id),
              stats: { ...prev.stats, dropsCount: Math.max(0, prev.stats.dropsCount - 1) },
            }
          : prev
      );
      setConfirmDeleteId(null);
      onDropsChanged();
      flash('ok', ar ? 'تم حذف الحساب نهائياً من السحابة.' : 'Drop deleted permanently from cloud.');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      let created: CloudStoreProduct = {
        id: `prod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: newProd.title.trim(),
        category: newProd.category.trim() || 'VIP',
        pricePoints: Math.max(0, Number(newProd.pricePoints) || 0),
        inStock: Number(newProd.stockCount) > 0,
        stockCount: Math.max(0, Number(newProd.stockCount) || 0),
        rating: 5,
        gradient: 'from-teal-500/40 via-slate-800 to-indigo-900',
        tag: newProd.tag.trim() || 'ITEM',
        description: newProd.description.trim(),
        imageUrl: newProd.imageUrl.trim(),
      };
      try {
        const res = await apiRequest<{ product: CloudStoreProduct }>('/api/admin/products', {
          method: 'POST',
          body: JSON.stringify(newProd),
        });
        created = res.product;
      } catch {
        // Persist directly to Firestore
      }
      await saveProductToFirestore(created);
      setData((prev) =>
        prev ? { ...prev, products: [created, ...prev.products.filter((p) => p.id !== created.id)] } : prev
      );
      setNewProd({ title: '', category: 'VIP', pricePoints: 100, stockCount: 10, tag: 'HOT', description: '', imageUrl: '' });
      flash('ok', ar ? 'تمت إضافة المنتج وحفظه في السحابة.' : 'Product added & synced to cloud.');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Create failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProduct = async (id: string) => {
    setBusy(true);
    try {
      const existing = data?.products.find((p) => p.id === id);
      let updated: CloudStoreProduct = {
        id,
        category: existing?.category || 'Item',
        rating: existing?.rating || 5,
        gradient: existing?.gradient || 'from-teal-500/40 via-slate-800 to-indigo-900',
        title: prodDraft.title.trim() || existing?.title || 'Product',
        pricePoints: Math.max(0, Number(prodDraft.pricePoints) || 0),
        stockCount: Math.max(0, Number(prodDraft.stockCount) || 0),
        inStock: Number(prodDraft.stockCount) > 0,
        tag: prodDraft.tag.trim() || existing?.tag || 'ITEM',
        description: prodDraft.description.trim(),
        imageUrl: prodDraft.imageUrl.trim(),
      };
      try {
        const res = await apiRequest<{ product: CloudStoreProduct }>(`/api/admin/products/${id}`, {
          method: 'PATCH',
          body: JSON.stringify(prodDraft),
        });
        updated = res.product;
      } catch {
        // Persist directly to Firestore
      }
      await saveProductToFirestore(updated);
      setData((prev) =>
        prev ? { ...prev, products: prev.products.map((p) => (p.id === id ? updated : p)) } : prev
      );
      setEditingProdId(null);
      flash('ok', ar ? 'تم تعديل المنتج وحفظه في السحابة.' : 'Product updated & saved to cloud.');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteProduct = async (id: string) => {
    setBusy(true);
    try {
      await apiRequest(`/api/admin/products/${id}`, { method: 'DELETE' }).catch(() => {});
      await deleteProductFromFirestore(id);
      setData((prev) =>
        prev ? { ...prev, products: prev.products.filter((p) => p.id !== id) } : prev
      );
      setConfirmDeleteId(null);
      flash('ok', ar ? 'تم حذف المنتج من السحابة.' : 'Product deleted from cloud.');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAllProducts = async () => {
    const ids = data?.products.map((p) => p.id) || [];
    if (ids.length === 0) return;
    setBusy(true);
    try {
      await Promise.allSettled(
        ids.flatMap((id) => [
          apiRequest(`/api/admin/products/${id}`, { method: 'DELETE' }).catch(() => {}),
          deleteProductFromFirestore(id),
        ])
      );
      setData((prev) =>
        prev
          ? {
              ...prev,
              products: [],
              stats: { ...prev.stats, productsCount: 0 },
            }
          : prev
      );
      setConfirmDeleteId(null);
      flash('ok', ar ? 'تم حذف جميع منتجات المتجر من السحابة.' : 'All store products deleted from cloud.');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateGiveaway = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      let created: AdminGiveaway = {
        id: `gw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: newGw.title.trim(),
        prize: newGw.prize.trim(),
        status: 'active',
        maxEntries: Math.max(1, Number(newGw.maxEntries) || 500),
        endsAt: newGw.endsAt.trim(),
        taskLabel: newGw.taskLabel.trim(),
        taskUrl: newGw.taskUrl.trim() || 'https://t.me/omarr_rr1',
        description: newGw.description.trim(),
        imageUrl: newGw.imageUrl.trim(),
        winner: null,
        entriesCount: 0,
      };
      try {
        const res = await apiRequest<{ giveaway: AdminGiveaway }>('/api/admin/giveaways', {
          method: 'POST',
          body: JSON.stringify(newGw),
        });
        created = res.giveaway;
      } catch {
        // Persist directly to Firestore
      }
      await saveGiveawayToFirestore(created);
      setData((prev) =>
        prev ? { ...prev, giveaways: [created, ...prev.giveaways.filter((g) => g.id !== created.id)] } : prev
      );
      setNewGw({ title: '', prize: '', maxEntries: 500, endsAt: 'Dec 31, 2027', taskLabel: 'Join Telegram @omarr_rr1', taskUrl: 'https://t.me/omarr_rr1', description: '', imageUrl: '' });
      flash('ok', ar ? 'تم إنشاء السحب وحفظه في السحابة.' : 'Giveaway created & synced to cloud.');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Create failed.');
    } finally {
      setBusy(false);
    }
  };

  const handlePatchGiveaway = async (id: string, patch: Record<string, unknown>) => {
    setBusy(true);
    try {
      const existing = data?.giveaways.find((g) => g.id === id);
      let updated: AdminGiveaway = {
        id,
        title: typeof patch.title === 'string' ? patch.title : existing?.title || 'Giveaway',
        prize: typeof patch.prize === 'string' ? patch.prize : existing?.prize || 'Prize',
        description: typeof patch.description === 'string' ? patch.description : existing?.description || '',
        status: patch.status === 'ended' ? 'ended' : patch.status === 'active' ? 'active' : existing?.status || 'active',
        maxEntries: typeof patch.maxEntries === 'number' ? patch.maxEntries : existing?.maxEntries || 500,
        endsAt: typeof patch.endsAt === 'string' ? patch.endsAt : existing?.endsAt || '',
        taskLabel: typeof patch.taskLabel === 'string' ? patch.taskLabel : existing?.taskLabel || '',
        taskUrl: typeof patch.taskUrl === 'string' ? patch.taskUrl : existing?.taskUrl || 'https://t.me/omarr_rr1',
        winner: patch.winner !== undefined ? (typeof patch.winner === 'string' ? patch.winner : null) : existing?.winner ?? null,
        imageUrl: typeof patch.imageUrl === 'string' ? patch.imageUrl : existing?.imageUrl || '',
        entriesCount: existing?.entriesCount ?? 0,
      };
      try {
        const res = await apiRequest<{ giveaway: AdminGiveaway }>(`/api/admin/giveaways/${id}`, {
          method: 'PATCH',
          body: JSON.stringify(patch),
        });
        updated = res.giveaway;
      } catch {
        // Persist directly to Firestore
      }
      await saveGiveawayToFirestore(updated);
      setData((prev) =>
        prev ? { ...prev, giveaways: prev.giveaways.map((g) => (g.id === id ? updated : g)) } : prev
      );
      setEditingGwId(null);
      flash('ok', ar ? 'تم تحديث السحب وحفظه في السحابة.' : 'Giveaway updated & saved to cloud.');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteGiveaway = async (id: string) => {
    setBusy(true);
    try {
      await apiRequest(`/api/admin/giveaways/${id}`, { method: 'DELETE' }).catch(() => {});
      await deleteGiveawayFromFirestore(id);
      setData((prev) =>
        prev ? { ...prev, giveaways: prev.giveaways.filter((g) => g.id !== id) } : prev
      );
      setConfirmDeleteId(null);
      flash('ok', ar ? 'تم حذف السحب من السحابة.' : 'Giveaway deleted from cloud.');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setBusy(false);
    }
  };

  const handlePatchUser = async (id: string, patch: Record<string, unknown>) => {
    setBusy(true);
    try {
      const targetRow = data?.users.find((u) => u.id === id);
      const updatedPlan: 'free' | 'premium' | 'pro' =
        patch.plan === 'pro' || patch.plan === 'premium' || patch.plan === 'free'
          ? patch.plan
          : targetRow?.plan || 'free';
      const updatedPoints =
        typeof patch.points === 'number'
          ? Math.max(0, Math.floor(patch.points))
          : targetRow?.points ?? 0;
      const updatedXp =
        typeof patch.xp === 'number'
          ? Math.max(1, Math.floor(patch.xp))
          : typeof patch.level === 'number'
          ? Math.max(1, (Math.max(1, Math.floor(patch.level)) - 1) * 100)
          : targetRow?.xp ?? 1;
      const updatedLevel =
        typeof patch.level === 'number'
          ? Math.max(1, Math.floor(patch.level))
          : Math.max(1, Math.floor(updatedXp / 100) + 1);
      const updatedPlanUntil: string | null | undefined =
        patch.plan === 'free'
          ? null
          : patch.plan === 'premium' || patch.plan === 'pro'
          ? new Date(Date.now() + 30 * 86400_000).toISOString()
          : undefined;
      const nextDisabled = Boolean(patch.disabled ?? targetRow?.disabled ?? false);

      let serverUser: AuthUser | null = null;
      try {
        const res = await apiRequest<{ user: AuthUser }>(`/api/admin/users/${id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            plan: updatedPlan,
            points: updatedPoints,
            xp: updatedXp,
            level: updatedLevel,
            disabled: nextDisabled,
          }),
        });
        serverUser = res.user;
      } catch {
        // Persist directly to Firestore even if server API fails
      }
      const syncResult = await syncUserStatsToFirestore(id, {
        xp: updatedXp,
        level: updatedLevel,
        points: updatedPoints,
        plan: updatedPlan,
        ...(updatedPlanUntil !== undefined ? { planUntil: updatedPlanUntil } : {}),
        disabled: nextDisabled,
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              users: prev.users.map((u) =>
                u.id === id
                  ? {
                      ...u,
                      plan: updatedPlan,
                      points: updatedPoints,
                      xp: updatedXp,
                      level: updatedLevel,
                      disabled: nextDisabled,
                    }
                  : u
              ),
            }
          : prev
      );
      if (id === user.id) {
        onUserUpdated?.(
          serverUser || {
            ...user,
            plan: updatedPlan,
            points: updatedPoints,
            xp: updatedXp,
            level: updatedLevel,
          }
        );
      }
      setEditingUserId(null);
      if (syncResult.userUpdated || syncResult.publicUpdated) {
        flash('ok', ar ? 'تم تحديث بيانات العضو وحفظها في السحابة.' : 'Member updated & saved to cloud.');
      } else {
        flash(
          'ok',
          ar
            ? 'تم التحديث على السيرفر، لكن تعذّر الحفظ في السحابة لهذا العضو.'
            : 'Updated on server, but cloud record could not be updated.'
        );
      }
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteUser = async (id: string) => {
    setBusy(true);
    try {
      await apiRequest(`/api/admin/users/${id}`, { method: 'DELETE' }).catch(() => {});
      await deleteUserFromFirestore(id);
      setData((prev) =>
        prev ? { ...prev, users: prev.users.filter((u) => u.id !== id) } : prev
      );
      setConfirmDeleteId(null);
      onDropsChanged();
      flash('ok', ar ? 'تم حذف العضو ومنشوراته.' : 'User & their listings deleted.');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setBusy(false);
    }
  };

  const tabs: { id: TabId; label: string; icon: React.ReactNode }[] = [
    { id: 'settings', label: ar ? 'الإعدادات' : 'Settings', icon: <Settings className="h-4 w-4" /> },
    { id: 'chat', label: ar ? 'الشات' : 'Chat', icon: <MessageSquare className="h-4 w-4" /> },
    { id: 'referrals', label: ar ? 'الدعوات (5$)' : 'Referrals ($5)', icon: <Wallet className="h-4 w-4" /> },
    { id: 'drops', label: ar ? 'الحسابات' : 'Drops', icon: <Package className="h-4 w-4" /> },
    { id: 'store', label: ar ? 'المتجر' : 'Store', icon: <ShoppingBag className="h-4 w-4" /> },
    { id: 'giveaways', label: ar ? 'السحوبات' : 'Giveaways', icon: <Gift className="h-4 w-4" /> },
    { id: 'users', label: ar ? 'الأعضاء' : 'Users', icon: <Users className="h-4 w-4" /> },
  ];

  return (
    <div className="mx-auto w-full max-w-7xl space-y-4 overflow-x-clip px-3 py-4 sm:space-y-5 sm:px-6 sm:py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 hover:text-[#14C8A5] dark:text-slate-400"
        >
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
          {ar ? 'رجوع' : 'Back'}
        </button>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={handleCloudSync}
            className="sd-press inline-flex items-center gap-2 rounded-xl border border-[#14C8A5]/40 bg-[#14C8A5]/10 px-3 py-2 text-xs font-extrabold text-[#14C8A5] hover:bg-[#14C8A5]/20 disabled:opacity-50 sm:px-3.5"
          >
            <Cloud className="h-4 w-4" />
            {ar ? 'مزامنة / حفظ في السحابة' : 'Sync / Backup Cloud'}
          </button>
          <button
            type="button"
            onClick={onOpenOwnerCodes}
            className="sd-press inline-flex items-center gap-2 rounded-xl border border-[#F5B942]/40 bg-[#F5B942]/10 px-3 py-2 text-xs font-extrabold text-[#F5B942] hover:bg-[#F5B942]/20 sm:px-3.5"
          >
            <KeyRound className="h-4 w-4" />
            {ar ? 'صانع الأكواد' : 'Code Generator'}
          </button>
          <button
            type="button"
            onClick={loadOverview}
            disabled={loading}
            className="sd-press inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold text-slate-600 dark:border-slate-700 dark:text-slate-300"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Header Banner */}
      <section className="rounded-[22px] border border-[#F5B942]/35 bg-gradient-to-br from-[#1E293B] via-[#111827] to-[#0F172A] p-4 text-white sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5 break-all text-xs font-bold text-[#F5B942]">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>
                {ar ? 'صلاحية المالك ونائب المالك' : 'Owner & Co-Owner Access'} · {OWNER_EMAIL} · {CO_OWNER_EMAIL}
              </span>
            </div>
            <h1 className="font-display text-xl font-extrabold sm:text-2xl md:text-3xl">
              {ar ? 'لوحة تحكم الأدمن' : 'Admin Control Panel'}
            </h1>
            <p className="text-xs text-slate-300">
              {ar
                ? 'أنت فقط يمكنك التعديل أو الحذف. كل التغييرات تُحفظ في Cloud Firestore حتى لا تُحذف بعد أي تحديث.'
                : 'Only your account can edit or delete site data. All changes sync to Cloud Firestore permanently.'}
            </p>
          </div>

          {data && (
            <div className="grid w-full grid-cols-3 gap-2 sm:w-auto sm:grid-cols-4 lg:grid-cols-7">
              {[
                { label: ar ? 'الأعضاء' : 'Users', val: data.stats.usersCount, accent: 'text-[#14C8A5]' },
                { label: ar ? 'جدد 24س' : 'New 24h', val: userMetrics.new24hCount, accent: 'text-emerald-400' },
                { label: ar ? 'نشط 24س' : 'Active 24h', val: userMetrics.active24hCount, accent: 'text-sky-400' },
                { label: ar ? 'الحسابات' : 'Drops', val: data.stats.dropsCount, accent: 'text-[#14C8A5]' },
                { label: ar ? 'المتجر' : 'Store', val: data.stats.productsCount, accent: 'text-[#F5B942]' },
                { label: ar ? 'السحوبات' : 'Giveaways', val: data.stats.giveawaysCount, accent: 'text-purple-400' },
                { label: ar ? 'التعليقات' : 'Comments', val: data.stats.commentsCount, accent: 'text-slate-200' },
              ].map((s) => (
                <div key={s.label} className="rounded-xl border border-slate-700/70 bg-[#0F172A]/80 px-2 py-2 text-center sm:px-3">
                  <p className={`font-display text-lg font-extrabold ${s.accent}`}>{s.val}</p>
                  <p className="truncate text-[10px] font-semibold text-slate-400">{s.label}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {liveNewJoins.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-500/45 bg-emerald-500/12 px-4 py-3 text-xs font-bold text-emerald-300">
          <div className="flex flex-wrap items-center gap-2">
            <UserPlus className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>
              {ar
                ? `انضم ${liveNewJoins.length} عضو جديد الآن:`
                : `${liveNewJoins.length} new member(s) joined live:`}
            </span>
            {liveNewJoins.slice(0, 3).map((u) => (
              <span key={u.id} className="rounded-lg bg-emerald-500/20 px-2 py-0.5 text-emerald-200">
                {u.username} · {formatExactTime(u.createdAt, ar)}
              </span>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setTab('users');
                setUserFilter('new24h');
              }}
              className="rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-extrabold text-[#071521]"
            >
              {ar ? 'عرض الأعضاء' : 'View Users'}
            </button>
            <button
              type="button"
              onClick={() => setLiveNewJoins([])}
              className="rounded-lg p-1 text-emerald-300/80 hover:bg-emerald-500/20 hover:text-white"
              aria-label="Dismiss"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {notice && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm font-bold ${
            notice.kind === 'ok'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
              : 'border-red-500/40 bg-red-500/10 text-red-400'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 sm:gap-2">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setTab(item.id);
              setConfirmDeleteId(null);
            }}
            className={`sd-press inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold sm:gap-2 sm:px-4 sm:py-2.5 sm:text-sm ${
              tab === item.id
                ? 'bg-[#14C8A5] text-[#0B1120]'
                : 'border border-slate-200 bg-white text-slate-700 hover:border-[#14C8A5]/50 dark:border-slate-700 dark:bg-[#1E293B] dark:text-slate-200'
            }`}
          >
            {item.icon}
            {item.label}
            {item.id === 'users' && userMetrics.new24hCount > 0 && (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-black ${
                  tab === 'users' ? 'bg-[#0B1120]/20 text-[#0B1120]' : 'bg-emerald-500/20 text-emerald-400'
                }`}
              >
                +{userMetrics.new24hCount}
              </span>
            )}
            {item.id === 'chat' && openChatReportsCount > 0 && (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-black ${
                  tab === 'chat' ? 'bg-[#0B1120]/20 text-[#0B1120]' : 'bg-rose-500/25 text-rose-400'
                }`}
              >
                {openChatReportsCount}
              </span>
            )}
            {item.id === 'referrals' && pendingReferralPayoutsCount > 0 && (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-black ${
                  tab === 'referrals' ? 'bg-[#0B1120]/20 text-[#0B1120]' : 'bg-[#F5B731]/25 text-[#F5B731]'
                }`}
              >
                {pendingReferralPayoutsCount}
              </span>
            )}
          </button>
        ))}
      </div>

      {loading || !data ? (
        <div className="sd-shimmer h-64 rounded-[22px]" />
      ) : (
        <>
          {/* SETTINGS TAB */}
          {tab === 'settings' && (
            <div className="space-y-5">
              <form
                onSubmit={handleSaveConfig}
                className="space-y-4 rounded-[22px] border border-slate-200 bg-white p-4 dark:border-slate-700/70 dark:bg-[#1E293B] sm:p-6"
              >
                <h2 className="font-display text-lg font-extrabold">{ar ? 'إعدادات الموقع العامة' : 'Global Site Settings'}</h2>

                <label className="block space-y-1">
                  <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                    {ar ? 'إعلان علوي في الصفحة الرئيسية (اتركه فارغاً لإخفائه)' : 'Top Announcement Banner (leave empty to hide)'}
                  </span>
                  <input
                    value={announcement}
                    maxLength={300}
                    onChange={(e) => setAnnouncement(e.target.value)}
                    placeholder={ar ? 'مثال: مرحباً بكم في Steam Family — سحب جديد الليلة!' : 'e.g. Welcome to Steam Family — new giveaway tonight!'}
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-[#14C8A5] dark:border-slate-700 dark:bg-[#0F172A]"
                  />
                </label>

                <AdminImagePicker
                  label={ar ? 'صورة خلفية الإعلان (اختياري)' : 'Announcement Background Image (Optional)'}
                  value={announcementImageUrl}
                  onChange={setAnnouncementImageUrl}
                  onError={(msg) => flash('err', msg)}
                  ar={ar}
                />

                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block space-y-1">
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400">Telegram Handle</span>
                    <input
                      value={telegramHandle}
                      maxLength={64}
                      onChange={(e) => setTelegramHandle(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-[#14C8A5] dark:border-slate-700 dark:bg-[#0F172A]"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400">Telegram URL</span>
                    <input
                      value={telegramUrl}
                      maxLength={200}
                      onChange={(e) => setTelegramUrl(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-[#14C8A5] dark:border-slate-700 dark:bg-[#0F172A]"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                      {ar ? 'الحد اليومي للفتح المجاني' : 'Daily Free Unlock Limit'}
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={1000}
                      value={dailyLimit}
                      onChange={(e) => setDailyLimit(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-[#14C8A5] dark:border-slate-700 dark:bg-[#0F172A]"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                      {ar ? 'عدد البلاغات للتعطيل التلقائي' : 'Auto-Disable Report Threshold'}
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={reportThreshold}
                      onChange={(e) => setReportThreshold(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-[#14C8A5] dark:border-slate-700 dark:bg-[#0F172A]"
                    />
                  </label>
                </div>

                <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5">
                  <input
                    type="checkbox"
                    checked={maintenanceMode}
                    onChange={(e) => setMaintenanceMode(e.target.checked)}
                    className="h-4 w-4 accent-[#F5B942]"
                  />
                  <span className="text-sm font-bold text-amber-300">
                    {ar ? 'تفعيل شريط وضع الصيانة في الرئيسية' : 'Show Maintenance Notice Banner'}
                  </span>
                </label>

                {/* Site News & Popup Promo Control */}
                <div className="space-y-4 rounded-2xl border border-[#14C8A5]/35 bg-[#14C8A5]/5 p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Megaphone className="h-4 w-4 text-[#14C8A5]" />
                      <h3 className="font-display text-base font-extrabold">
                        {ar ? 'التحكم في إعلان Site News والنافذة المنبثقة' : 'Site News & Popup Promo Control'}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={handleResetPromoDefaults}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-500/40 px-2.5 py-1 text-[11px] font-bold text-slate-300 hover:border-[#14C8A5]/50 hover:text-[#14C8A5]"
                    >
                      <RotateCcw className="h-3 w-3" />
                      {ar ? 'إرجاع الافتراضي' : 'Reset Defaults'}
                    </button>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-300/60 bg-white/80 p-3 dark:border-slate-700 dark:bg-[#0F172A]">
                      <input
                        type="checkbox"
                        checked={promoEnabled}
                        onChange={(e) => setPromoEnabled(e.target.checked)}
                        className="h-4 w-4 accent-[#14C8A5]"
                      />
                      <span className="text-xs font-bold">
                        {ar ? 'إظهار بطاقة Site News في الرئيسية' : 'Show Site News card on Home'}
                      </span>
                    </label>
                    <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-300/60 bg-white/80 p-3 dark:border-slate-700 dark:bg-[#0F172A]">
                      <input
                        type="checkbox"
                        checked={promoShowPopup}
                        onChange={(e) => setPromoShowPopup(e.target.checked)}
                        className="h-4 w-4 accent-[#14C8A5]"
                      />
                      <span className="text-xs font-bold">
                        {ar ? 'فتح النافذة المنبثقة تلقائياً للزوار' : 'Auto-open popup modal on visit'}
                      </span>
                    </label>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className="block space-y-1 sm:col-span-2">
                      <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                        {ar ? 'عنوان الإعلان' : 'Promo Title'}
                      </span>
                      <input
                        value={promoTitle}
                        maxLength={120}
                        onChange={(e) => setPromoTitle(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-[#14C8A5] dark:border-slate-700 dark:bg-[#0F172A]"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                        {ar ? 'اسم الناشر' : 'Author'}
                      </span>
                      <input
                        value={promoAuthor}
                        maxLength={40}
                        onChange={(e) => setPromoAuthor(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-[#14C8A5] dark:border-slate-700 dark:bg-[#0F172A]"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                        {ar ? 'عدد النقاط في العرض' : 'Points Reward'}
                      </span>
                      <input
                        type="number"
                        min={0}
                        max={100000}
                        value={promoPoints}
                        onChange={(e) => setPromoPoints(Math.max(0, Number(e.target.value) || 0))}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-[#14C8A5] dark:border-slate-700 dark:bg-[#0F172A]"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                        {ar ? 'كود الإحالة' : 'Referral Code'}
                      </span>
                      <input
                        value={promoCode}
                        maxLength={64}
                        onChange={(e) => setPromoCode(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm outline-none focus:border-[#14C8A5] dark:border-slate-700 dark:bg-[#0F172A]"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                        {ar ? 'تيليغرام التواصل' : 'Telegram Contact'}
                      </span>
                      <input
                        value={promoTelegram}
                        maxLength={120}
                        onChange={(e) => setPromoTelegram(e.target.value)}
                        placeholder="https://t.me/omarr_rr1"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-[#14C8A5] dark:border-slate-700 dark:bg-[#0F172A]"
                      />
                    </label>
                  </div>

                  <label className="block space-y-1">
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                      {ar ? 'رابط العرض (يجب أن يبدأ بـ https://)' : 'Promo / App URL (must start with https://)'}
                    </span>
                    <input
                      value={promoUrl}
                      maxLength={300}
                      onChange={(e) => setPromoUrl(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-[#14C8A5] dark:border-slate-700 dark:bg-[#0F172A]"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                      {ar
                        ? 'نص مخصص للعرض (اختياري — اتركه فارغاً لاستخدام قالب الخطوات الجاهز)'
                        : 'Custom Body Text (optional — leave empty to use the built-in steps template)'}
                    </span>
                    <textarea
                      rows={3}
                      maxLength={1200}
                      value={promoBody}
                      onChange={(e) => setPromoBody(e.target.value)}
                      placeholder={
                        ar
                          ? 'مثال: نفّذ الخطوات واربح 500 نقطة...'
                          : 'e.g. Follow the steps and send screenshot on Telegram...'
                      }
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-[#14C8A5] dark:border-slate-700 dark:bg-[#0F172A]"
                    />
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="sd-press inline-flex items-center gap-2 rounded-xl bg-[#14C8A5] px-6 py-2.5 text-sm font-extrabold text-[#0B1120] hover:bg-[#0EA587] disabled:opacity-50"
                >
                  <Check className="h-4 w-4" />
                  {ar ? 'حفظ جميع الإعدادات' : 'Save All Settings'}
                </button>
              </form>

              {/* Permanent Backup & Old Version Migration */}
              <section className="space-y-4 rounded-[22px] border border-[#14C8A5]/35 bg-white p-6 dark:bg-[#1E293B]">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-2 text-xs font-extrabold text-[#14C8A5]">
                    <Cloud className="h-4 w-4" />
                    {ar ? 'حفظ دائم + استيراد من النسخة القديمة' : 'Permanent Cloud Backup & Migration'}
                  </div>
                  <h2 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
                    {ar
                      ? 'نقل كل الحسابات وكلمات السر من النسخة القديمة وحفظها للأبد'
                      : 'Migrate All Accounts & Passwords from Previous Version'}
                  </h2>
                  <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {ar
                      ? 'كل حساب Steam جديد يُنشر الآن يُحفظ فوراً في السحابة مع اسم المستخدم وكلمة المرور والتعليقات ولا يضيع مع أي تحديث. لسحب البيانات من النسخة القديمة قبل استبدالها: افتح تبويب النسخة القديمة، انسخ أداة السحب وشغّلها في Console المتصفح، ثم ارفع ملف steamdrop-old-backup.json هنا.'
                      : 'Every new listing now saves permanently to Cloud Firestore (including Steam usernames, passwords, comments, and XP). To pull everything from your live older version before publishing over it, copy the extractor script below, run it in Console on the old tab, and import the downloaded JSON here.'}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleExportBackup}
                    className="sd-press inline-flex items-center gap-2 rounded-xl border border-[#14C8A5]/45 bg-[#14C8A5]/10 px-4 py-2.5 text-xs font-extrabold text-[#14C8A5] hover:bg-[#14C8A5]/20 disabled:opacity-50"
                  >
                    <Download className="h-4 w-4" />
                    {ar ? 'تصدير نسخة احتياطية كاملة (.json)' : 'Export Full Backup (.json)'}
                  </button>

                  <label className="sd-press inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#14C8A5] px-4 py-2.5 text-xs font-extrabold text-[#0B1120] hover:bg-[#0EA587]">
                    <Upload className="h-4 w-4" />
                    <span>{ar ? 'استيراد ملف النسخة (.json)' : 'Import Backup File (.json)'}</span>
                    <input
                      type="file"
                      accept=".json,application/json"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        const txt = await file.text();
                        await handleImportBackupText(txt);
                      }}
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() => setShowPasteImport((v) => !v)}
                    className="sd-press inline-flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-bold text-slate-700 hover:border-[#14C8A5] dark:border-slate-700 dark:text-slate-200"
                  >
                    {ar ? 'لصق JSON يدوياً' : 'Paste JSON Manually'}
                  </button>
                </div>

                {showPasteImport && (
                  <div className="space-y-2 rounded-xl border border-slate-300 bg-slate-50 p-3 dark:border-slate-700 dark:bg-[#0F172A]">
                    <textarea
                      rows={5}
                      value={pasteJson}
                      onChange={(e) => setPasteJson(e.target.value)}
                      placeholder={ar ? 'الصق محتوى النسخة الاحتياطية JSON هنا...' : 'Paste backup JSON content here...'}
                      className="w-full rounded-lg border border-slate-300 bg-white p-2.5 font-mono text-xs outline-none focus:border-[#14C8A5] dark:border-slate-700 dark:bg-[#111827]"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleImportBackupText(pasteJson)}
                      className="sd-press rounded-lg bg-[#14C8A5] px-4 py-2 text-xs font-extrabold text-[#0B1120] disabled:opacity-50"
                    >
                      {ar ? 'استيراد وحفظ في السحابة' : 'Import & Save to Cloud'}
                    </button>
                  </div>
                )}

                <div className="space-y-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-extrabold text-amber-400">
                      {ar
                        ? 'أداة سحب كل الحسابات + كلمات السر من النسخة القديمة:'
                        : 'Old-Version Full Extractor Script (Drops + Passwords + Users):'}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(OLD_SITE_EXTRACTOR_SCRIPT);
                        setCopiedExtractor(true);
                        window.setTimeout(() => setCopiedExtractor(false), 2500);
                      }}
                      className="sd-press inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-extrabold text-[#0B1120]"
                    >
                      {copiedExtractor ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedExtractor
                        ? ar
                          ? 'تم النسخ!'
                          : 'Copied!'
                        : ar
                        ? 'نسخ أداة السحب'
                        : 'Copy Extractor Script'}
                    </button>
                  </div>
                  <ol className="list-inside list-decimal space-y-1 text-[11px] leading-relaxed text-amber-200/90">
                    <li>
                      {ar
                        ? 'افتح تبويب النسخة القديمة (المنشورة) وأنت مسجّل الدخول بحساب الأدمن.'
                        : 'Open your currently live old site tab signed in as Admin.'}
                    </li>
                    <li>
                      {ar
                        ? 'افتح DevTools Console (على الكمبيوتر: F12 ← Console) والصق الكود المنسوخ ثم اضغط Enter.'
                        : 'Open Browser DevTools Console (F12 → Console), paste the copied script, and press Enter.'}
                    </li>
                    <li>
                      {ar
                        ? 'سيتم تنزيل ملف steamdrop-old-backup.json تلقائياً (وفيه كل الأسماء وكلمات السر). ارفعه هنا عبر زر "استيراد ملف النسخة".'
                        : 'steamdrop-old-backup.json will download automatically (with all Steam usernames, passwords, users & comments). Upload it above via Import Backup File.'}
                    </li>
                  </ol>
                </div>

                {migrationSummary && (
                  <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs font-bold text-emerald-400">
                    {migrationSummary}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* CHAT SETTINGS & MODERATION TAB */}
          {tab === 'chat' && (
            <AdminChatSettingsTab
              lang={lang}
              users={data.users}
              onNotice={flash}
              onOpenReportCountChange={setOpenChatReportsCount}
            />
          )}

          {/* DROPS TAB */}
          {tab === 'drops' && (
            <div className="space-y-3">
              {data.drops.length === 0 ? (
                <div className="rounded-[22px] border border-dashed border-slate-700 p-8 text-center text-sm text-slate-400">
                  {ar ? 'لا توجد حسابات منشورة بعد.' : 'No drops posted yet.'}
                </div>
              ) : (
                data.drops.map((d) => {
                  const isEditing = editingDropId === d.id;
                  return (
                    <div
                      key={d.id}
                      className="space-y-3 rounded-[20px] border border-slate-200 bg-white p-4 dark:border-slate-700/70 dark:bg-[#1E293B]"
                    >
                      {isEditing ? (
                        <div className="space-y-2.5">
                          <input
                            value={dropDraft.title}
                            onChange={(e) => setDropDraft({ ...dropDraft, title: e.target.value })}
                            className="w-full rounded-xl border border-slate-700 bg-[#0F172A] px-3 py-2 text-sm text-white"
                            placeholder="Title"
                          />
                          <textarea
                            rows={2}
                            value={dropDraft.description}
                            onChange={(e) => setDropDraft({ ...dropDraft, description: e.target.value })}
                            className="w-full rounded-xl border border-slate-700 bg-[#0F172A] px-3 py-2 text-sm text-white"
                            placeholder="Description"
                          />
                          <div className="grid gap-2 sm:grid-cols-2">
                            <input
                              type="number"
                              min={0}
                              max={5000}
                              value={dropDraft.pointsCost}
                              onChange={(e) => setDropDraft({ ...dropDraft, pointsCost: Number(e.target.value) })}
                              className="rounded-xl border border-slate-700 bg-[#0F172A] px-3 py-2 text-sm text-white"
                              placeholder="Points cost"
                            />
                            <input
                              value={dropDraft.instructions}
                              onChange={(e) => setDropDraft({ ...dropDraft, instructions: e.target.value })}
                              className="rounded-xl border border-slate-700 bg-[#0F172A] px-3 py-2 text-sm text-white"
                              placeholder="Instructions"
                            />
                          </div>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDropPatch(d.id, dropDraft)}
                              className="inline-flex items-center gap-1 rounded-xl bg-[#14C8A5] px-4 py-1.5 text-xs font-extrabold text-[#0B1120]"
                            >
                              <Check className="h-3.5 w-3.5" /> {ar ? 'حفظ' : 'Save'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingDropId(null)}
                              className="inline-flex items-center gap-1 rounded-xl border border-slate-600 px-3 py-1.5 text-xs font-bold text-slate-300"
                            >
                              <X className="h-3.5 w-3.5" /> {ar ? 'إلغاء' : 'Cancel'}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="truncate font-bold">{d.title}</span>
                              {d.pinned && (
                                <span className="rounded bg-[#F5B942]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#F5B942]">PIN</span>
                              )}
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                  d.status === 'active'
                                    ? 'bg-emerald-500/15 text-emerald-400'
                                    : 'bg-red-500/15 text-red-400'
                                }`}
                              >
                                {d.status}
                              </span>
                            </div>
                            <p className="mt-0.5 text-xs text-slate-400">
                              @{d.publisherName} · {d.pointsCost} pts · {d.likesCount} likes · {d.reportsCount} reports
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDropPatch(d.id, { pinned: !d.pinned })}
                              title="Pin / Unpin"
                              className="rounded-lg border border-slate-600 p-2 text-amber-300 hover:bg-amber-500/10"
                            >
                              {d.pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                handleDropPatch(d.id, { status: d.status === 'active' ? 'disabled' : 'active' })
                              }
                              title="Enable / Disable"
                              className="rounded-lg border border-slate-600 p-2 text-sky-400 hover:bg-sky-500/10"
                            >
                              {d.status === 'active' ? <Ban className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingDropId(d.id);
                                setDropDraft({
                                  title: d.title,
                                  description: d.description,
                                  pointsCost: d.pointsCost,
                                  instructions: d.instructions || '',
                                });
                              }}
                              className="rounded-lg border border-slate-600 p-2 text-[#14C8A5] hover:bg-[#14C8A5]/10"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            {confirmDeleteId === `drop:${d.id}` ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleDropDelete(d.id)}
                                  className="rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-extrabold text-white"
                                >
                                  {ar ? 'تأكيد' : 'Confirm'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="rounded-lg border border-slate-600 px-2 py-1.5 text-xs text-slate-300"
                                >
                                  ✕
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(`drop:${d.id}`)}
                                className="rounded-lg border border-red-500/40 p-2 text-red-400 hover:bg-red-500/10"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* STORE TAB */}
          {tab === 'store' && (
            <div className="space-y-4">
              <form
                onSubmit={handleCreateProduct}
                className="space-y-3 rounded-[22px] border border-slate-200 bg-white p-5 dark:border-slate-700/70 dark:bg-[#1E293B]"
              >
                <h2 className="font-display text-base font-extrabold">{ar ? 'إضافة منتج جديد للمتجر' : 'Add Store Product'}</h2>
                <div className="grid gap-3 sm:grid-cols-3">
                  <input
                    required
                    value={newProd.title}
                    onChange={(e) => setNewProd({ ...newProd, title: e.target.value })}
                    placeholder={ar ? 'اسم المنتج' : 'Product Title'}
                    className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-[#0F172A]"
                  />
                  <input
                    type="number"
                    min={0}
                    value={newProd.pricePoints}
                    onChange={(e) => setNewProd({ ...newProd, pricePoints: Number(e.target.value) })}
                    placeholder={ar ? 'السعر بالنقاط' : 'Price (pts)'}
                    className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-[#0F172A]"
                  />
                  <input
                    type="number"
                    min={0}
                    value={newProd.stockCount}
                    onChange={(e) => setNewProd({ ...newProd, stockCount: Number(e.target.value) })}
                    placeholder={ar ? 'الكمية' : 'Stock'}
                    className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-[#0F172A]"
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <input
                    value={newProd.tag}
                    onChange={(e) => setNewProd({ ...newProd, tag: e.target.value })}
                    placeholder="Tag (HOT / VIP)"
                    className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-[#0F172A]"
                  />
                  <input
                    value={newProd.description}
                    onChange={(e) => setNewProd({ ...newProd, description: e.target.value })}
                    placeholder={ar ? 'وصف قصير' : 'Short description'}
                    className="sm:col-span-2 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-[#0F172A]"
                  />
                </div>
                <AdminImagePicker
                  label={ar ? 'صورة خلف المنتج (اختياري)' : 'Product Background Image (Optional)'}
                  value={newProd.imageUrl}
                  onChange={(val) => setNewProd({ ...newProd, imageUrl: val })}
                  onError={(msg) => flash('err', msg)}
                  ar={ar}
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="sd-press inline-flex items-center gap-1.5 rounded-xl bg-[#14C8A5] px-4 py-2 text-xs font-extrabold text-[#0B1120]"
                >
                  <Plus className="h-4 w-4" />
                  {ar ? 'إضافة المنتج' : 'Add Product'}
                </button>
              </form>

              <div className="space-y-2.5">
                {data.products.length > 0 && (
                  <div className="flex items-center justify-between gap-2 px-1">
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                      {ar ? `المنتجات الحالية: ${data.products.length}` : `Current Products: ${data.products.length}`}
                    </span>
                    {confirmDeleteId === 'prod:__ALL__' ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={handleDeleteAllProducts}
                          className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-extrabold text-white disabled:opacity-50"
                        >
                          {ar ? 'تأكيد حذف الكل' : 'Confirm Delete All'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-lg border border-slate-500/40 px-2.5 py-1.5 text-xs font-bold text-slate-400"
                        >
                          {ar ? 'إلغاء' : 'Cancel'}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirmDeleteId('prod:__ALL__')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-bold text-red-400 hover:bg-red-500/20 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {ar ? 'حذف جميع المنتجات' : 'Delete All Products'}
                      </button>
                    )}
                  </div>
                )}
                {data.products.length === 0 && (
                  <div className="rounded-[20px] border border-slate-200 bg-white p-6 text-center text-sm text-slate-400 dark:border-slate-700/70 dark:bg-[#1E293B]">
                    {ar ? 'المتجر فارغ حالياً — لا توجد منتجات.' : 'Store is currently empty — no products.'}
                  </div>
                )}
                {data.products.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-[20px] border border-slate-200 bg-white p-4 dark:border-slate-700/70 dark:bg-[#1E293B]"
                  >
                    {editingProdId === p.id ? (
                      <div className="space-y-2.5">
                        <div className="grid gap-2 sm:grid-cols-4">
                          <input
                            value={prodDraft.title}
                            onChange={(e) => setProdDraft({ ...prodDraft, title: e.target.value })}
                            className="sm:col-span-2 rounded-lg border border-slate-700 bg-[#0F172A] px-3 py-1.5 text-sm text-white"
                          />
                          <input
                            type="number"
                            value={prodDraft.pricePoints}
                            onChange={(e) => setProdDraft({ ...prodDraft, pricePoints: Number(e.target.value) })}
                            className="rounded-lg border border-slate-700 bg-[#0F172A] px-3 py-1.5 text-sm text-white"
                          />
                          <input
                            type="number"
                            value={prodDraft.stockCount}
                            onChange={(e) => setProdDraft({ ...prodDraft, stockCount: Number(e.target.value) })}
                            className="rounded-lg border border-slate-700 bg-[#0F172A] px-3 py-1.5 text-sm text-white"
                          />
                        </div>
                        <AdminImagePicker
                          label={ar ? 'صورة خلف المنتج' : 'Product Background Image'}
                          value={prodDraft.imageUrl}
                          onChange={(val) => setProdDraft({ ...prodDraft, imageUrl: val })}
                          onError={(msg) => flash('err', msg)}
                          ar={ar}
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleSaveProduct(p.id)}
                            className="rounded-lg bg-[#14C8A5] px-3 py-1 text-xs font-extrabold text-[#0B1120]"
                          >
                            {ar ? 'حفظ' : 'Save'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingProdId(null)}
                            className="rounded-lg border border-slate-600 px-3 py-1 text-xs text-slate-300"
                          >
                            {ar ? 'إلغاء' : 'Cancel'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-3">
                          {p.imageUrl && (
                            <img src={p.imageUrl} alt="" className="h-11 w-14 rounded-lg border border-slate-700 object-cover" />
                          )}
                          <div>
                            <p className="font-bold">
                              {p.title}{' '}
                              <span className="ms-1 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-[#14C8A5]">{p.tag}</span>
                            </p>
                            <p className="text-xs text-slate-400">
                              {p.pricePoints} pts · {ar ? 'المخزون' : 'Stock'}: {p.stockCount}
                            </p>
                          </div>
                        </div>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingProdId(p.id);
                              setProdDraft({
                                title: p.title,
                                pricePoints: p.pricePoints,
                                stockCount: p.stockCount,
                                tag: p.tag || '',
                                description: p.description || '',
                                imageUrl: p.imageUrl || '',
                              });
                            }}
                            className="rounded-lg border border-slate-600 p-2 text-[#14C8A5]"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          {confirmDeleteId === `prod:${p.id}` ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDeleteProduct(p.id)}
                              className="rounded-lg bg-red-600 px-2.5 py-1 text-xs font-bold text-white"
                            >
                              {ar ? 'تأكيد الحذف' : 'Confirm'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(`prod:${p.id}`)}
                              className="rounded-lg border border-red-500/40 p-2 text-red-400"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* GIVEAWAYS TAB */}
          {tab === 'giveaways' && (
            <div className="space-y-4">
              <form
                onSubmit={handleCreateGiveaway}
                className="space-y-3 rounded-[22px] border border-slate-200 bg-white p-5 dark:border-slate-700/70 dark:bg-[#1E293B]"
              >
                <h2 className="font-display text-base font-extrabold">{ar ? 'إنشاء سحب جديد' : 'Create Giveaway'}</h2>
                <div className="grid gap-3 sm:grid-cols-3">
                  <input
                    required
                    value={newGw.title}
                    onChange={(e) => setNewGw({ ...newGw, title: e.target.value })}
                    placeholder={ar ? 'عنوان السحب' : 'Title'}
                    className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-[#0F172A]"
                  />
                  <input
                    required
                    value={newGw.prize}
                    onChange={(e) => setNewGw({ ...newGw, prize: e.target.value })}
                    placeholder={ar ? 'الجائزة' : 'Prize'}
                    className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-[#0F172A]"
                  />
                  <input
                    type="number"
                    min={1}
                    value={newGw.maxEntries}
                    onChange={(e) => setNewGw({ ...newGw, maxEntries: Number(e.target.value) })}
                    placeholder="Max Entries"
                    className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-[#0F172A]"
                  />
                </div>
                <input
                  value={newGw.description}
                  onChange={(e) => setNewGw({ ...newGw, description: e.target.value })}
                  placeholder={ar ? 'وصف السحب' : 'Giveaway description'}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-[#0F172A]"
                />
                <AdminImagePicker
                  label={ar ? 'صورة خلفية السحب / الإعلان (اختياري)' : 'Giveaway Background Image (Optional)'}
                  value={newGw.imageUrl}
                  onChange={(val) => setNewGw({ ...newGw, imageUrl: val })}
                  onError={(msg) => flash('err', msg)}
                  ar={ar}
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="sd-press inline-flex items-center gap-1.5 rounded-xl bg-[#14C8A5] px-4 py-2 text-xs font-extrabold text-[#0B1120]"
                >
                  <Plus className="h-4 w-4" />
                  {ar ? 'نشر السحب' : 'Publish Giveaway'}
                </button>
              </form>

              <div className="space-y-2.5">
                {data.giveaways.map((g) => (
                  <div
                    key={g.id}
                    className="space-y-2 rounded-[20px] border border-slate-200 bg-white p-4 dark:border-slate-700/70 dark:bg-[#1E293B]"
                  >
                    {editingGwId === g.id ? (
                      <div className="space-y-2.5">
                        <div className="grid gap-2 sm:grid-cols-2">
                          <input
                            value={gwDraft.title}
                            onChange={(e) => setGwDraft({ ...gwDraft, title: e.target.value })}
                            placeholder={ar ? 'عنوان السحب' : 'Title'}
                            className="rounded-lg border border-slate-700 bg-[#0F172A] px-3 py-1.5 text-sm text-white"
                          />
                          <input
                            value={gwDraft.prize}
                            onChange={(e) => setGwDraft({ ...gwDraft, prize: e.target.value })}
                            placeholder={ar ? 'الجائزة' : 'Prize'}
                            className="rounded-lg border border-slate-700 bg-[#0F172A] px-3 py-1.5 text-sm text-white"
                          />
                        </div>
                        <input
                          value={gwDraft.description}
                          onChange={(e) => setGwDraft({ ...gwDraft, description: e.target.value })}
                          placeholder={ar ? 'الوصف' : 'Description'}
                          className="w-full rounded-lg border border-slate-700 bg-[#0F172A] px-3 py-1.5 text-sm text-white"
                        />
                        <AdminImagePicker
                          label={ar ? 'صورة خلفية السحب' : 'Giveaway Background Image'}
                          value={gwDraft.imageUrl}
                          onChange={(val) => setGwDraft({ ...gwDraft, imageUrl: val })}
                          onError={(msg) => flash('err', msg)}
                          ar={ar}
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handlePatchGiveaway(g.id, gwDraft)}
                            className="rounded-lg bg-[#14C8A5] px-3 py-1 text-xs font-extrabold text-[#0B1120]"
                          >
                            {ar ? 'حفظ' : 'Save'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingGwId(null)}
                            className="rounded-lg border border-slate-600 px-3 py-1 text-xs text-slate-300"
                          >
                            {ar ? 'إلغاء' : 'Cancel'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-3">
                            {g.imageUrl && (
                              <img src={g.imageUrl} alt="" className="h-11 w-14 rounded-lg border border-slate-700 object-cover" />
                            )}
                            <div>
                              <p className="font-bold">
                                {g.title}{' '}
                                <span
                                  className={`ms-1 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                    g.status === 'active'
                                      ? 'bg-emerald-500/15 text-emerald-400'
                                      : 'bg-slate-600/30 text-slate-300'
                                  }`}
                                >
                                  {g.status}
                                </span>
                              </p>
                              <p className="text-xs text-slate-400">
                                {g.prize} · {g.entriesCount ?? 0}/{g.maxEntries}
                                {g.winner ? ` · Winner: ${g.winner}` : ''}
                              </p>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingGwId(g.id);
                                setGwDraft({
                                  title: g.title,
                                  prize: g.prize,
                                  description: g.description || '',
                                  imageUrl: g.imageUrl || '',
                                });
                              }}
                              className="rounded-lg border border-slate-600 p-2 text-[#14C8A5]"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                handlePatchGiveaway(g.id, { status: g.status === 'active' ? 'ended' : 'active' })
                              }
                              className="rounded-lg border border-slate-600 px-2.5 py-1.5 text-xs font-bold text-amber-300"
                            >
                              {g.status === 'active' ? (ar ? 'إنهاء' : 'End') : ar ? 'تفعيل' : 'Reopen'}
                            </button>
                            {confirmDeleteId === `gw:${g.id}` ? (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleDeleteGiveaway(g.id)}
                                className="rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-bold text-white"
                              >
                                {ar ? 'تأكيد' : 'Confirm'}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(`gw:${g.id}`)}
                                className="rounded-lg border border-red-500/40 p-2 text-red-400"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <input
                            value={winnerDrafts[g.id] ?? g.winner ?? ''}
                            onChange={(e) => setWinnerDrafts({ ...winnerDrafts, [g.id]: e.target.value })}
                            placeholder={ar ? 'اسم الفائز...' : 'Winner username...'}
                            className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-[#0F172A] px-3 py-1.5 text-xs text-white"
                          />
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handlePatchGiveaway(g.id, { winner: winnerDrafts[g.id] ?? '', status: 'ended' })}
                            className="shrink-0 rounded-lg bg-[#F5B942] px-3 py-1.5 text-xs font-extrabold text-[#0B1120]"
                          >
                            {ar ? 'تعيين الفائز' : 'Set Winner'}
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* USERS TAB */}
          {tab === 'users' && (
            <div className="space-y-4">
              {/* Newest Members Live Highlights */}
              <div className="rounded-[20px] border border-emerald-500/35 bg-gradient-to-br from-emerald-500/10 via-[#0F172A] to-[#0F172A] p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <UserPlus className="h-4 w-4 text-emerald-400" />
                    <h3 className="font-display text-sm font-extrabold text-white sm:text-base">
                      {ar ? 'أحدث الأعضاء المسجلين (تحديث مباشر)' : 'Newest Members (Live Updates)'}
                    </h3>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                    <span className="rounded-lg bg-emerald-500/20 px-2 py-0.5 text-emerald-300">
                      {ar ? `جدد خلال 24 ساعة: ${userMetrics.new24hCount}` : `New 24h: ${userMetrics.new24hCount}`}
                    </span>
                    <span className="rounded-lg bg-sky-500/20 px-2 py-0.5 text-sky-300">
                      {ar ? `نشطون خلال 24 ساعة: ${userMetrics.active24hCount}` : `Active 24h: ${userMetrics.active24hCount}`}
                    </span>
                  </div>
                </div>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                  {userMetrics.recentJoined.map((u) => {
                    const isNew = parseIsoMs(u.createdAt) > 0 && nowMs - parseIsoMs(u.createdAt) <= DAY_MS;
                    return (
                      <div
                        key={`recent-${u.id}`}
                        className="rounded-xl border border-slate-700/70 bg-[#0B1120]/80 px-3 py-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate font-bold text-white">{u.username}</span>
                          {isNew && (
                            <span className="shrink-0 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-black text-emerald-300">
                              NEW
                            </span>
                          )}
                        </div>
                        <p className="mt-1 truncate text-[10px] text-slate-400">
                          {formatExactTime(u.createdAt, ar)}
                        </p>
                        {formatRelativeTime(u.createdAt, ar, nowMs) && (
                          <p className="text-[10px] font-bold text-emerald-400">
                            {formatRelativeTime(u.createdAt, ar, nowMs)}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Search, Filter Chips & Sort */}
              <div className="flex flex-wrap items-center gap-2.5 rounded-[20px] border border-slate-200 bg-white p-3 dark:border-slate-700/70 dark:bg-[#1E293B]">
                <div className="flex min-w-[200px] flex-1 items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#0F172A]">
                  <Search className="h-4 w-4 shrink-0 text-slate-400" />
                  <input
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder={ar ? 'ابحث بالاسم أو الإيميل...' : 'Search username, name, or email...'}
                    className="w-full bg-transparent text-xs outline-none sm:text-sm"
                  />
                  {userSearch && (
                    <button
                      type="button"
                      onClick={() => setUserSearch('')}
                      className="text-slate-400 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <select
                  value={userSort}
                  onChange={(e) => setUserSort(e.target.value as 'newest' | 'lastLogin' | 'points' | 'level')}
                  className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-bold outline-none focus:border-[#14C8A5] dark:border-slate-700 dark:bg-[#0F172A] dark:text-slate-200"
                >
                  <option value="newest">{ar ? 'ترتيب: أحدث انضمام' : 'Sort: Newest Joined'}</option>
                  <option value="lastLogin">{ar ? 'ترتيب: آخر دخول' : 'Sort: Last Login'}</option>
                  <option value="points">{ar ? 'ترتيب: النقاط' : 'Sort: Points'}</option>
                  <option value="level">{ar ? 'ترتيب: المستوى' : 'Sort: Level'}</option>
                </select>

                <div className="flex w-full flex-wrap items-center gap-1.5 pt-1">
                  {(
                    [
                      { id: 'all', label: ar ? `الكل (${data.users.length})` : `All (${data.users.length})` },
                      { id: 'new24h', label: ar ? `جدد 24س (${userMetrics.new24hCount})` : `New 24h (${userMetrics.new24hCount})` },
                      { id: 'active24h', label: ar ? `نشط 24س (${userMetrics.active24hCount})` : `Active 24h (${userMetrics.active24hCount})` },
                      { id: 'vip', label: 'VIP / Pro' },
                      { id: 'disabled', label: ar ? 'معطل' : 'Disabled' },
                    ] as const
                  ).map((chip) => (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => setUserFilter(chip.id)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                        userFilter === chip.id
                          ? 'bg-[#14C8A5] text-[#0B1120]'
                          : 'border border-slate-300/70 bg-slate-100 text-slate-600 hover:border-[#14C8A5]/50 dark:border-slate-700 dark:bg-[#0F172A] dark:text-slate-300'
                      }`}
                    >
                      {chip.label}
                    </button>
                  ))}
                  <span className="ms-auto text-[11px] font-semibold text-slate-400">
                    {ar ? `النتائج: ${filteredUsers.length}` : `Showing: ${filteredUsers.length}`}
                  </span>
                </div>
              </div>

              {filteredUsers.length === 0 ? (
                <div className="rounded-[20px] border border-slate-200 bg-white p-8 text-center text-sm text-slate-400 dark:border-slate-700/70 dark:bg-[#1E293B]">
                  {ar ? 'لا يوجد أعضاء مطابقون للبحث أو الفلتر.' : 'No members match your search or filter.'}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredUsers.map((u) => {
                    const isPrimaryOwner = u.email.trim().toLowerCase() === OWNER_EMAIL;
                    const isTargetAdmin = isOwnerEmail(u.email);
                    const isEditing = editingUserId === u.id;
                    const joinedMs = parseIsoMs(u.createdAt);
                    const isNew24h = joinedMs > 0 && nowMs - joinedMs <= DAY_MS;
                    const lastLoginIso = u.lastLoginAt || u.updatedAt || u.createdAt;
                    const joinedRel = formatRelativeTime(u.createdAt, ar, nowMs);
                    const loginRel = formatRelativeTime(lastLoginIso, ar, nowMs);
                    return (
                      <div
                        key={u.id}
                        className={`rounded-[20px] border p-4 ${
                          isNew24h
                            ? 'border-emerald-500/45 bg-white dark:bg-[#1E293B]'
                            : 'border-slate-200 bg-white dark:border-slate-700/70 dark:bg-[#1E293B]'
                        }`}
                      >
                        {isEditing ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              value={userDraft.plan}
                              onChange={(e) =>
                                setUserDraft({ ...userDraft, plan: e.target.value as 'free' | 'premium' | 'pro' })
                              }
                              className="rounded-lg border border-slate-700 bg-[#0F172A] px-3 py-1.5 text-xs text-white"
                            >
                              <option value="free">free</option>
                              <option value="premium">premium</option>
                              <option value="pro">pro</option>
                            </select>
                            <label className="flex items-center gap-1 text-[11px] font-bold text-slate-400">
                              <span>Pts</span>
                              <input
                                type="number"
                                min={0}
                                value={userDraft.points}
                                onChange={(e) => setUserDraft({ ...userDraft, points: Math.max(0, Number(e.target.value) || 0) })}
                                className="w-24 rounded-lg border border-slate-700 bg-[#0F172A] px-2.5 py-1.5 text-xs text-white"
                                placeholder="Points"
                              />
                            </label>
                            <label className="flex items-center gap-1 text-[11px] font-bold text-slate-400">
                              <span>Lv</span>
                              <input
                                type="number"
                                min={1}
                                value={userDraft.level}
                                onChange={(e) => {
                                  const nextLevel = Math.max(1, Math.floor(Number(e.target.value) || 1));
                                  setUserDraft({
                                    ...userDraft,
                                    level: nextLevel,
                                    xp: nextLevel > 1 ? (nextLevel - 1) * 100 : 1,
                                  });
                                }}
                                className="w-20 rounded-lg border border-slate-700 bg-[#0F172A] px-2.5 py-1.5 text-xs text-white"
                                placeholder="Level"
                              />
                            </label>
                            <label className="flex items-center gap-1 text-[11px] font-bold text-slate-400">
                              <span>XP</span>
                              <input
                                type="number"
                                min={1}
                                value={userDraft.xp}
                                onChange={(e) => {
                                  const nextXp = Math.max(1, Math.floor(Number(e.target.value) || 1));
                                  setUserDraft({
                                    ...userDraft,
                                    xp: nextXp,
                                    level: Math.max(1, Math.floor(nextXp / 100) + 1),
                                  });
                                }}
                                className="w-24 rounded-lg border border-slate-700 bg-[#0F172A] px-2.5 py-1.5 text-xs text-white"
                                placeholder="XP"
                              />
                            </label>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handlePatchUser(u.id, userDraft)}
                              className="rounded-lg bg-[#14C8A5] px-3 py-1.5 text-xs font-extrabold text-[#0B1120]"
                            >
                              {ar ? 'حفظ' : 'Save'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingUserId(null)}
                              className="rounded-lg border border-slate-600 px-3 py-1.5 text-xs text-slate-300"
                            >
                              {ar ? 'إلغاء' : 'Cancel'}
                            </button>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold">{u.username}</span>
                                {u.displayName && u.displayName !== u.username && (
                                  <span className="text-xs text-slate-400">({u.displayName})</span>
                                )}
                                {isNew24h && (
                                  <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-black text-emerald-400">
                                    {ar ? 'جديد' : 'NEW'}
                                  </span>
                                )}
                                {isPrimaryOwner ? (
                                  <span className="rounded bg-[#F5B942]/20 px-1.5 py-0.5 text-[10px] font-extrabold text-[#F5B942]">
                                    OWNER
                                  </span>
                                ) : isTargetAdmin ? (
                                  <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-extrabold text-sky-400">
                                    ADMIN
                                  </span>
                                ) : null}
                                <span className="rounded bg-[#14C8A5]/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#14C8A5]">
                                  {u.plan}
                                </span>
                                {u.disabled && (
                                  <span className="rounded bg-red-500/20 px-1.5 py-0.5 text-[10px] font-bold text-red-400">
                                    DISABLED
                                  </span>
                                )}
                              </div>
                              <p className="truncate text-xs text-slate-400">
                                {u.email} · {u.points} pts · {u.xp} XP · Lv.{u.level}
                              </p>
                              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-0.5 text-[11px] font-semibold">
                                <span className="inline-flex items-center gap-1 text-emerald-400">
                                  <UserPlus className="h-3 w-3 shrink-0" />
                                  <span>{ar ? 'انضم:' : 'Joined:'}</span>
                                  <span className="font-mono">{formatExactTime(u.createdAt, ar)}</span>
                                  {joinedRel && <span className="text-emerald-300/80">({joinedRel})</span>}
                                </span>
                                <span className="inline-flex items-center gap-1 text-sky-400">
                                  <Clock className="h-3 w-3 shrink-0" />
                                  <span>{ar ? 'آخر دخول:' : 'Last login:'}</span>
                                  <span className="font-mono">{formatExactTime(lastLoginIso, ar)}</span>
                                  {loginRel && <span className="text-sky-300/80">({loginRel})</span>}
                                </span>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingUserId(u.id);
                                  setUserDraft({ plan: u.plan, points: u.points, xp: u.xp, level: u.level });
                                }}
                                className="rounded-lg border border-slate-600 p-2 text-[#14C8A5]"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              {!isPrimaryOwner && (
                                <>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handlePatchUser(u.id, { disabled: !u.disabled })}
                                    className="rounded-lg border border-slate-600 p-2 text-amber-300"
                                    title={u.disabled ? 'Enable' : 'Disable'}
                                  >
                                    {u.disabled ? <CheckCircle2 className="h-4 w-4" /> : <Ban className="h-4 w-4" />}
                                  </button>
                                  {confirmDeleteId === `usr:${u.id}` ? (
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => handleDeleteUser(u.id)}
                                      className="rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-bold text-white"
                                    >
                                      {ar ? 'تأكيد' : 'Confirm'}
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(`usr:${u.id}`)}
                                      className="rounded-lg border border-red-500/40 p-2 text-red-400"
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
          {tab === 'referrals' && (
            <AdminReferralsTab
              lang={lang}
              ownerEmail={user.email}
              onPendingCountChange={setPendingReferralPayoutsCount}
              onNotice={flash}
            />
          )}
        </>
      )}
    </div>
  );
}
