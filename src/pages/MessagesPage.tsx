import { useEffect, useState } from 'react';
import { MessageSquare, Send, ExternalLink, Users } from 'lucide-react';
import { AuthUser, DirectMessage, Lang } from '../types/steamdrop';
import {
  apiRequest,
  TELEGRAM_GROUP_URL,
  TELEGRAM_HANDLE,
  TELEGRAM_URL,
  timeAgo,
} from '../lib/api';

interface MessagesPageProps {
  user: AuthUser;
  lang?: Lang;
  initialRecipient?: string;
}

export function MessagesPage({ user, lang = 'en', initialRecipient = 'Omar' }: MessagesPageProps) {
  const ar = lang === 'ar';
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [toUsername, setToUsername] = useState(initialRecipient);
  const [text, setText] = useState('');
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    setToUsername(initialRecipient);
  }, [initialRecipient]);

  useEffect(() => {
    apiRequest<{ messages: DirectMessage[] }>('/api/messages')
      .then((d) => setMessages(d.messages))
      .catch(() => {});
  }, []);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (!text.trim()) return;
    try {
      const res = await apiRequest<{ message: DirectMessage }>('/api/messages', {
        method: 'POST',
        body: JSON.stringify({ toUsername: toUsername.trim(), text: text.trim() }),
      });
      setMessages((prev) => [...prev, res.message]);
      setText('');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Send failed.');
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4 px-3 py-4 sm:space-y-5 sm:px-4 sm:py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#14C8A5]/15 text-[#14C8A5] sm:h-11 sm:w-11">
            <MessageSquare className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h1 className="font-display text-xl font-extrabold text-slate-900 dark:text-white sm:text-2xl">
              {ar ? 'الدردشة والرسائل' : 'Messages'}
            </h1>
            <p className="text-xs text-slate-400">
              {ar ? 'تحدث مع الأعضاء أو انضم لمجموعة الدردشة' : 'Direct chat with members & owner'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={TELEGRAM_GROUP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="sd-press inline-flex items-center gap-1.5 rounded-xl bg-[#14C8A5]/15 px-3 py-2 text-xs font-extrabold text-[#14C8A5] ring-1 ring-[#14C8A5]/40 hover:bg-[#14C8A5]/25 sm:px-3.5"
          >
            <Users className="h-3.5 w-3.5" />
            {ar ? 'مجموعة التحدث' : 'Group Chat'}
            <ExternalLink className="h-3 w-3 opacity-80" />
          </a>
          <a
            href={TELEGRAM_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="sd-press inline-flex items-center gap-1.5 rounded-xl bg-sky-500/15 px-3 py-2 text-xs font-bold text-sky-400 ring-1 ring-sky-500/35 hover:bg-sky-500/25 sm:px-3.5"
          >
            <ExternalLink className="h-3.5 w-3.5" /> Telegram {TELEGRAM_HANDLE}
          </a>
        </div>
      </div>

      {/* Telegram Community Group Chat Card */}
      <a
        href={TELEGRAM_GROUP_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="sd-press flex flex-col items-stretch justify-between gap-3 rounded-[20px] border border-[#14C8A5]/35 bg-gradient-to-r from-[#14C8A5]/12 via-sky-500/10 to-transparent p-4 transition-colors hover:border-[#14C8A5]/65 sm:flex-row sm:items-center sm:gap-4"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#14C8A5] text-[#07101C] shadow-[0_4px_16px_rgba(20,200,165,0.28)] sm:h-11 sm:w-11">
            <Users className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
              {ar ? 'مجموعة الدردشة الجماعية (تيليجرام)' : 'Steam Family Group Chat (Telegram)'}
            </p>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
              {ar
                ? 'انضم لمجموعة الأعضاء للتحدث، طلب الألعاب، والتفاعل المباشر.'
                : 'Join our community Telegram group to chat, request games, and hang out.'}
            </p>
          </div>
        </div>
        <span className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#14C8A5] px-3.5 py-2.5 text-xs font-extrabold text-[#07101C] sm:py-2">
          {ar ? 'دخول المجموعة' : 'Join Group'}
          <ExternalLink className="h-3.5 w-3.5" />
        </span>
      </a>

      <div className="space-y-3 rounded-[22px] border border-slate-200 bg-white p-4 dark:border-slate-700/70 dark:bg-[#1E293B] sm:p-5">
        <div className="max-h-80 space-y-2.5 overflow-y-auto">
          {messages.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">
              {ar
                ? `لا توجد رسائل خاصة بعد. يمكنك الانضمام لمجموعة الدردشة أعلاه أو مراسلة ${TELEGRAM_HANDLE}.`
                : `No messages yet. Join the group chat above or message ${TELEGRAM_HANDLE} on Telegram.`}
            </p>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`break-words rounded-xl p-3 text-sm ${
                  m.fromUid === user.id
                    ? 'ms-4 bg-[#14C8A5]/15 text-slate-900 dark:text-white sm:ms-8'
                    : 'me-4 bg-slate-100 text-slate-800 dark:bg-[#111827] dark:text-slate-200 sm:me-8'
                }`}
              >
                <div className="mb-1 flex items-center justify-between text-[11px] text-slate-400">
                  <span className="font-bold text-[#14C8A5]">{m.fromName}</span>
                  <span>{timeAgo(m.createdAt)}</span>
                </div>
                <p>{m.text}</p>
              </div>
            ))
          )}
        </div>

        <form onSubmit={handleSend} className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-700">
          <input
            value={toUsername}
            onChange={(e) => setToUsername(e.target.value)}
            placeholder={ar ? 'اسم المستلم (مثال: Omar)' : 'Recipient username (e.g. Omar)'}
            className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-[#14C8A5] dark:border-slate-700 dark:bg-[#0F172A]"
          />
          <div className="flex gap-2">
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={ar ? 'اكتب رسالة...' : 'Write a message...'}
              className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-[#14C8A5] dark:border-slate-700 dark:bg-[#0F172A]"
            />
            <button
              type="submit"
              className="sd-press inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#14C8A5] px-4 py-2.5 text-sm font-extrabold text-[#0B1120]"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
          {err && <p className="text-xs font-semibold text-red-400">{err}</p>}
        </form>
      </div>
    </div>
  );
}
