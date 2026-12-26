import { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Check,
  Eraser,
  Flag,
  Image as ImageIcon,
  Link2,
  Lock,
  MessageSquare,
  Mic,
  Pencil,
  Pin,
  PinOff,
  Search,
  Shield,
  Smile,
  Timer,
  Trash2,
  VolumeX,
} from 'lucide-react';
import type {
  ChatModerationConfig,
  ChatReport,
  ChatSanction,
  GroupMessage,
  Lang,
} from '../../types/steamdrop';
import {
  DEFAULT_CHAT_MODERATION_CONFIG,
  deleteChatReport,
  deleteGroupMsg,
  liftChatSanction,
  resolveChatReport,
  saveChatModeration,
  setChatSanction,
  subscribeAllChatSanctions,
  subscribeChatModeration,
  subscribeChatReports,
  subscribeGroupChatWindow,
  togglePinGroupMessage,
} from '../../lib/chatService';
import { formatChatTime, formatDuration, getMsgPreview } from '../../lib/chatUtils';

interface LiteUser {
  id: string;
  username: string;
  displayName?: string;
  email: string;
}

interface AdminChatSettingsTabProps {
  lang: Lang;
  users: LiteUser[];
  onNotice: (kind: 'ok' | 'err', text: string) => void;
  onOpenReportCountChange?: (count: number) => void;
}

const SLOW_OPTIONS = [0, 5, 10, 30, 60, 120];

export function AdminChatSettingsTab({
  lang,
  users,
  onNotice,
  onOpenReportCountChange,
}: AdminChatSettingsTabProps) {
  const ar = lang === 'ar';
  const [draft, setDraft] = useState<ChatModerationConfig>(DEFAULT_CHAT_MODERATION_CONFIG);
  const [savingCfg, setSavingCfg] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [messages, setMessages] = useState<GroupMessage[]>([]);
  const [sanctions, setSanctions] = useState<ChatSanction[]>([]);
  const [reports, setReports] = useState<ChatReport[]>([]);
  const [msgSearch, setMsgSearch] = useState('');

  // Manual sanction form
  const [sanctionQuery, setSanctionQuery] = useState('');
  const [selectedUid, setSelectedUid] = useState('');
  const [sanctionType, setSanctionType] = useState<'mute' | 'ban'>('mute');
  const [sanctionMins, setSanctionMins] = useState(60);
  const [sanctionReason, setSanctionReason] = useState('');

  useEffect(() => {
    const u1 = subscribeChatModeration((cfg) => setDraft(cfg));
    const u2 = subscribeGroupChatWindow((items) => setMessages(items));
    const u3 = subscribeAllChatSanctions((items) => setSanctions(items));
    const u4 = subscribeChatReports((items) => {
      setReports(items);
      onOpenReportCountChange?.(items.filter((r) => !r.resolved).length);
    });
    return () => {
      u1();
      u2();
      u3();
      u4();
    };
  }, [onOpenReportCountChange]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCfg(true);
    try {
      await saveChatModeration(draft);
      onNotice('ok', ar ? 'تم حفظ إعدادات الشات في السحابة.' : 'Chat settings saved to cloud.');
    } catch (err) {
      onNotice('err', err instanceof Error ? err.message : ar ? 'فشل حفظ الإعدادات.' : 'Failed to save settings.');
    } finally {
      setSavingCfg(false);
    }
  };

  const handleDeleteMessage = async (msgId: string) => {
    setBusyId(`del:${msgId}`);
    try {
      await deleteGroupMsg(msgId);
      setMessages((prev) => prev.filter((m) => m.id !== msgId));
      onNotice('ok', ar ? 'تم حذف الرسالة.' : 'Message deleted.');
    } catch (err) {
      onNotice('err', err instanceof Error ? err.message : ar ? 'تعذّر حذف الرسالة.' : 'Delete failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleTogglePin = async (msg: GroupMessage) => {
    setBusyId(`pin:${msg.id}`);
    try {
      await togglePinGroupMessage(msg.id, !msg.pinned);
      onNotice(
        'ok',
        !msg.pinned
          ? ar
            ? 'تم تثبيت الرسالة في الشات.'
            : 'Message pinned in chat.'
          : ar
          ? 'تم إلغاء تثبيت الرسالة.'
          : 'Message unpinned.'
      );
    } catch (err) {
      onNotice('err', err instanceof Error ? err.message : ar ? 'فشل التثبيت.' : 'Pin failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleApplySanction = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = users.find((u) => u.id === selectedUid);
    if (!target) {
      onNotice('err', ar ? 'اختر عضواً أولاً.' : 'Please select a member first.');
      return;
    }
    setBusyId(`sanc:${target.id}`);
    try {
      await setChatSanction(
        target.id,
        target.displayName || target.username,
        sanctionType,
        sanctionType === 'ban' ? 0 : sanctionMins,
        sanctionReason || (sanctionType === 'ban' ? 'Banned by admin' : 'Muted by admin')
      );
      setSanctionReason('');
      onNotice('ok', ar ? `تم تطبيق العقوبة على ${target.username}.` : `Sanction applied to ${target.username}.`);
    } catch (err) {
      onNotice('err', err instanceof Error ? err.message : ar ? 'فشل تطبيق العقوبة.' : 'Sanction failed.');
    } finally {
      setBusyId(null);
    }
  };

  const filteredMsgs = useMemo(() => {
    const list = [...messages].reverse();
    const q = msgSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (m) =>
        m.username.toLowerCase().includes(q) ||
        (m.displayName || '').toLowerCase().includes(q) ||
        m.text.toLowerCase().includes(q)
    );
  }, [messages, msgSearch]);

  const matchingUsers = useMemo(() => {
    const q = sanctionQuery.trim().toLowerCase();
    return users
      .filter(
        (u) =>
          !q ||
          u.username.toLowerCase().includes(q) ||
          (u.displayName || '').toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q)
      )
      .slice(0, 20);
  }, [users, sanctionQuery]);

  const toggleRows: Array<{
    key: keyof Pick<
      ChatModerationConfig,
      | 'chatEnabled'
      | 'allowImages'
      | 'allowVoice'
      | 'allowStickers'
      | 'blockSuspiciousLinks'
      | 'allowMemberDelete'
      | 'allowMemberEdit'
    >;
    icon: React.ReactNode;
    title: string;
    desc: string;
  }> = [
    {
      key: 'chatEnabled',
      icon: <Lock className="h-4 w-4 text-[#14C8A5]" />,
      title: ar ? 'تفعيل الدردشة الجماعية' : 'Enable Group Chat',
      desc: ar ? 'عند الإيقاف لن يتمكن الأعضاء من الإرسال (الإدارة فقط)' : 'When paused, only admins can post in group chat',
    },
    {
      key: 'allowImages',
      icon: <ImageIcon className="h-4 w-4 text-sky-400" />,
      title: ar ? 'السماح بإرسال الصور' : 'Allow Images',
      desc: ar ? 'تفعيل زر رفع ولصق الصور في الدردشة الجماعية' : 'Enable image upload & paste in group chat',
    },
    {
      key: 'allowVoice',
      icon: <Mic className="h-4 w-4 text-[#8B5CF6]" />,
      title: ar ? 'السماح بالرسائل الصوتية (فويس)' : 'Allow Voice Messages',
      desc: ar ? 'تفعيل زر الميكروفون وتسجيل الصوت في المجموعة' : 'Enable voice recording in group chat',
    },
    {
      key: 'allowStickers',
      icon: <Smile className="h-4 w-4 text-[#F5B731]" />,
      title: ar ? 'السماح بالملصقات' : 'Allow Stickers',
      desc: ar ? 'تفعيل درج الملصقات التفاعلية في المجموعة' : 'Enable sticker drawer in group chat',
    },
    {
      key: 'blockSuspiciousLinks',
      icon: <Link2 className="h-4 w-4 text-rose-400" />,
      title: ar ? 'فلتر الروابط المشبوهة' : 'Suspicious Link Filter',
      desc: ar ? 'حظر روابط التصيّد والاختصار الضارة تلقائياً' : 'Automatically block shorteners & phishing links',
    },
    {
      key: 'allowMemberDelete',
      icon: <Eraser className="h-4 w-4 text-amber-400" />,
      title: ar ? 'سماح الأعضاء بحذف رسائلهم' : 'Allow Members to Delete Own Messages',
      desc: ar ? 'يمكن للعضو حذف رسائله داخل المجموعة' : 'Members can delete their own group messages',
    },
    {
      key: 'allowMemberEdit',
      icon: <Pencil className="h-4 w-4 text-emerald-400" />,
      title: ar ? 'سماح الأعضاء بتعديل رسائلهم' : 'Allow Members to Edit Own Messages',
      desc: ar ? 'يمكن للعضو تعديل رسائله النصية بعد الإرسال' : 'Members can edit their own text messages',
    },
  ];

  return (
    <div className="space-y-5">
      {/* 1. Chat Settings Form */}
      <form
        onSubmit={handleSaveSettings}
        className="space-y-4 rounded-[22px] border border-slate-200 bg-white p-4 dark:border-slate-700/70 dark:bg-[#1E293B] sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#14C8A5]/15 text-[#14C8A5]">
              <MessageSquare className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-display text-lg font-extrabold">
                {ar ? 'إعدادات الشات والدردشة الجماعية' : 'Community Chat Settings'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {ar
                  ? 'تحكم كامل بالصوت، الصور، الملصقات، الحذف، الوضع البطيء ورسالة التثبيت.'
                  : 'Control voice notes, images, stickers, message deletion, slow mode, and pinned notice.'}
              </p>
            </div>
          </div>
          <button
            type="submit"
            disabled={savingCfg}
            className="sd-press inline-flex items-center gap-2 rounded-xl bg-[#14C8A5] px-5 py-2 text-xs font-extrabold text-[#0B1120] hover:brightness-105 disabled:opacity-50"
          >
            <Check className="h-4 w-4" />
            {savingCfg ? (ar ? 'جاري الحفظ...' : 'Saving...') : ar ? 'حفظ إعدادات الشات' : 'Save Chat Settings'}
          </button>
        </div>

        {/* Feature Toggles Grid */}
        <div className="grid gap-2.5 sm:grid-cols-2">
          {toggleRows.map((item) => {
            const on = Boolean(draft[item.key]);
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setDraft((prev) => ({ ...prev, [item.key]: !on }))}
                className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3 text-start transition hover:border-[#14C8A5]/45 dark:border-slate-700/80 dark:bg-[#0F172A]/80"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="shrink-0">{item.icon}</span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-extrabold text-slate-900 dark:text-white">{item.title}</p>
                    <p className="line-clamp-1 text-[11px] text-slate-500 dark:text-slate-400">{item.desc}</p>
                  </div>
                </div>
                <span
                  className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                    on ? 'bg-[#14C8A5]' : 'bg-slate-400/40'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                      on ? 'translate-x-5 rtl:-translate-x-5' : 'translate-x-0.5 rtl:-translate-x-0.5'
                    }`}
                  />
                </span>
              </button>
            );
          })}
        </div>

        {/* Slow Mode + Max Message Length + Group Notice */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-700/80 dark:bg-[#0F172A]/80">
            <div className="flex items-center gap-2 text-xs font-extrabold">
              <Timer className="h-4 w-4 text-[#14C8A5]" />
              {ar ? 'الوضع البطيء (Slow Mode)' : 'Slow Mode Cooldown'}
            </div>
            <div className="grid grid-cols-6 gap-1.5">
              {SLOW_OPTIONS.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setDraft((prev) => ({ ...prev, slowModeSeconds: sec }))}
                  className={`rounded-xl py-1.5 text-xs font-extrabold transition ${
                    draft.slowModeSeconds === sec
                      ? 'bg-[#14C8A5] text-[#0B1120]'
                      : 'bg-slate-200 text-slate-700 hover:bg-slate-300 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {sec === 0 ? (ar ? 'إيقاف' : 'Off') : `${sec}s`}
                </button>
              ))}
            </div>
          </div>

          <label className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-700/80 dark:bg-[#0F172A]/80">
            <span className="block text-xs font-extrabold">
              {ar ? 'الحد الأقصى لحروف الرسالة (100 - 1200)' : 'Max Message Length (100 - 1200)'}
            </span>
            <input
              type="number"
              min={100}
              max={1200}
              value={draft.maxMessageLength}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  maxMessageLength: Math.min(1200, Math.max(100, Number(e.target.value) || 1200)),
                }))
              }
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-mono outline-none focus:border-[#14C8A5] dark:border-slate-700 dark:bg-[#111827]"
            />
          </label>
        </div>

        <label className="block space-y-1.5">
          <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
            {ar ? 'شريط تنبيه / قوانين أعلى الدردشة الجماعية (اختياري)' : 'Top Group Chat Notice / Rules Banner (optional)'}
          </span>
          <input
            value={draft.noticeText}
            maxLength={300}
            onChange={(e) => setDraft((prev) => ({ ...prev, noticeText: e.target.value }))}
            placeholder={
              ar
                ? 'مثال: يمنع السبام أو الروابط الخارجية. احترم الجميع!'
                : 'e.g. No spam or external phishing links. Be respectful!'
            }
            className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-[#14C8A5] dark:border-slate-700 dark:bg-[#0F172A]"
          />
        </label>
      </form>

      {/* 2. Live Group Messages Moderation */}
      <section className="space-y-3 rounded-[22px] border border-slate-200 bg-white p-4 dark:border-slate-700/70 dark:bg-[#1E293B] sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-[#F5B731]" />
            <h3 className="font-display text-base font-extrabold">
              {ar ? `إدارة رسائل المجموعة المباشرة (${messages.length})` : `Live Group Messages (${messages.length})`}
            </h3>
          </div>
          <div className="flex min-w-[200px] items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 dark:border-slate-700 dark:bg-[#0F172A]">
            <Search className="h-3.5 w-3.5 text-slate-400" />
            <input
              value={msgSearch}
              onChange={(e) => setMsgSearch(e.target.value)}
              placeholder={ar ? 'بحث في رسائل الشات...' : 'Search messages...'}
              className="w-full bg-transparent text-xs outline-none"
            />
          </div>
        </div>

        <div className="max-h-[420px] space-y-2 overflow-y-auto pe-1">
          {filteredMsgs.length === 0 ? (
            <p className="rounded-xl bg-slate-100 p-4 text-center text-xs text-slate-500 dark:bg-[#0F172A] dark:text-slate-400">
              {ar ? 'لا توجد رسائل مطابقة.' : 'No matching messages.'}
            </p>
          ) : (
            filteredMsgs.map((m) => (
              <div
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-700/70 dark:bg-[#0F172A]/80"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  {m.msgType === 'image' && m.mediaUrl && (
                    <img
                      src={m.mediaUrl}
                      alt=""
                      className="h-11 w-11 shrink-0 rounded-lg border border-slate-700 object-cover"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="font-extrabold text-slate-900 dark:text-white">
                        {m.displayName || m.username}
                      </span>
                      <span className="rounded bg-slate-200 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {m.msgType || 'text'}
                        {m.msgType === 'voice' && m.audioDuration ? ` ${formatDuration(m.audioDuration)}` : ''}
                      </span>
                      {m.pinned && (
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-extrabold text-amber-400">
                          PINNED
                        </span>
                      )}
                      <span className="text-[10px] text-slate-400">{formatChatTime(m.createdAt, lang)}</span>
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-xs text-slate-600 dark:text-slate-300">
                      {getMsgPreview(m.text, m.msgType, lang) || (m.stickerId ? `Sticker: ${m.stickerId}` : '')}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busyId === `pin:${m.id}`}
                    onClick={() => void handleTogglePin(m)}
                    title={m.pinned ? (ar ? 'إلغاء التثبيت' : 'Unpin') : ar ? 'تثبيت' : 'Pin'}
                    className={`rounded-lg border px-2 py-1.5 text-xs font-bold ${
                      m.pinned
                        ? 'border-amber-500/50 bg-amber-500/15 text-amber-400'
                        : 'border-slate-300 text-slate-500 hover:border-amber-500/40 hover:text-amber-400 dark:border-slate-700'
                    }`}
                  >
                    {m.pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    type="button"
                    disabled={busyId === `del:${m.id}`}
                    onClick={() => void handleDeleteMessage(m.id)}
                    title={ar ? 'حذف الرسالة' : 'Delete message'}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-xs font-bold text-rose-400 hover:bg-rose-500/20 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">{ar ? 'حذف' : 'Delete'}</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* 3. Sanctions & Reports Grid */}
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Apply & Manage Sanctions */}
        <section className="space-y-4 rounded-[22px] border border-slate-200 bg-white p-4 dark:border-slate-700/70 dark:bg-[#1E293B] sm:p-6">
          <div className="flex items-center gap-2">
            <VolumeX className="h-4 w-4 text-amber-400" />
            <h3 className="font-display text-base font-extrabold">
              {ar ? `الكتم والحظر (${sanctions.length})` : `Mutes & Bans (${sanctions.length})`}
            </h3>
          </div>

          <form onSubmit={handleApplySanction} className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-700/70 dark:bg-[#0F172A]/80">
            <input
              value={sanctionQuery}
              onChange={(e) => setSanctionQuery(e.target.value)}
              placeholder={ar ? 'ابحث عن عضو لكتمه أو حظره...' : 'Search member to mute/ban...'}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs outline-none focus:border-[#14C8A5] dark:border-slate-700 dark:bg-[#111827]"
            />
            <div className="grid gap-2 sm:grid-cols-3">
              <select
                value={selectedUid}
                onChange={(e) => setSelectedUid(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-[#111827] sm:col-span-2"
              >
                <option value="">{ar ? 'اختر العضو...' : 'Select member...'}</option>
                {matchingUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.username} ({u.email})
                  </option>
                ))}
              </select>
              <select
                value={sanctionType === 'ban' ? 'ban' : String(sanctionMins)}
                onChange={(e) => {
                  if (e.target.value === 'ban') {
                    setSanctionType('ban');
                  } else {
                    setSanctionType('mute');
                    setSanctionMins(Number(e.target.value) || 60);
                  }
                }}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-[#111827]"
              >
                <option value="15">{ar ? 'كتم 15 دقيقة' : 'Mute 15m'}</option>
                <option value="60">{ar ? 'كتم ساعة' : 'Mute 1h'}</option>
                <option value="1440">{ar ? 'كتم 24 ساعة' : 'Mute 24h'}</option>
                <option value="ban">{ar ? 'حظر دائم من الشات' : 'Permanent Chat Ban'}</option>
              </select>
            </div>
            <div className="flex gap-2">
              <input
                value={sanctionReason}
                maxLength={200}
                onChange={(e) => setSanctionReason(e.target.value)}
                placeholder={ar ? 'السبب (اختياري)...' : 'Reason (optional)...'}
                className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs outline-none focus:border-[#14C8A5] dark:border-slate-700 dark:bg-[#111827]"
              />
              <button
                type="submit"
                disabled={!selectedUid || Boolean(busyId)}
                className="shrink-0 rounded-lg bg-rose-500 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-rose-600 disabled:opacity-45"
              >
                {ar ? 'تطبيق' : 'Apply'}
              </button>
            </div>
          </form>

          {sanctions.length === 0 ? (
            <p className="text-xs text-slate-400">{ar ? 'لا توجد عقوبات نشطة حالياً.' : 'No active sanctions.'}</p>
          ) : (
            <div className="max-h-60 space-y-2 overflow-y-auto">
              {sanctions.map((s) => (
                <div
                  key={s.uid}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#0F172A]"
                >
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 truncate text-xs font-bold">
                      {s.type === 'ban' ? (
                        <Ban className="h-3.5 w-3.5 text-rose-400" />
                      ) : (
                        <VolumeX className="h-3.5 w-3.5 text-amber-400" />
                      )}
                      {s.username || s.uid}
                    </p>
                    {s.reason && <p className="truncate text-[10px] text-slate-400">{s.reason}</p>}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void liftChatSanction(s.uid).then(() =>
                        onNotice('ok', ar ? 'تم رفع العقوبة.' : 'Sanction lifted.')
                      )
                    }
                    className="shrink-0 rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-400 hover:bg-emerald-500/25"
                  >
                    {ar ? 'رفع' : 'Lift'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Chat Reports */}
        <section className="space-y-4 rounded-[22px] border border-slate-200 bg-white p-4 dark:border-slate-700/70 dark:bg-[#1E293B] sm:p-6">
          <div className="flex items-center gap-2">
            <Flag className="h-4 w-4 text-rose-400" />
            <h3 className="font-display text-base font-extrabold">
              {ar
                ? `بلاغات رسائل الشات (${reports.filter((r) => !r.resolved).length})`
                : `Chat Reports (${reports.filter((r) => !r.resolved).length})`}
            </h3>
          </div>

          {reports.length === 0 ? (
            <p className="text-xs text-slate-400">{ar ? 'لا توجد بلاغات حالياً.' : 'No reports.'}</p>
          ) : (
            <div className="max-h-80 space-y-2 overflow-y-auto">
              {reports.map((r) => (
                <div
                  key={r.id}
                  className={`rounded-xl border p-3 text-xs ${
                    r.resolved
                      ? 'border-slate-200/70 opacity-60 dark:border-slate-700/60'
                      : 'border-rose-500/30 bg-rose-500/10'
                  }`}
                >
                  <p className="font-extrabold text-slate-900 dark:text-white">{r.reason}</p>
                  {r.textSnippet && (
                    <p className="mt-1 line-clamp-2 rounded bg-black/15 px-2 py-1 text-[11px] text-slate-600 dark:text-slate-300">
                      {r.textSnippet}
                    </p>
                  )}
                  <div className="mt-2 flex flex-wrap items-center justify-end gap-1.5">
                    {r.roomId === 'group' && r.msgId && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteMessage(r.msgId)}
                        className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 px-2 py-1 text-[10px] font-bold text-rose-400"
                      >
                        <Trash2 className="h-3 w-3" />
                        {ar ? 'حذف الرسالة' : 'Delete msg'}
                      </button>
                    )}
                    {!r.resolved && (
                      <button
                        type="button"
                        onClick={() => void resolveChatReport(r.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 px-2 py-1 text-[10px] font-bold text-emerald-400"
                      >
                        <Check className="h-3 w-3" />
                        {ar ? 'تمت المراجعة' : 'Resolve'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void deleteChatReport(r.id)}
                      className="rounded-lg bg-slate-500/20 px-2 py-1 text-[10px] font-bold text-slate-400"
                    >
                      {ar ? 'إزالة البلاغ' : 'Remove'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
