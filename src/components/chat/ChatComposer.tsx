import { useEffect, useRef, useState } from 'react';
import {
  ImagePlus,
  Loader2,
  Mic,
  Pencil,
  Reply,
  Send,
  Smile,
  Trash2,
  VolumeX,
  X,
} from 'lucide-react';
import type { ChatSanction, Lang } from '../../types/steamdrop';
import type { RichChatMember } from '../../lib/chatService';
import { CHAT_STICKERS, compressImageForChat, formatDuration } from '../../lib/chatUtils';
import { UserAvatar, getNameTextClass, getNameTextStyle } from '../../lib/nameStyles';
import type { UnifiedChatMsg } from './ChatBubble';

interface ChatComposerProps {
  lang: Lang;
  members: RichChatMember[];
  onlineUids: Set<string>;
  replyTo: UnifiedChatMsg | null;
  editTarget: UnifiedChatMsg | null;
  slowModeRemaining: number;
  activeSanction: ChatSanction | null;
  sending: boolean;
  onCancelReply: () => void;
  onCancelEdit: () => void;
  onSendText: (text: string) => Promise<void>;
  onSendImage: (dataUrl: string, caption: string) => Promise<void>;
  onSendVoice: (dataUrl: string, durationSec: number) => Promise<void>;
  onSendSticker: (stickerId: string) => Promise<void>;
  onTyping: () => void;
  onError: (msg: string) => void;
}

export function ChatComposer({
  lang,
  members,
  onlineUids,
  replyTo,
  editTarget,
  slowModeRemaining,
  activeSanction,
  sending,
  onCancelReply,
  onCancelEdit,
  onSendText,
  onSendImage,
  onSendVoice,
  onSendSticker,
  onTyping,
  onError,
}: ChatComposerProps) {
  const ar = lang === 'ar';
  const [text, setText] = useState('');
  const [stickersOpen, setStickersOpen] = useState(false);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  // Voice recording state
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cancelledRef = useRef(false);
  const recordStartMsRef = useRef(0);

  useEffect(() => {
    if (editTarget) {
      setText(editTarget.text || '');
      textareaRef.current?.focus();
    }
  }, [editTarget]);

  useEffect(() => {
    if (replyTo) {
      textareaRef.current?.focus();
    }
  }, [replyTo]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(120, Math.max(38, el.scrollHeight))}px`;
  }, [text]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const isSanctioned = Boolean(
    activeSanction &&
      (activeSanction.type === 'ban' ||
        activeSanction.untilMs === 0 ||
        activeSanction.untilMs > Date.now())
  );

  const handleTextChange = (val: string) => {
    setText(val);
    onTyping();
    const m = val.match(/(?:^|\s)@([a-zA-Z0-9._-]{0,20})$/);
    setMentionQuery(m ? m[1].toLowerCase() : null);
  };

  const mentionCandidates =
    mentionQuery !== null
      ? members
          .filter(
            (m) =>
              m.username.toLowerCase().includes(mentionQuery) ||
              (m.displayName || '').toLowerCase().includes(mentionQuery)
          )
          .sort((a, b) => Number(onlineUids.has(b.uid)) - Number(onlineUids.has(a.uid)))
          .slice(0, 6)
      : [];

  const insertMention = (username: string) => {
    const next = text.replace(/(?:^|\s)@([a-zA-Z0-9._-]{0,20})$/, (match) =>
      match.startsWith(' ') ? ` @${username} ` : `@${username} `
    );
    setText(next);
    setMentionQuery(null);
    textareaRef.current?.focus();
  };

  const submit = async () => {
    const cleaned = text.trim();
    if (!cleaned || sending || isSanctioned) return;
    if (!editTarget && slowModeRemaining > 0) return;
    setStickersOpen(false);
    setMentionQuery(null);
    await onSendText(cleaned);
    setText('');
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || isSanctioned || slowModeRemaining > 0) return;
    setUploadingImg(true);
    try {
      const dataUrl = await compressImageForChat(file);
      await onSendImage(dataUrl, text.trim());
      setText('');
    } catch (err) {
      onError(err instanceof Error ? err.message : ar ? 'تعذّر إرسال الصورة.' : 'Could not send image.');
    } finally {
      setUploadingImg(false);
    }
  };

  const startRecording = async () => {
    if (recording || isSanctioned || slowModeRemaining > 0) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      onError(ar ? 'متصفحك لا يدعم تسجيل الصوت.' : 'Voice recording is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
        ? 'audio/mp4'
        : '';
      const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      chunksRef.current = [];
      cancelledRef.current = false;
      recordStartMsRef.current = Date.now();
      setRecordSec(0);
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        if (timerRef.current) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        setRecording(false);
        const dur = Math.max(1, Math.round((Date.now() - recordStartMsRef.current) / 1000));
        if (cancelledRef.current || chunksRef.current.length === 0) return;
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size > 340 * 1024) {
          onError(ar ? 'الرسالة الصوتية طويلة جداً.' : 'Voice message is too long.');
          return;
        }
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Failed to encode audio.'));
          reader.readAsDataURL(blob);
        });
        await onSendVoice(dataUrl, dur);
      };
      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      timerRef.current = window.setInterval(() => {
        const s = Math.floor((Date.now() - recordStartMsRef.current) / 1000);
        setRecordSec(s);
        if (s >= 60) {
          recorder.stop();
        }
      }, 400);
    } catch {
      onError(ar ? 'يرجى السماح بالوصول إلى الميكروفون.' : 'Please allow microphone access.');
    }
  };

  const stopRecording = (cancel: boolean) => {
    cancelledRef.current = cancel;
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  return (
    <div className="relative shrink-0 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl dark:border-white/[0.08] dark:bg-[#0B121F]/95">
      {/* Mention Autocomplete */}
      {mentionCandidates.length > 0 && (
        <div className="absolute inset-x-2 bottom-full z-30 mb-1.5 max-h-56 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xl dark:border-white/10 dark:bg-[#111A29]">
          {mentionCandidates.map((m) => (
            <button
              key={m.uid}
              type="button"
              onClick={() => insertMention(m.username)}
              className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-start hover:bg-slate-100 dark:hover:bg-white/[0.06]"
            >
              <div className="relative">
                <UserAvatar
                  name={m.displayName || m.username}
                  avatarUrl={m.avatarUrl}
                  sizeClass="h-7 w-7 text-[10px]"
                />
                {onlineUids.has(m.uid) && (
                  <span className="absolute -bottom-0.5 -end-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-white dark:ring-[#111A29]" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p
                  className={`truncate text-xs font-extrabold ${getNameTextClass(m.nameColor)}`}
                  style={getNameTextStyle(m.nameColor)}
                >
                  {m.displayName || m.username}
                </p>
                <p className="truncate text-[10px] text-slate-500 dark:text-slate-400">@{m.username}</p>
              </div>
              <span className="rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[9px] font-bold text-slate-600 dark:bg-white/[0.07] dark:text-slate-300">
                Lv {m.level}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Stickers Drawer */}
      {stickersOpen && (
        <div className="border-b border-slate-200 bg-slate-50/90 px-3 py-2.5 dark:border-white/[0.08] dark:bg-[#0F1726]">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-extrabold text-slate-700 dark:text-slate-200">
              {ar ? 'ملصقات Steam Family' : 'Steam Family Stickers'}
            </span>
            <button
              type="button"
              onClick={() => setStickersOpen(false)}
              className="rounded-lg p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
            {CHAT_STICKERS.map((s) => (
              <button
                key={s.id}
                type="button"
                disabled={sending || isSanctioned || slowModeRemaining > 0}
                onClick={async () => {
                  setStickersOpen(false);
                  await onSendSticker(s.id);
                }}
                className={`sd-press flex flex-col items-center justify-center rounded-2xl border border-slate-200/80 bg-gradient-to-br ${s.bg} py-2.5 transition-transform hover:scale-105 dark:border-white/10`}
              >
                <span className="text-2xl leading-none">{s.emoji}</span>
                <span className={`mt-1 text-[9px] font-extrabold ${s.accent}`}>
                  {ar ? s.labelAr : s.labelEn}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Reply / Edit Strip */}
      {(replyTo || editTarget) && (
        <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50/80 px-3 py-2 dark:border-white/[0.06] dark:bg-white/[0.03]">
          <div className="flex min-w-0 items-center gap-2">
            {editTarget ? (
              <Pencil className="h-4 w-4 shrink-0 text-[#F5B731]" />
            ) : (
              <Reply className="h-4 w-4 shrink-0 text-[#14C8A5]" />
            )}
            <div className="min-w-0 border-s-2 border-[#14C8A5] ps-2">
              <p className="truncate text-[11px] font-extrabold text-[#0D9488] dark:text-[#45E6C6]">
                {editTarget
                  ? ar
                    ? 'تعديل الرسالة'
                    : 'Editing message'
                  : `${ar ? 'رد على' : 'Replying to'} ${replyTo?.displayName || replyTo?.username || ''}`}
              </p>
              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {(editTarget || replyTo)?.text || (ar ? 'وسائط' : 'Media')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              if (editTarget) {
                onCancelEdit();
                setText('');
              } else {
                onCancelReply();
              }
            }}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-200 dark:hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Sanction Notice */}
      {isSanctioned ? (
        <div className="flex items-center justify-center gap-2 px-4 py-3.5 text-xs font-bold text-rose-400">
          <VolumeX className="h-4 w-4 shrink-0" />
          <span>
            {activeSanction?.type === 'ban'
              ? ar
                ? 'تم حظرك من الكتابة في الدردشة الجماعية.'
                : 'You are banned from chatting in the group.'
              : ar
              ? `أنت مكتوم مؤقتاً في الدردشة.`
              : 'You are temporarily muted in group chat.'}
            {activeSanction?.reason ? ` — ${activeSanction.reason}` : ''}
          </span>
        </div>
      ) : recording ? (
        <div className="flex items-center gap-2 px-3 py-2.5">
          <button
            type="button"
            onClick={() => stopRecording(true)}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-rose-500/15 text-rose-400 hover:bg-rose-500/25"
            aria-label="Cancel"
          >
            <Trash2 className="h-4 w-4" />
          </button>
          <div className="flex flex-1 items-center gap-2.5 rounded-full bg-rose-500/10 px-4 py-2 text-xs font-bold text-rose-400">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-rose-500" />
            <span>{ar ? 'جاري تسجيل الصوت...' : 'Recording voice...'}</span>
            <span className="ms-auto font-mono tabular-nums">{formatDuration(recordSec)}</span>
          </div>
          <button
            type="button"
            onClick={() => stopRecording(false)}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#14C8A5] text-[#051318] shadow"
            aria-label="Send voice"
          >
            <Send className="h-4 w-4 rtl:-scale-x-100" />
          </button>
        </div>
      ) : (
        <div className="flex items-end gap-1.5 px-2 py-2 sm:gap-2 sm:px-3">
          <button
            type="button"
            onClick={() => setStickersOpen((v) => !v)}
            title={ar ? 'ملصقات' : 'Stickers'}
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors ${
              stickersOpen
                ? 'bg-[#14C8A5]/20 text-[#14C8A5]'
                : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-white'
            }`}
          >
            <Smile className="h-5 w-5" />
          </button>

          <button
            type="button"
            disabled={uploadingImg || sending || slowModeRemaining > 0}
            onClick={() => fileRef.current?.click()}
            title={ar ? 'إرسال صورة' : 'Send image'}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
          >
            {uploadingImg ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className="h-5 w-5" />}
          </button>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleFile} />

          <textarea
            ref={textareaRef}
            rows={1}
            value={text}
            maxLength={1200}
            onChange={(e) => handleTextChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void submit();
              }
            }}
            placeholder={
              ar ? 'اكتب رسالة أو @منشن...' : 'Message or @mention...'
            }
            className="max-h-[120px] min-h-[40px] flex-1 resize-none rounded-2xl border border-slate-200 bg-slate-100 px-3.5 py-2.5 text-[14px] text-slate-900 placeholder-slate-400 outline-none focus:border-[#14C8A5] dark:border-white/[0.08] dark:bg-[#141D2B] dark:text-white dark:placeholder-slate-500"
          />

          {text.trim() || editTarget ? (
            <button
              type="button"
              disabled={sending || (!editTarget && slowModeRemaining > 0)}
              onClick={() => void submit()}
              aria-label={ar ? 'إرسال' : 'Send'}
              className="sd-press flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#14C8A5] text-[#051318] shadow-sm transition hover:brightness-105 disabled:opacity-50"
            >
              {sending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : !editTarget && slowModeRemaining > 0 ? (
                <span className="font-mono text-xs font-extrabold tabular-nums">{slowModeRemaining}</span>
              ) : (
                <Send className="h-4 w-4 rtl:-scale-x-100" />
              )}
            </button>
          ) : (
            <button
              type="button"
              disabled={sending || slowModeRemaining > 0}
              onClick={() => void startRecording()}
              title={ar ? 'رسالة صوتية' : 'Voice message'}
              className="sd-press flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#8B5CF6]/18 text-[#7C3AED] hover:bg-[#8B5CF6]/28 disabled:opacity-40 dark:text-[#C4B5FD]"
            >
              {slowModeRemaining > 0 ? (
                <span className="font-mono text-xs font-extrabold tabular-nums">{slowModeRemaining}</span>
              ) : (
                <Mic className="h-5 w-5" />
              )}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
