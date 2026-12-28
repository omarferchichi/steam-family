import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Gift,
  Link2,
  RefreshCw,
  Share2,
  ShieldCheck,
  UserPlus,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import type {
  AuthUser,
  Lang,
  ReferralPayoutItem,
  ReferralProgramStatus,
  ReferralRecordItem,
} from '../types/steamdrop';
import { apiRequest } from '../lib/api';
import {
  createReferralPayoutInFirestore,
  loadInviterReferralsFromFirestore,
  loadMyReferralPayoutsFromFirestore,
  loadReferralPayoutMethodFromFirestore,
  saveReferralPayoutMethodInFirestore,
} from '../lib/firebase';

const REFERRALS_PER_PAYOUT = 1000;
const REWARD_USD = 5;

interface InviteEarnPageProps {
  lang: Lang;
  user: AuthUser;
  onBack: () => void;
  onUserUpdated: (u: AuthUser) => void;
}

function formatDateShort(iso: string, ar: boolean): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(ar ? 'ar-EG' : 'en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function rejectReasonLabel(reason: string | null | undefined, ar: boolean): string {
  if (!reason) return ar ? 'غير مؤهل' : 'Not eligible';
  if (reason === 'duplicate_email') return ar ? 'بريد إلكتروني مكرر' : 'Duplicate email';
  if (reason === 'duplicate_device') return ar ? 'نفس الجهاز/الشبكة' : 'Same device/network';
  return reason;
}

function payoutStatusBadge(status: ReferralPayoutItem['status'], ar: boolean) {
  if (status === 'paid') {
    return {
      text: ar ? 'مدفوع' : 'Paid',
      cls: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
    };
  }
  if (status === 'rejected') {
    return {
      text: ar ? 'مرفوض' : 'Rejected',
      cls: 'border-rose-500/35 bg-rose-500/12 text-rose-700 dark:text-rose-300',
    };
  }
  return {
    text: ar ? 'معلّق للمراجعة' : 'Pending Review',
    cls: 'border-[#F5B731]/40 bg-[#F5B731]/15 text-amber-800 dark:text-[#F5D377]',
  };
}

function referralStatusBadge(status: ReferralRecordItem['status'], ar: boolean) {
  if (status === 'qualified') {
    return {
      text: ar ? 'مؤهل ✓' : 'Qualified ✓',
      icon: <CheckCircle2 className="h-3.5 w-3.5" />,
      cls: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
    };
  }
  if (status === 'rejected') {
    return {
      text: ar ? 'مرفوض' : 'Rejected',
      icon: <XCircle className="h-3.5 w-3.5" />,
      cls: 'border-rose-500/35 bg-rose-500/12 text-rose-700 dark:text-rose-300',
    };
  }
  return {
    text: ar ? 'بانتظار يوم آخر' : 'Waiting Day 2',
    icon: <Clock className="h-3.5 w-3.5" />,
    cls: 'border-sky-500/35 bg-sky-500/12 text-sky-700 dark:text-sky-300',
  };
}

export function InviteEarnPage({ lang, user, onBack, onUserUpdated }: InviteEarnPageProps) {
  const ar = lang === 'ar';
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<ReferralProgramStatus | null>(null);
  const [referrals, setReferrals] = useState<ReferralRecordItem[]>([]);
  const [payouts, setPayouts] = useState<ReferralPayoutItem[]>([]);
  const [payoutMethod, setPayoutMethod] = useState('');
  const [savingMethod, setSavingMethod] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [claimCode, setClaimCode] = useState('');
  const [claiming, setClaiming] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const flash = useCallback((kind: 'ok' | 'err', text: string) => {
    setNotice({ kind, text });
    window.setTimeout(() => setNotice(null), 4500);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [serverRes, fsRefs, fsPayouts, fsMethod] = await Promise.all([
        apiRequest<ReferralProgramStatus>('/api/referrals/status').catch(() => null),
        loadInviterReferralsFromFirestore(user.id).catch(() => []),
        loadMyReferralPayoutsFromFirestore(user.id).catch(() => []),
        loadReferralPayoutMethodFromFirestore(user.id).catch(() => ''),
      ]);

      // Merge referrals (server + Firestore) deduplicated by inviteeUid/id
      const refMap = new Map<string, ReferralRecordItem>();
      for (const r of serverRes?.recentReferrals || []) {
        const key = r.inviteeUid || r.id;
        refMap.set(key, r);
      }
      for (const r of fsRefs) {
        const key = r.inviteeUid || r.id;
        const prev = refMap.get(key);
        if (!prev) {
          refMap.set(key, r);
        } else {
          // Prefer whichever reflects a finalized status (qualified / rejected)
          const prevRank = prev.status === 'qualified' ? 2 : prev.status === 'rejected' ? 1 : 0;
          const nextRank = r.status === 'qualified' ? 2 : r.status === 'rejected' ? 1 : 0;
          refMap.set(key, nextRank > prevRank ? { ...prev, ...r } : prev);
        }
      }
      const mergedRefs = Array.from(refMap.values()).sort(
        (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
      );

      // Merge payouts deduplicated by id
      const payMap = new Map<string, ReferralPayoutItem>();
      for (const p of serverRes?.payouts || []) payMap.set(p.id, p);
      for (const p of fsPayouts) {
        const prev = payMap.get(p.id);
        if (!prev) {
          payMap.set(p.id, p);
        } else {
          const prevReviewed = prev.status !== 'pending';
          const nextReviewed = p.status !== 'pending';
          payMap.set(p.id, nextReviewed && !prevReviewed ? p : prev);
        }
      }

      // Compute verified totals from merged durable ledger
      const totalQualified = Math.max(
        serverRes?.totalQualified ?? 0,
        mergedRefs.filter((r) => r.status === 'qualified').length
      );
      const earnedCycles = Math.floor(totalQualified / REFERRALS_PER_PAYOUT);
      const methodValue = serverRes?.payoutMethod || fsMethod || '';

      // Ensure any newly unlocked $5.00 payout cycle is persisted to Firestore
      if (earnedCycles > 0) {
        for (let cycle = 1; cycle <= earnedCycles; cycle += 1) {
          const payoutId = `payout_${user.id}_c${cycle}`;
          if (!payMap.has(payoutId)) {
            const created = await createReferralPayoutInFirestore({
              id: payoutId,
              inviterUid: user.id,
              inviterName: user.displayName || user.username,
              inviterEmail: user.email,
              cycleNumber: cycle,
              payoutMethod: methodValue,
            });
            if (created) {
              payMap.set(payoutId, {
                id: payoutId,
                inviterUid: user.id,
                inviterName: user.displayName || user.username,
                inviterEmail: user.email,
                cycleNumber: cycle,
                amountUsd: REWARD_USD,
                qualifiedCount: REFERRALS_PER_PAYOUT,
                status: 'pending',
                payoutMethod: methodValue,
                rejectReason: null,
                createdAt: new Date().toISOString(),
              });
            }
          }
        }
      }

      const mergedPayouts = Array.from(payMap.values()).sort(
        (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
      );

      setStatus(serverRes);
      setReferrals(mergedRefs);
      setPayouts(mergedPayouts);
      setPayoutMethod(methodValue);
    } finally {
      setLoading(false);
    }
  }, [user.id, user.displayName, user.username, user.email]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const metrics = useMemo(() => {
    const totalQualified = Math.max(
      status?.totalQualified ?? 0,
      referrals.filter((r) => r.status === 'qualified').length
    );
    const pendingReturnCount = Math.max(
      status?.pendingReturnCount ?? 0,
      referrals.filter((r) => r.status === 'pending_return').length
    );
    const rejectedCount = Math.max(
      status?.rejectedCount ?? 0,
      referrals.filter((r) => r.status === 'rejected').length
    );
    const cyclesCompleted = Math.max(
      status?.cyclesCompleted ?? 0,
      Math.floor(totalQualified / REFERRALS_PER_PAYOUT),
      payouts.length
    );
    const qualifiedInCycle = totalQualified % REFERRALS_PER_PAYOUT;
    const progressPct = Math.min(100, (qualifiedInCycle / REFERRALS_PER_PAYOUT) * 100);
    const pendingBalanceUsd = Number(
      payouts
        .filter((p) => p.status === 'pending')
        .reduce((sum, p) => sum + p.amountUsd, 0)
        .toFixed(2)
    );
    const paidBalanceUsd = Number(
      payouts
        .filter((p) => p.status === 'paid')
        .reduce((sum, p) => sum + p.amountUsd, 0)
        .toFixed(2)
    );
    return {
      totalQualified,
      pendingReturnCount,
      rejectedCount,
      cyclesCompleted,
      qualifiedInCycle,
      progressPct,
      pendingBalanceUsd,
      paidBalanceUsd,
      totalInvites: Math.max(status?.referralsCount ?? 0, referrals.length),
      pointsEarned: Math.max(status?.referralPointsEarned ?? 0, user.referralPointsEarned ?? 0),
    };
  }, [status, referrals, payouts, user.referralPointsEarned]);

  const referralCode = status?.referralCode || user.referralCode || user.id.slice(0, 8).toUpperCase();
  const shareUrl =
    status?.shareUrl ||
    `${typeof window !== 'undefined' ? window.location.origin : 'https://www.steamfamily.store'}/?ref=${encodeURIComponent(referralCode)}`;

  const handleCopy = async (text: string, type: 'link' | 'code') => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    if (type === 'link') {
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } else {
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2000);
    }
    flash('ok', type === 'link' ? (ar ? 'تم نسخ رابط الدعوة!' : 'Invite link copied!') : ar ? 'تم نسخ الكود!' : 'Code copied!');
  };

  const handleShare = async () => {
    const text = ar
      ? `سجّل في Steam Family عبر رابطي واحصل على حسابات ألعاب ومكافآت يومية!`
      : `Join Steam Family with my invite link for free gaming accounts & daily rewards!`;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: 'Steam Family', text, url: shareUrl });
        return;
      } catch {
        // User cancelled or share unsupported — fallback to copy
      }
    }
    await handleCopy(shareUrl, 'link');
  };

  const handleSavePayoutMethod = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingMethod(true);
    try {
      const cleaned = payoutMethod.trim().slice(0, 160);
      await Promise.allSettled([
        apiRequest('/api/referrals/payout-method', {
          method: 'POST',
          body: JSON.stringify({ payoutMethod: cleaned }),
        }),
        saveReferralPayoutMethodInFirestore(user.id, cleaned),
      ]);
      setPayoutMethod(cleaned);
      setPayouts((prev) =>
        prev.map((p) => (p.status === 'pending' ? { ...p, payoutMethod: cleaned } : p))
      );
      flash('ok', ar ? 'تم حفظ وسيلة استلام الأرباح.' : 'Payout method saved.');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : ar ? 'فشل الحفظ' : 'Could not save');
    } finally {
      setSavingMethod(false);
    }
  };

  const handleClaimCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = claimCode.trim();
    if (trimmed.length < 3) return;
    setClaiming(true);
    try {
      const res = await apiRequest<{
        ptsEarned: number;
        xpEarned: number;
        inviterName: string;
        user: AuthUser;
      }>('/api/referrals/claim', {
        method: 'POST',
        body: JSON.stringify({ code: trimmed }),
      });
      if (res.user) onUserUpdated(res.user);
      setClaimCode('');
      flash(
        'ok',
        res.ptsEarned > 0
          ? ar
            ? `تم تطبيق كود ${res.inviterName}! ربحت +${res.ptsEarned} نقطة.`
            : `Applied ${res.inviterName}'s code! Earned +${res.ptsEarned} pts.`
          : ar
            ? 'تم تسجيل الدعوة لكنها غير مؤهلة للمكافأة.'
            : 'Referral recorded, but not eligible for bonus.'
      );
      void loadData();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : ar ? 'الكود غير صالح' : 'Invalid referral code');
    } finally {
      setClaiming(false);
    }
  };

  const steps = ar
    ? [
        {
          n: '1',
          title: 'شارك رابط الدعوة الخاص بك',
          desc: 'انسخ رابطك وأرسله لأصدقائك أو شاركه على تيليجرام وديسكورد ومواقع التواصل.',
          icon: <Link2 className="h-5 w-5 text-[#14C8A5]" />,
        },
        {
          n: '2',
          title: 'يسجّل الصديق ويرجع في يوم ثاني',
          desc: 'يُحتسب الشخص مرة واحدة فقط بعد تسجيله بحساب حقيقي وموثّق ثم عودته للموقع في يوم آخر.',
          icon: <UserPlus className="h-5 w-5 text-[#A78BFA]" />,
        },
        {
          n: '3',
          title: 'اكسب 5$ عند 1000 دعوة مؤهلة',
          desc: 'فور وصولك إلى 1000 شخص يُضاف 5$ كرصيد معلّق للمراجعة من الإدارة، ويبدأ العداد من جديد!',
          icon: <Wallet className="h-5 w-5 text-[#F5B731]" />,
        },
      ]
    : [
        {
          n: '1',
          title: 'Share your personal invite link',
          desc: 'Copy your link and send it to friends or share it on Telegram, Discord, and socials.',
          icon: <Link2 className="h-5 w-5 text-[#14C8A5]" />,
        },
        {
          n: '2',
          title: 'Friend joins & returns on Day 2',
          desc: 'Each real, verified account counts once only after returning on a later day (12h+).',
          icon: <UserPlus className="h-5 w-5 text-[#A78BFA]" />,
        },
        {
          n: '3',
          title: 'Earn $5 per 1,000 qualified invites',
          desc: 'Hit 1,000 to unlock $5.00 pending admin review & payout — then your counter resets automatically!',
          icon: <Wallet className="h-5 w-5 text-[#F5B731]" />,
        },
      ];

  const terms = ar
    ? [
        'يُحتسب كل مستخدم مرة واحدة فقط بعد التسجيل بحساب حقيقي وموثّق عبر البريد والعودة للموقع في يوم آخر (UTC، بعد مرور 12 ساعة على الأقل).',
        'لا تُحتسب دعوات صاحب الرابط لنفسه، أو الحسابات المكررة بنفس البريد الإلكتروني (حتى مع نقاط أو + في Gmail)، أو التبادل الدائري بين حسابين.',
        'يتم التحقق من التسجيل المتكرر من نفس الجهاز أو الشبكة، وتُستبعد أي حسابات مشبوهة تلقائياً.',
        'عند بلوغ 1000 دعوة مؤهلة يُضاف مبلغ 5.00$ كرصيد معلّق وتتم مراجعته من الإدارة قبل الدفع، ثم يعود العداد تلقائياً إلى 0 للدورة التالية.',
        'يفضّل إضافة وسيلة استلام الأرباح (PayPal أو Binance أو USDT TRC20) لتسريع الدفع عند وصولك للهدف.',
      ]
    : [
        'Each invited user counts once only after creating a real verified account and returning on a later UTC day (at least 12 hours after signup).',
        'Self-referrals, circular invites (A ↔ B), and duplicate emails (including Gmail dot/+alias tricks) are automatically blocked.',
        'Repeated signups from the same device/network are flagged and excluded from qualification.',
        'Reaching 1,000 qualified referrals adds $5.00 as a pending balance for admin review before payout, and resets your cycle counter to 0.',
        'Save your preferred payout contact (PayPal, Binance Pay, or USDT TRC20) so we can pay you quickly once reviewed.',
      ];

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 px-3 py-4 sm:space-y-6 sm:px-6 sm:py-6">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 transition hover:text-[#14C8A5] dark:text-slate-400"
        >
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
          <span>{ar ? 'رجوع' : 'Back'}</span>
        </button>

        <button
          type="button"
          onClick={loadData}
          disabled={loading}
          className="sd-press inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 transition hover:border-[#14C8A5]/50 dark:border-white/10 dark:bg-[#0F1624] dark:text-slate-300"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{ar ? 'تحديث' : 'Refresh'}</span>
        </button>
      </div>

      {notice && (
        <div
          className={`sd-fade-up rounded-xl border px-4 py-3 text-sm font-bold ${
            notice.kind === 'ok'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* Hero Section */}
      <section className="relative overflow-hidden rounded-2xl border border-[#F5B731]/35 bg-gradient-to-br from-[#FFFBEB] via-white to-[#F0FDFA] p-5 shadow-sm dark:from-[#1B160B] dark:via-[#0D1525] dark:to-[#082026] sm:p-7">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#F5B731] via-[#14C8A5] to-[#A78BFA]"
        />
        <div className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#F5B731]/40 bg-[#F5B731]/15 px-3 py-1 text-xs font-extrabold text-amber-800 dark:text-[#F5D377]">
              <Gift className="h-3.5 w-3.5" />
              <span>{ar ? 'برنامج ادعُ واكسب' : 'Invite & Earn Program'}</span>
            </div>
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
              {ar ? '💰 ادعُ 1000 شخص واكسب 5$' : '💰 Invite 1,000 friends & earn $5'}
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {ar
                ? 'شارك رابطك الخاص مع أصدقائك. كل صديق حقيقي يسجّل ويعود في يوم ثاني يزيد عدادك، وعند 1000 تحصل على 5$ رصيد معلّق يُراجع ويُدفع لك!'
                : 'Share your unique link. Every real friend who registers and returns on a later day counts toward 1,000 for a $5.00 cash payout reviewed by our team.'}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2 rounded-2xl border border-[#F5B731]/35 bg-white/80 px-4 py-3 text-center dark:bg-black/30">
            <div>
              <p className="font-display text-2xl font-black text-[#E69D0B] dark:text-[#F5B731]">$5.00</p>
              <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                {ar ? 'لكل 1000 مؤهل' : 'per 1,000 qualified'}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Earned Balance KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        <div className="sd-surface rounded-2xl p-4">
          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
            {ar ? 'رصيد معلّق' : 'Pending Balance'}
          </p>
          <p className="mt-1 font-display text-2xl font-extrabold text-amber-600 dark:text-[#F5B731]">
            ${metrics.pendingBalanceUsd.toFixed(2)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {ar ? 'بانتظار مراجعة الإدارة' : 'Awaiting admin review'}
          </p>
        </div>

        <div className="sd-surface rounded-2xl p-4">
          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
            {ar ? 'الرصيد المدفوع' : 'Total Paid'}
          </p>
          <p className="mt-1 font-display text-2xl font-extrabold text-emerald-600 dark:text-emerald-400">
            ${metrics.paidBalanceUsd.toFixed(2)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {ar ? `${metrics.cyclesCompleted} دورة مكتملة` : `${metrics.cyclesCompleted} cycles done`}
          </p>
        </div>

        <div className="sd-surface rounded-2xl p-4">
          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
            {ar ? 'بانتظار يوم آخر' : 'Waiting Day 2'}
          </p>
          <p className="mt-1 font-display text-2xl font-extrabold text-sky-600 dark:text-sky-400">
            {metrics.pendingReturnCount}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {ar ? 'سجّلوا اليوم الأول' : 'Signed up, pending return'}
          </p>
        </div>

        <div className="sd-surface rounded-2xl p-4">
          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
            {ar ? 'نقاط الدعوة' : 'Bonus Points'}
          </p>
          <p className="mt-1 font-display text-2xl font-extrabold text-[#14C8A5]">
            +{metrics.pointsEarned}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {ar ? `${metrics.totalInvites} إجمالي الدعوات` : `${metrics.totalInvites} total signups`}
          </p>
        </div>
      </div>

      {/* Main Progress Counter (0 من 1000) */}
      <section className="sd-surface space-y-3 rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {ar ? 'تقدم الدورة الحالية' : 'Current Cycle Progress'}
            </p>
            <h2 className="mt-1 font-display text-2xl font-black text-slate-900 dark:text-white sm:text-3xl">
              {ar
                ? `${metrics.qualifiedInCycle} من ${REFERRALS_PER_PAYOUT}`
                : `${metrics.qualifiedInCycle} of ${REFERRALS_PER_PAYOUT}`}
            </h2>
          </div>
          <span className="rounded-xl border border-[#14C8A5]/35 bg-[#14C8A5]/10 px-3 py-1 font-mono text-xs font-extrabold text-[#0D9488] dark:text-[#45E6C6]">
            {metrics.progressPct.toFixed(1)}%
          </span>
        </div>

        <div className="h-4 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/[0.08]">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#14C8A5] via-[#38BDF8] to-[#F5B731] transition-all duration-700 ease-out"
            style={{ width: `${Math.max(metrics.qualifiedInCycle > 0 ? 2 : 0, metrics.progressPct)}%` }}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>
            {ar
              ? `متبقي ${REFERRALS_PER_PAYOUT - metrics.qualifiedInCycle} دعوة مؤهلة لربح 5.00$`
              : `${REFERRALS_PER_PAYOUT - metrics.qualifiedInCycle} more qualified invites to unlock $5.00`}
          </span>
          <span>
            {ar
              ? `إجمالي المؤهلين: ${metrics.totalQualified}`
              : `Lifetime qualified: ${metrics.totalQualified}`}
          </span>
        </div>
      </section>

      {/* Personal Invite Link + Copy & Share */}
      <section className="sd-surface space-y-4 rounded-2xl p-5 sm:p-6">
        <div className="flex items-center gap-2">
          <Users className="h-5 w-5 text-[#14C8A5]" />
          <h2 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
            {ar ? 'رابط الدعوة الخاص بك' : 'Your Personal Invite Link'}
          </h2>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 items-center rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 font-mono text-xs font-semibold text-slate-800 dark:border-white/10 dark:bg-[#090F1B] dark:text-slate-200 sm:text-sm">
            <span className="truncate select-all">{shareUrl}</span>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0">
            <button
              type="button"
              onClick={() => handleCopy(shareUrl, 'link')}
              className="sd-btn-primary sd-press inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-xs font-extrabold sm:text-sm"
            >
              {copiedLink ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              <span>{copiedLink ? (ar ? 'تم النسخ' : 'Copied') : ar ? 'نسخ الرابط' : 'Copy Link'}</span>
            </button>
            <button
              type="button"
              onClick={handleShare}
              className="sd-btn-secondary sd-press inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-xs font-extrabold sm:text-sm"
            >
              <Share2 className="h-4 w-4 text-[#A78BFA]" />
              <span>{ar ? 'مشاركة' : 'Share'}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-3.5 py-2.5 text-xs dark:border-white/15 dark:bg-white/[0.03]">
          <span className="text-slate-500 dark:text-slate-400">
            {ar ? 'كود الدعوة:' : 'Invite Code:'}{' '}
            <strong className="font-mono text-slate-900 dark:text-white">{referralCode}</strong>
          </span>
          <button
            type="button"
            onClick={() => handleCopy(referralCode, 'code')}
            className="inline-flex items-center gap-1 font-bold text-[#0D9488] hover:underline dark:text-[#14C8A5]"
          >
            {copiedCode ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{ar ? 'نسخ الكود' : 'Copy Code'}</span>
          </button>
        </div>

        {/* Payout method preference */}
        <form onSubmit={handleSavePayoutMethod} className="space-y-2 border-t border-slate-200 pt-4 dark:border-white/10">
          <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
            {ar
              ? 'وسيلة استلام الأرباح (اختياري — PayPal / Binance ID / USDT TRC20)'
              : 'Payout Contact (Optional — PayPal / Binance ID / USDT TRC20)'}
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              value={payoutMethod}
              maxLength={160}
              onChange={(e) => setPayoutMethod(e.target.value)}
              placeholder={ar ? 'مثال: PayPal email@example.com أو Binance ID' : 'e.g. PayPal email@example.com or Binance ID'}
              className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#14C8A5] dark:border-white/15 dark:bg-[#090F1B] dark:text-white"
            />
            <button
              type="submit"
              disabled={savingMethod}
              className="sd-btn-secondary h-10 shrink-0 rounded-xl px-4 text-xs font-extrabold disabled:opacity-60 sm:h-auto"
            >
              {savingMethod ? (ar ? 'جاري الحفظ...' : 'Saving...') : ar ? 'حفظ' : 'Save'}
            </button>
          </div>
        </form>
      </section>

      {/* Optional Claim Referral Code (for fresh accounts within 7 days) */}
      {status?.canClaimCode && (
        <form onSubmit={handleClaimCode} className="sd-surface space-y-2.5 rounded-2xl p-5">
          <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
            {ar ? 'هل لديك كود دعوة من صديق؟' : 'Have a friend’s invite code?'}
          </h3>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              value={claimCode}
              maxLength={32}
              onChange={(e) => setClaimCode(e.target.value.toUpperCase())}
              placeholder={ar ? 'أدخل الكود هنا' : 'Enter invite code'}
              className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 font-mono text-sm uppercase outline-none focus:border-[#14C8A5] dark:border-white/15 dark:bg-[#090F1B] dark:text-white"
            />
            <button
              type="submit"
              disabled={claiming || claimCode.trim().length < 3}
              className="sd-btn-primary h-10 shrink-0 rounded-xl px-5 text-xs font-extrabold disabled:opacity-50 sm:h-auto"
            >
              {claiming ? (ar ? 'جاري التحقق...' : 'Checking...') : ar ? 'تفعيل الكود' : 'Claim Code'}
            </button>
          </div>
        </form>
      )}

      {/* 3-Step Explanation */}
      <section className="space-y-3">
        <h2 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
          {ar ? 'كيف تربح في 3 خطوات؟' : 'How it works in 3 steps'}
        </h2>
        <div className="grid gap-3 md:grid-cols-3">
          {steps.map((s) => (
            <div key={s.n} className="sd-surface flex flex-col gap-2.5 rounded-2xl p-5">
              <div className="flex items-center justify-between">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 dark:bg-white/[0.06]">
                  {s.icon}
                </div>
                <span className="font-mono text-xs font-black text-slate-400">0{s.n}</span>
              </div>
              <h3 className="font-display text-sm font-extrabold text-slate-900 dark:text-white">{s.title}</h3>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300/90">{s.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Payout Requests History */}
      <section className="sd-surface space-y-3 rounded-2xl p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
            {ar ? 'سجل الأرباح والدفعات' : 'Payout History'}
          </h2>
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">{payouts.length}</span>
        </div>

        {payouts.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 px-4 py-5 text-center text-xs text-slate-500 dark:border-white/10 dark:text-slate-400">
            {ar
              ? 'لا توجد طلبات دفع بعد. عند وصولك إلى 1000 دعوة مؤهلة سيظهر رصيد 5.00$ هنا تلقائياً!'
              : 'No payouts yet. Once you reach 1,000 qualified referrals, your $5.00 pending payout appears here automatically.'}
          </p>
        ) : (
          <div className="space-y-2">
            {payouts.map((p) => {
              const badge = payoutStatusBadge(p.status, ar);
              return (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-3 dark:border-white/10 dark:bg-white/[0.03]"
                >
                  <div className="min-w-0">
                    <p className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
                      ${p.amountUsd.toFixed(2)}{' '}
                      <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        · {ar ? `الدورة #${p.cycleNumber}` : `Cycle #${p.cycleNumber}`} ({p.qualifiedCount})
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {formatDateShort(p.createdAt, ar)}
                      {p.rejectReason ? ` · ${p.rejectReason}` : ''}
                    </p>
                  </div>
                  <span className={`inline-flex items-center rounded-lg border px-2.5 py-1 text-[11px] font-bold ${badge.cls}`}>
                    {badge.text}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Recent Referrals */}
      <section className="sd-surface space-y-3 rounded-2xl p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
            {ar ? 'أحدث المدعوين' : 'Recent Referrals'}
          </h2>
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">{referrals.length}</span>
        </div>

        {loading && referrals.length === 0 ? (
          <div className="sd-shimmer h-24 rounded-xl" />
        ) : referrals.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 px-4 py-5 text-center text-xs text-slate-500 dark:border-white/10 dark:text-slate-400">
            {ar ? 'لم ينضم أي صديق عبر رابطك بعد. ابدأ بالمشاركة الآن!' : 'No referrals yet. Share your link to start earning!'}
          </p>
        ) : (
          <div className="space-y-2">
            {referrals.slice(0, 40).map((r) => {
              const badge = referralStatusBadge(r.status, ar);
              return (
                <div
                  key={r.inviteeUid || r.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 dark:border-white/10 dark:bg-white/[0.03]"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900 dark:text-white">{r.inviteeName}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {formatDateShort(r.createdAt, ar)}
                      {r.status === 'rejected' && r.rejectReason
                        ? ` · ${rejectReasonLabel(r.rejectReason, ar)}`
                        : r.status === 'qualified' && r.qualifiedDayUtc
                          ? ` · ${ar ? 'تأهّل في' : 'Qualified'} ${r.qualifiedDayUtc}`
                          : ''}
                    </p>
                  </div>
                  <span className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold ${badge.cls}`}>
                    {badge.icon}
                    <span>{badge.text}</span>
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Terms */}
      <section className="sd-surface space-y-3 rounded-2xl p-5 sm:p-6">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-[#14C8A5]" />
          <h2 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
            {ar ? 'الشروط والأحكام' : 'Program Terms'}
          </h2>
        </div>
        <ul className="space-y-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300/90">
          {terms.map((item, idx) => (
            <li key={idx} className="flex items-start gap-2">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#14C8A5]" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
