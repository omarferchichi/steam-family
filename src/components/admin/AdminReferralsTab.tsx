import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Clock, RefreshCw, Search, Wallet, XCircle } from 'lucide-react';
import type {
  AdminReferralOverview,
  Lang,
  ReferralPayoutItem,
  ReferralQualificationStatus,
  ReferralRecordItem,
} from '../../types/steamdrop';
import { apiRequest } from '../../lib/api';
import {
  loadAdminReferralsFromFirestore,
  moderateReferralInFirestore,
  reviewReferralPayoutInFirestore,
} from '../../lib/firebase';

interface AdminReferralsTabProps {
  lang: Lang;
  ownerEmail: string;
  onPendingCountChange?: (count: number) => void;
  onNotice?: (kind: 'ok' | 'err', text: string) => void;
}

function formatDate(iso: string, ar: boolean): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(ar ? 'ar-EG' : 'en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AdminReferralsTab({
  lang,
  ownerEmail,
  onPendingCountChange,
  onNotice,
}: AdminReferralsTabProps) {
  const ar = lang === 'ar';
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [payouts, setPayouts] = useState<ReferralPayoutItem[]>([]);
  const [referrals, setReferrals] = useState<ReferralRecordItem[]>([]);
  const [refFilter, setRefFilter] = useState<'all' | ReferralQualificationStatus>('all');
  const [search, setSearch] = useState('');
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [serverRes, fsRes] = await Promise.all([
        apiRequest<AdminReferralOverview>('/api/admin/referrals').catch(() => null),
        loadAdminReferralsFromFirestore().catch(() => ({ referrals: [], payouts: [] })),
      ]);

      // Merge payouts deduplicated by id
      const payMap = new Map<string, ReferralPayoutItem>();
      for (const p of serverRes?.payouts || []) payMap.set(p.id, p);
      for (const p of fsRes.payouts) {
        const prev = payMap.get(p.id);
        if (!prev) {
          payMap.set(p.id, p);
        } else if (prev.status === 'pending' && p.status !== 'pending') {
          payMap.set(p.id, p);
        } else if (!prev.payoutMethod && p.payoutMethod) {
          payMap.set(p.id, { ...prev, payoutMethod: p.payoutMethod });
        }
      }
      const mergedPayouts = Array.from(payMap.values()).sort((a, b) => {
        if (a.status === 'pending' && b.status !== 'pending') return -1;
        if (a.status !== 'pending' && b.status === 'pending') return 1;
        return Date.parse(b.createdAt) - Date.parse(a.createdAt);
      });

      // Merge referrals deduplicated by inviteeUid/id
      const refMap = new Map<string, ReferralRecordItem>();
      for (const r of serverRes?.referrals || []) refMap.set(r.inviteeUid || r.id, r);
      for (const r of fsRes.referrals) {
        const key = r.inviteeUid || r.id;
        const prev = refMap.get(key);
        if (!prev) {
          refMap.set(key, r);
        } else {
          const prevRank = prev.status === 'qualified' ? 2 : prev.status === 'rejected' ? 1 : 0;
          const nextRank = r.status === 'qualified' ? 2 : r.status === 'rejected' ? 1 : 0;
          refMap.set(key, nextRank > prevRank ? { ...prev, ...r } : prev);
        }
      }
      const mergedRefs = Array.from(refMap.values()).sort(
        (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
      );

      setPayouts(mergedPayouts);
      setReferrals(mergedRefs);
      onPendingCountChange?.(mergedPayouts.filter((p) => p.status === 'pending').length);
    } finally {
      setLoading(false);
    }
  }, [onPendingCountChange]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const summary = useMemo(() => {
    const pendingPayouts = payouts.filter((p) => p.status === 'pending');
    const paidPayouts = payouts.filter((p) => p.status === 'paid');
    return {
      totalReferrals: referrals.length,
      pendingReturnCount: referrals.filter((r) => r.status === 'pending_return').length,
      qualifiedCount: referrals.filter((r) => r.status === 'qualified').length,
      rejectedCount: referrals.filter((r) => r.status === 'rejected').length,
      pendingPayoutsCount: pendingPayouts.length,
      pendingBalanceUsd: pendingPayouts.reduce((s, p) => s + p.amountUsd, 0),
      paidBalanceUsd: paidPayouts.reduce((s, p) => s + p.amountUsd, 0),
    };
  }, [payouts, referrals]);

  const filteredReferrals = useMemo(() => {
    const q = search.trim().toLowerCase();
    return referrals.filter((r) => {
      if (refFilter !== 'all' && r.status !== refFilter) return false;
      if (!q) return true;
      return (
        r.inviteeName.toLowerCase().includes(q) ||
        (r.inviterName || '').toLowerCase().includes(q) ||
        r.inviterUid.toLowerCase().includes(q) ||
        (r.inviteeUid || '').toLowerCase().includes(q)
      );
    });
  }, [referrals, refFilter, search]);

  const handleReview = async (payout: ReferralPayoutItem, action: 'paid' | 'rejected') => {
    setBusyId(payout.id);
    const reason = action === 'rejected' ? rejectReason.trim() || (ar ? 'مرفوض بعد المراجعة' : 'Rejected after review') : '';
    try {
      await Promise.allSettled([
        apiRequest(`/api/admin/referrals/payouts/${encodeURIComponent(payout.id)}/review`, {
          method: 'POST',
          body: JSON.stringify({ action, reason }),
        }),
        reviewReferralPayoutInFirestore({
          payoutId: payout.id,
          action,
          reason,
          reviewerEmail: ownerEmail,
        }),
      ]);
      const now = new Date().toISOString();
      setPayouts((prev) => {
        const next = prev.map((p) =>
          p.id === payout.id
            ? {
                ...p,
                status: action,
                rejectReason: action === 'rejected' ? reason : null,
                reviewedAt: now,
                reviewedBy: ownerEmail,
              }
            : p
        );
        onPendingCountChange?.(next.filter((p) => p.status === 'pending').length);
        return next;
      });
      setRejectingId(null);
      setRejectReason('');
      onNotice?.(
        'ok',
        action === 'paid'
          ? ar
            ? `تم اعتماد دفع $${payout.amountUsd.toFixed(2)} لـ ${payout.inviterName}.`
            : `Marked $${payout.amountUsd.toFixed(2)} payout paid for ${payout.inviterName}.`
          : ar
            ? `تم رفض طلب الدفع لـ ${payout.inviterName}.`
            : `Rejected payout request for ${payout.inviterName}.`
      );
    } catch (err) {
      onNotice?.('err', err instanceof Error ? err.message : ar ? 'فشل التحديث' : 'Update failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleModerateReferral = async (r: ReferralRecordItem, status: ReferralQualificationStatus) => {
    const uid = r.inviteeUid || r.id;
    setBusyId(uid);
    try {
      const ok = await moderateReferralInFirestore({
        inviteeUid: uid,
        status,
        rejectReason: status === 'rejected' ? 'Flagged by admin' : null,
      });
      if (!ok) {
        onNotice?.('err', ar ? 'تعذّر تحديث السجل.' : 'Could not update referral.');
        return;
      }
      setReferrals((prev) =>
        prev.map((item) => ((item.inviteeUid || item.id) === uid ? { ...item, status } : item))
      );
      onNotice?.('ok', ar ? 'تم تحديث حالة الدعوة.' : 'Referral status updated.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* KPI strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: ar ? 'إجمالي الدعوات' : 'Total Invites', val: summary.totalReferrals, cls: 'text-slate-900 dark:text-white' },
          { label: ar ? 'بانتظار يوم آخر' : 'Waiting Day 2', val: summary.pendingReturnCount, cls: 'text-sky-500' },
          { label: ar ? 'مؤهلة' : 'Qualified', val: summary.qualifiedCount, cls: 'text-emerald-500' },
          { label: ar ? 'مرفوضة' : 'Rejected', val: summary.rejectedCount, cls: 'text-rose-500' },
          { label: ar ? 'دفعات معلّقة' : 'Pending USD', val: `$${summary.pendingBalanceUsd.toFixed(2)}`, cls: 'text-[#F5B731]' },
          { label: ar ? 'تم دفعها' : 'Paid USD', val: `$${summary.paidBalanceUsd.toFixed(2)}`, cls: 'text-[#14C8A5]' },
        ].map((k) => (
          <div
            key={k.label}
            className="rounded-2xl border border-slate-200 bg-white p-3.5 text-center dark:border-slate-700/70 dark:bg-[#1E293B]"
          >
            <p className={`font-display text-xl font-extrabold ${k.cls}`}>{k.val}</p>
            <p className="mt-0.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">{k.label}</p>
          </div>
        ))}
      </div>

      {/* Payout review queue */}
      <section className="space-y-3 rounded-[22px] border border-slate-200 bg-white p-4 dark:border-slate-700/70 dark:bg-[#1E293B] sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Wallet className="h-5 w-5 text-[#F5B731]" />
            <h2 className="font-display text-lg font-extrabold">
              {ar ? 'طلبات سحب 5.00$ (مراجعة الدفع)' : '$5.00 Referral Payout Queue'}
            </h2>
          </div>
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-bold dark:border-slate-700"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{ar ? 'تحديث' : 'Refresh'}</span>
          </button>
        </div>

        {loading && payouts.length === 0 ? (
          <div className="sd-shimmer h-28 rounded-xl" />
        ) : payouts.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
            {ar
              ? 'لا توجد طلبات دفع 5$ حتى الآن. ستظهر هنا تلقائياً فور وصول أي عضو إلى 1000 دعوة مؤهلة.'
              : 'No $5.00 payout requests yet. Requests appear here automatically once a member reaches 1,000 qualified referrals.'}
          </p>
        ) : (
          <div className="space-y-3">
            {payouts.map((p) => (
              <div
                key={p.id}
                className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-[#0F172A]"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
                      {p.inviterName}{' '}
                      <span className="font-mono text-[#F5B731]">${p.amountUsd.toFixed(2)}</span>{' '}
                      <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        · {ar ? `دورة #${p.cycleNumber}` : `Cycle #${p.cycleNumber}`} ({p.qualifiedCount})
                      </span>
                    </p>
                    <p className="break-all text-xs text-slate-500 dark:text-slate-400">
                      {p.inviterEmail || p.inviterUid} · {formatDate(p.createdAt, ar)}
                    </p>
                    <p className="text-xs font-semibold text-[#0D9488] dark:text-[#14C8A5]">
                      {ar ? 'وسيلة الدفع:' : 'Payout method:'}{' '}
                      {p.payoutMethod || (ar ? 'لم يضفها بعد' : 'Not provided yet')}
                    </p>
                    {p.rejectReason && (
                      <p className="text-xs text-rose-500">
                        {ar ? 'سبب الرفض:' : 'Reject reason:'} {p.rejectReason}
                      </p>
                    )}
                  </div>

                  {p.status === 'pending' ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={busyId === p.id}
                        onClick={() => handleReview(p, 'paid')}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-extrabold text-[#071521] hover:brightness-105 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>{ar ? 'اعتماد وتم الدفع' : 'Mark Paid'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === p.id}
                        onClick={() => {
                          setRejectingId(rejectingId === p.id ? null : p.id);
                          setRejectReason('');
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 px-3 py-2 text-xs font-bold text-rose-500 hover:bg-rose-500/10"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        <span>{ar ? 'رفض' : 'Reject'}</span>
                      </button>
                    </div>
                  ) : (
                    <span
                      className={`inline-flex items-center rounded-lg px-2.5 py-1 text-xs font-bold ${
                        p.status === 'paid'
                          ? 'bg-emerald-500/15 text-emerald-500'
                          : 'bg-rose-500/15 text-rose-500'
                      }`}
                    >
                      {p.status === 'paid' ? (ar ? 'مدفوع' : 'Paid') : ar ? 'مرفوض' : 'Rejected'}
                    </span>
                  )}
                </div>

                {rejectingId === p.id && p.status === 'pending' && (
                  <div className="flex flex-col gap-2 border-t border-slate-200 pt-2.5 dark:border-slate-700 sm:flex-row">
                    <input
                      value={rejectReason}
                      maxLength={240}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder={ar ? 'سبب الرفض (اختياري)' : 'Reason for rejection (optional)'}
                      className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-[#1E293B]"
                    />
                    <button
                      type="button"
                      disabled={busyId === p.id}
                      onClick={() => handleReview(p, 'rejected')}
                      className="rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-bold text-white"
                    >
                      {ar ? 'تأكيد الرفض' : 'Confirm Reject'}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Filterable Referrals Ledger */}
      <section className="space-y-3 rounded-[22px] border border-slate-200 bg-white p-4 dark:border-slate-700/70 dark:bg-[#1E293B] sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-lg font-extrabold">
            {ar ? 'سجل الدعوات' : 'Referrals Ledger'}
          </h2>
          <div className="flex flex-wrap items-center gap-1.5">
            {(['all', 'pending_return', 'qualified', 'rejected'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setRefFilter(f)}
                className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                  refFilter === f
                    ? 'bg-[#14C8A5] text-[#0B1120]'
                    : 'border border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                {f === 'all'
                  ? ar
                    ? 'الكل'
                    : 'All'
                  : f === 'pending_return'
                    ? ar
                      ? 'بانتظار يوم 2'
                      : 'Day 2'
                    : f === 'qualified'
                      ? ar
                        ? 'مؤهل'
                        : 'Qualified'
                      : ar
                        ? 'مرفوض'
                        : 'Rejected'}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#0F172A]">
          <Search className="h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={ar ? 'بحث باسم المدعو أو صاحب الرابط...' : 'Search invitee or inviter...'}
            className="w-full bg-transparent text-xs outline-none dark:text-white"
          />
        </div>

        {filteredReferrals.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
            {ar ? 'لا توجد سجلات مطابقة.' : 'No matching referral records.'}
          </p>
        ) : (
          <div className="space-y-2">
            {filteredReferrals.slice(0, 100).map((r) => {
              const uid = r.inviteeUid || r.id;
              return (
                <div
                  key={uid}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-700 dark:bg-[#0F172A]"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                      {r.inviteeName}{' '}
                      <span className="font-normal text-slate-500 dark:text-slate-400">
                        ← {r.inviterName || r.inviterUid.slice(0, 8)}
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {formatDate(r.createdAt, ar)}
                      {r.qualifiedDayUtc ? ` · ✓ ${r.qualifiedDayUtc}` : ''}
                      {r.rejectReason ? ` · ${r.rejectReason}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-bold ${
                        r.status === 'qualified'
                          ? 'bg-emerald-500/15 text-emerald-500'
                          : r.status === 'rejected'
                            ? 'bg-rose-500/15 text-rose-500'
                            : 'bg-sky-500/15 text-sky-500'
                      }`}
                    >
                      {r.status === 'qualified' ? (
                        <CheckCircle2 className="h-3 w-3" />
                      ) : r.status === 'rejected' ? (
                        <XCircle className="h-3 w-3" />
                      ) : (
                        <Clock className="h-3 w-3" />
                      )}
                      <span>{r.status}</span>
                    </span>

                    {r.status !== 'rejected' ? (
                      <button
                        type="button"
                        disabled={busyId === uid}
                        onClick={() => handleModerateReferral(r, 'rejected')}
                        className="rounded-lg border border-rose-500/40 px-2 py-0.5 text-[10px] font-bold text-rose-500 hover:bg-rose-500/10"
                      >
                        {ar ? 'رفض' : 'Flag'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busyId === uid}
                        onClick={() => handleModerateReferral(r, 'pending_return')}
                        className="rounded-lg border border-slate-400/40 px-2 py-0.5 text-[10px] font-bold text-slate-400 hover:bg-white/10"
                      >
                        {ar ? 'إرجاع' : 'Restore'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
