import { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Coins,
  Crown,
  Gift,
  Loader2,
  ShoppingBag,
  Sparkles,
  User,
  Users,
  RefreshCw,
} from 'lucide-react';
import { AuthUser, Lang, NotificationItem, NotificationType } from '../types/steamdrop';
import { apiRequest, timeAgo } from '../lib/api';
import {
  isOwnerEmail,
  loadNotificationsFromFirestore,
  markNotificationsReadInFirestore,
} from '../lib/firebase';

type NotifFilter = 'all' | 'sales' | 'points';

interface NotificationsPageProps {
  lang: Lang;
  user: AuthUser;
  onOpenProfile?: (uid: string) => void;
  onOpenDrop?: (dropId: string) => void;
  onUnreadCleared?: () => void;
}

function classifyFilter(n: NotificationItem): 'sales' | 'points' | 'other' {
  const t: NotificationType | undefined = n.type;
  if (
    t === 'drop_sale' ||
    t === 'store_order_admin' ||
    t === 'store_buy' ||
    t === 'drop_buy' ||
    t === 'premium_buy'
  ) {
    return 'sales';
  }
  if (
    t === 'wheel_win' ||
    t === 'ad_reward' ||
    t === 'referral' ||
    t === 'referral_welcome' ||
    t === 'redeem_code'
  ) {
    return 'points';
  }
  const hay = `${n.title} ${n.body}`.toLowerCase();
  if (/bought|purchased|redeemed|order|unlocked|اشتر|مبيعات|طلب/.test(hay)) return 'sales';
  if (/pts|points|wheel|ad |referral|bonus|نقط|عجلة|إعلان|دعوة|إحالة/.test(hay)) return 'points';
  return 'other';
}

function isPointsRelated(n: NotificationItem): boolean {
  if (typeof n.pointsDelta === 'number' && n.pointsDelta !== 0) return true;
  return classifyFilter(n) === 'points';
}

function renderTypeIcon(n: NotificationItem) {
  switch (n.type) {
    case 'drop_sale':
    case 'store_order_admin':
      return {
        icon: <ShoppingBag className="h-4 w-4" />,
        cls: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
      };
    case 'store_buy':
    case 'drop_buy':
      return {
        icon: <ShoppingBag className="h-4 w-4" />,
        cls: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
      };
    case 'premium_buy':
      return {
        icon: <Crown className="h-4 w-4" />,
        cls: 'bg-[#F5B942]/15 text-[#F5B942] border-[#F5B942]/30',
      };
    case 'wheel_win':
    case 'ad_reward':
      return {
        icon: <Coins className="h-4 w-4" />,
        cls: 'bg-[#F5B942]/15 text-[#F5B942] border-[#F5B942]/30',
      };
    case 'referral':
    case 'referral_welcome':
      return {
        icon: <Users className="h-4 w-4" />,
        cls: 'bg-[#14C8A5]/15 text-[#14C8A5] border-[#14C8A5]/30',
      };
    case 'redeem_code':
      return {
        icon: <Gift className="h-4 w-4" />,
        cls: 'bg-violet-500/15 text-violet-400 border-violet-500/30',
      };
    case 'drop_published':
      return {
        icon: <Sparkles className="h-4 w-4" />,
        cls: 'bg-[#14C8A5]/15 text-[#14C8A5] border-[#14C8A5]/30',
      };
    default:
      return {
        icon: <Bell className="h-4 w-4" />,
        cls: 'bg-[#14C8A5]/15 text-[#14C8A5] border-[#14C8A5]/30',
      };
  }
}

export function NotificationsPage({
  lang,
  user,
  onOpenProfile,
  onOpenDrop,
  onUnreadCleared,
}: NotificationsPageProps) {
  const ar = lang === 'ar';
  const isAdmin = isOwnerEmail(user.email);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<NotifFilter>('all');

  const fetchAll = async () => {
    setLoading(true);
    try {
      const [cloudRes, srvRes] = await Promise.all([
        loadNotificationsFromFirestore(user.id, isAdmin).catch(() => ({
          items: [] as NotificationItem[],
          unreadNotifIds: [] as string[],
          unreadOrderIds: [] as string[],
          unreadCount: 0,
        })),
        apiRequest<{ notifications: NotificationItem[] }>('/api/notifications').catch(() => ({
          notifications: [] as NotificationItem[],
        })),
      ]);

      const merged: NotificationItem[] = [...cloudRes.items];
      const existingFingerprints = new Set(
        cloudRes.items.map((n) => `${n.title.toLowerCase().trim()}|${n.createdAt.slice(0, 16)}`)
      );

      for (const sn of srvRes.notifications || []) {
        const fp = `${(sn.title || '').toLowerCase().trim()}|${(sn.createdAt || '').slice(0, 16)}`;
        if (existingFingerprints.has(fp)) continue;
        // Skip duplicate server entry if same title exists within cloud items
        const sameTitleRecent = cloudRes.items.some(
          (cn) =>
            cn.title.toLowerCase().trim() === (sn.title || '').toLowerCase().trim() &&
            Math.abs(new Date(cn.createdAt).getTime() - new Date(sn.createdAt).getTime()) < 120_000
        );
        if (sameTitleRecent) continue;
        merged.push({ ...sn, source: 'server' });
      }

      merged.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      setItems(merged);

      if (cloudRes.unreadNotifIds.length > 0 || cloudRes.unreadOrderIds.length > 0) {
        void markNotificationsReadInFirestore(
          user.id,
          cloudRes.unreadNotifIds,
          cloudRes.unreadOrderIds,
          isAdmin
        );
      }
      onUnreadCleared?.();
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id, isAdmin]);

  const counts = useMemo(() => {
    let sales = 0;
    let points = 0;
    for (const n of items) {
      if (classifyFilter(n) === 'sales') sales += 1;
      if (isPointsRelated(n)) points += 1;
    }
    return { all: items.length, sales, points };
  }, [items]);

  const filtered = useMemo(() => {
    if (filter === 'all') return items;
    if (filter === 'sales') return items.filter((n) => classifyFilter(n) === 'sales');
    return items.filter((n) => isPointsRelated(n));
  }, [filter, items]);

  return (
    <div className="mx-auto max-w-2xl space-y-5 px-3 py-4 sm:px-4 sm:py-6">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#14C8A5]/15 text-[#14C8A5]">
            <Bell className="h-5 w-5" />
          </span>
          <div>
            <h1 className="font-display text-2xl font-extrabold text-slate-900 dark:text-white">
              {ar ? 'الإشعارات' : 'Notifications'}
            </h1>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {ar
                ? 'المشترون، مبيعات الحسابات، المتجر، وسجل النقاط'
                : 'Buyers, account sales, store orders, and points activity'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void fetchAll()}
          disabled={loading}
          aria-label={ar ? 'تحديث' : 'Refresh'}
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:border-[#14C8A5]/50 hover:text-[#14C8A5] disabled:opacity-50 dark:border-slate-700/70 dark:bg-[#1E293B] dark:text-slate-300"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {(
          [
            { key: 'all', label: ar ? `الكل (${counts.all})` : `All (${counts.all})` },
            {
              key: 'sales',
              label: ar ? `المشتريات والمبيعات (${counts.sales})` : `Sales & Orders (${counts.sales})`,
            },
            { key: 'points', label: ar ? `النقاط (${counts.points})` : `Points (${counts.points})` },
          ] as Array<{ key: NotifFilter; label: string }>
        ).map((tab) => {
          const active = filter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilter(tab.key)}
              className={`shrink-0 rounded-xl border px-3.5 py-2 text-xs font-extrabold transition-colors ${
                active
                  ? 'border-[#14C8A5]/60 bg-[#14C8A5]/15 text-[#14C8A5]'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-[#14C8A5]/40 dark:border-slate-700/70 dark:bg-[#1E293B] dark:text-slate-300'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Notifications List */}
      <div className="space-y-2.5">
        {loading && items.length === 0 ? (
          <div className="flex items-center justify-center gap-2 rounded-[20px] border border-slate-200 bg-white p-10 text-xs font-semibold text-slate-400 dark:border-slate-700/70 dark:bg-[#1E293B]">
            <Loader2 className="h-4 w-4 animate-spin text-[#14C8A5]" />
            <span>{ar ? 'جاري تحميل الإشعارات...' : 'Loading notifications...'}</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-[20px] border border-slate-200 bg-white p-8 text-center text-xs font-semibold text-slate-400 dark:border-slate-700/70 dark:bg-[#1E293B]">
            {ar
              ? filter === 'sales'
                ? 'لا توجد إشعارات مبيعات أو مشتريات بعد.'
                : filter === 'points'
                ? 'لا توجد إشعارات نقاط بعد.'
                : 'لا توجد إشعارات بعد.'
              : filter === 'sales'
              ? 'No sales or purchase notifications yet.'
              : filter === 'points'
              ? 'No points notifications yet.'
              : 'No notifications yet.'}
          </div>
        ) : (
          filtered.map((n) => {
            const { icon, cls } = renderTypeIcon(n);
            const hasPointsBadge = typeof n.pointsDelta === 'number' && n.pointsDelta !== 0;
            const isAdminOrder = n.type === 'store_order_admin';
            const pointsLabel = hasPointsBadge
              ? isAdminOrder
                ? `${Math.abs(n.pointsDelta!)} pts`
                : n.pointsDelta! > 0
                ? `+${n.pointsDelta} pts`
                : `${n.pointsDelta} pts`
              : null;
            const pointsTone = isAdminOrder
              ? 'border-[#14C8A5]/40 bg-[#14C8A5]/10 text-[#14C8A5]'
              : (n.pointsDelta ?? 0) > 0
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
              : 'border-amber-500/40 bg-amber-500/10 text-amber-400';

            const canOpenActor =
              Boolean(onOpenProfile && n.actorUid && n.actorUid !== user.id && n.actorName);

            return (
              <div
                key={n.id}
                className={`rounded-[18px] border bg-white p-4 dark:bg-[#1E293B] ${
                  !n.read
                    ? 'border-[#14C8A5]/50'
                    : 'border-slate-200 dark:border-slate-700/70'
                }`}
              >
                <div className="flex items-start gap-3">
                  <span
                    className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${cls}`}
                  >
                    {icon}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        {!n.read && (
                          <span className="h-2 w-2 shrink-0 rounded-full bg-[#14C8A5]" />
                        )}
                        <p className="truncate text-sm font-extrabold text-slate-900 dark:text-white">
                          {n.title}
                        </p>
                      </div>
                      <span className="shrink-0 text-[11px] font-medium text-slate-400">
                        {timeAgo(n.createdAt)}
                      </span>
                    </div>

                    <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {n.body}
                    </p>

                    {(pointsLabel || (n.actorName && n.actorUid !== user.id) || n.dropId) && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-2">
                        {pointsLabel && (
                          <span
                            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 font-mono text-[11px] font-extrabold ${pointsTone}`}
                          >
                            <Coins className="h-3 w-3" />
                            {pointsLabel}
                          </span>
                        )}

                        {n.actorName && n.actorUid !== user.id && (
                          canOpenActor ? (
                            <button
                              type="button"
                              onClick={() => onOpenProfile?.(n.actorUid!)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-bold text-slate-700 hover:border-[#14C8A5]/50 hover:text-[#14C8A5] dark:border-slate-600 dark:bg-slate-800/80 dark:text-slate-200"
                            >
                              <User className="h-3 w-3 text-[#14C8A5]" />
                              <span>{n.actorName}</span>
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-bold text-slate-700 dark:border-slate-600 dark:bg-slate-800/80 dark:text-slate-200">
                              <User className="h-3 w-3 text-[#14C8A5]" />
                              <span>{n.actorName}</span>
                            </span>
                          )
                        )}

                        {n.dropId && onOpenDrop && (
                          <button
                            type="button"
                            onClick={() => onOpenDrop(n.dropId!)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#14C8A5]/35 bg-[#14C8A5]/10 px-2 py-0.5 text-[11px] font-bold text-[#14C8A5] hover:bg-[#14C8A5]/20"
                          >
                            {ar ? 'عرض الحساب' : 'View Account'}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
