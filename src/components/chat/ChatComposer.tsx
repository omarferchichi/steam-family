import { useEffect, useRef, useState } from 'react';
import {
  AtSign,
  ImagePlus,
  Loader2,
  Lock,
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
  myUid?: string;
  isGroupChat?: boolean;
  recentSpeakerUids?: string[];
  externalMention?: { username: string; nonce: number } | null;
  replyTo: UnifiedChatMsg | null;
  editTarget: UnifiedChatMsg | null;
  slowModeRemaining: number;
  activeSanction: ChatSanction | null;
  sending: boolean;
  chatDisabled?: boolean;
  allowImages?: boolean;
  allowVoice?: boolean;
  allowStickers?: boolean;
  maxLength?: number;
  onCancelReply: () => void;
  onCancelEdit: () => void;
  onSendText: (text: string) => Promise<void>;
  onSendImage: (dataUrl: string, caption: string) => Promise<void>;
  onSendVoice: (dataUrl: string, durationSec: number) => Promise<void>;
  onSendSticker: (stickerId: string) => Promise<void>;
  onTyping: () => void;
  onError: (msg: string) => void;
}

function createVoiceRecorder(stream: MediaStream): MediaRecorder {
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/mp4',
  ];
  const supportedMime =
    typeof MediaRecorder.isTypeSupported === 'function'
      ? candidates.find((m) => MediaRecorder.isTypeSupported(m)) || ''
      : '';

  if (supportedMime) {
    try {
      return new MediaRecorder(stream, {
        mimeType: supportedMime,
        audioBitsPerSecond: 32000,
      });
    } catch {
      try {
        return new MediaRecorder(stream, { mimeType: supportedMime });
      } catch {
        // fall through to default constructor
      }
    }
  }
  try {
    return new MediaRecorder(stream, { audioBitsPerSecond: 32000 });
  } catch {
    return new MediaRecorder(stream);
  }
}

export function ChatComposer({
  lang,
  members,
  onlineUids,
  myUid,
  isGroupChat = false,
  recentSpeakerUids = [],
  externalMention,
  replyTo,
  editTarget,
  slowModeRemaining,
  activeSanction,
  sending,
  chatDisabled = false,
  allowImages = true,
  allowVoice = true,
  allowStickers = true,
  maxLength = 1200,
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
  const [sendingVoice, setSendingVoice] = useState(false);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionHighlight, setMentionHighlight] = useState(0);
  const caretPosRef = useRef<number | null>(null);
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

  const safeMaxLen = Math.min(1200, Math.max(100, Math.floor(maxLength || 1200)));

  useEffect(() => {
    if (editTarget) {
      setText((editTarget.text || '').slice(0, safeMaxLen));
      textareaRef.current?.focus();
    }
  }, [editTarget, safeMaxLen]);

  useEffect(() => {
    if (replyTo) {
      textareaRef.current?.focus();
    }
  }, [replyTo]);

  useEffect(() => {
    if (!externalMention?.username) return;
    const tag = `@${externalMention.username.replace(/^@/, '')} `;
    setText((prev) => {
      const sep = prev && !/\s$/.test(prev) ? ' ' : '';
      return `${prev}${sep}${tag}`.slice(0, safeMaxLen);
    });
    setMentionQuery(null);
    window.setTimeout(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        const end = el.value.length;
        el.setSelectionRange(end, end);
      }
    }, 30);
  }, [externalMention, safeMaxLen]);

  useEffect(() => {
    if (!allowStickers) setStickersOpen(false);
  }, [allowStickers]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(120, Math.max(38, el.scrollHeight))}px`;
  }, [text]);

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const isSanctioned = Boolean(
    activeSanction &&
      (activeSanction.type === 'ban' ||
        activeSanction.untilMs === 0 ||
        activeSanction.untilMs > Date.now())
  );

  const syncMentionFromCursor = (val: string, cursor: number | null) => {
    const pos = cursor === null ? val.length : Math.min(val.length, Math.max(0, cursor));
    caretPosRef.current = pos;
    const beforeCursor = val.slice(0, pos);
    const m = beforeCursor.match(/(?:^|\s)@([^\s@]{0,24})$/);
    if (m) {
      setMentionQuery(m[1].toLowerCase());
      setMentionHighlight(0);
    } else {
      setMentionQuery(null);
    }
  };

  const handleTextChange = (val: string, cursor: number | null) => {
    const sliced = val.slice(0, safeMaxLen);
    setText(sliced);
    onTyping();
    syncMentionFromCursor(sliced, cursor);
  };

  const mentionCandidates =
    mentionQuery !== null
      ? members
          .filter((m) => {
            if (myUid && m.uid === myUid) return false;
            if (!mentionQuery) return true;
            return (
              m.username.toLowerCase().includes(mentionQuery) ||
              (m.displayName || '').toLowerCase().includes(mentionQuery)
            );
          })
          .sort((a, b) => {
            const onlineDiff = Number(onlineUids.has(b.uid)) - Number(onlineUids.has(a.uid));
            if (onlineDiff !== 0) return onlineDiff;
            const aIdx = recentSpeakerUids.indexOf(a.uid);
            const bIdx = recentSpeakerUids.indexOf(b.uid);
            const aRec = aIdx === -1 ? 9999 : aIdx;
            const bRec = bIdx === -1 ? 9999 : bIdx;
            if (aRec !== bRec) return aRec - bRec;
            return b.level - a.level;
          })
          .slice(0, 20)
      : [];

  const insertMention = (username: string) => {
    const cleanUsername = username.replace(/^@/, '');
    const pos = caretPosRef.current ?? textareaRef.current?.selectionStart ?? text.length;
    const safePos = Math.min(text.length, Math.max(0, pos));
    const before = text.slice(0, safePos);
    const after = text.slice(safePos);
    const replacedBefore = before.replace(/(?:^|\s)@([^\s@]{0,24})$/, (match) =>
      /^\s/.test(match) ? `${match[0]}@${cleanUsername} ` : `@${cleanUsername} `
    );
    const cleanAfter = after.replace(/^\s+/, '');
    const next = `${replacedBefore}${cleanAfter}`.slice(0, safeMaxLen);
    const nextCaret = Math.min(next.length, replacedBefore.length);
    setText(next);
    caretPosRef.current = nextCaret;
    setMentionQuery(null);
    window.setTimeout(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(nextCaret, nextCaret);
      }
    }, 10);
  };

  const triggerMentionButton = () => {
    if (isSanctioned || chatDisabled) return;
    if (mentionQuery !== null) {
      setMentionQuery(null);
      return;
    }
    const el = textareaRef.current;
    const pos = el?.selectionStart ?? text.length;
    const safePos = Math.min(text.length, Math.max(0, pos));
    const before = text.slice(0, safePos);
    const after = text.slice(safePos);
    const alreadyAtToken = /(?:^|\s)@([^\s@]{0,24})$/.test(before);
    if (alreadyAtToken) {
      syncMentionFromCursor(text, safePos);
      el?.focus();
      return;
    }
    const needsSpace = before.length > 0 && !/\s$/.test(before);
    const inserted = `${needsSpace ? ' ' : ''}@`;
    const next = `${before}${inserted}${after}`.slice(0, safeMaxLen);
    const nextCaret = Math.min(next.length, before.length + inserted.length);
    setText(next);
    caretPosRef.current = nextCaret;
    setMentionQuery('');
    setMentionHighlight(0);
    setStickersOpen(false);
    window.setTimeout(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(nextCaret, nextCaret);
      }
    }, 10);
  };

  const submit = async () => {
    const cleaned = text.trim();
    if (!cleaned || sending || isSanctioned || chatDisabled) return;
    if (!editTarget && slowModeRemaining > 0) return;
    setStickersOpen(false);
    setMentionQuery(null);
    await onSendText(cleaned);
    setText('');
  };

  const processAndSendImageFile = async (file: File) => {
    if (!allowImages) {
      onError(ar ? 'إرسال الصور معطّل حالياً من قبل الإدارة.' : 'Images are currently disabled by admins.');
      return;
    }
    if (isSanctioned || chatDisabled || slowModeRemaining > 0 || uploadingImg) return;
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

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processAndSendImageFile(file);
  };

  const handlePaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items || !allowImages) return;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          await processAndSendImageFile(file);
          return;
        }
      }
    }
  };

  const startRecording = async () => {
    if (!allowVoice) {
      onError(ar ? 'الرسائل الصوتية معطّلة حالياً من قبل الإدارة.' : 'Voice messages are currently disabled.');
      return;
    }
    if (recording || sendingVoice || isSanctioned || chatDisabled || slowModeRemaining > 0) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      onError(ar ? 'متصفحك لا يدعم تسجيل الصوت.' : 'Voice recording is not supported in this browser.');
      return;
    }
    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true },
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }
      streamRef.current = stream;
      const recorder = createVoiceRecorder(stream);
      chunksRef.current = [];
      cancelledRef.current = false;
      recordStartMsRef.current = Date.now();
      setRecordSec(0);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onerror = () => {
        if (timerRef.current) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        setRecording(false);
        onError(ar ? 'حدث خطأ أثناء تسجيل الصوت.' : 'Audio recording error.');
      };

      recorder.onstop = async () => {
        if (timerRef.current) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        setRecording(false);

        const elapsedMs = Date.now() - recordStartMsRef.current;
        const dur = Math.max(1, Math.round(elapsedMs / 1000));
        if (cancelledRef.current) return;
        if (elapsedMs < 450 || chunksRef.current.length === 0) {
          onError(ar ? 'الرسالة الصوتية قصيرة جداً.' : 'Voice note is too short.');
          return;
        }

        const mime = recorder.mimeType || chunksRef.current[0]?.type || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: mime });
        if (blob.size < 200) {
          onError(ar ? 'لم يتم التقاط صوت واضح.' : 'No audio was captured.');
          return;
        }
        if (blob.size > 345 * 1024) {
          onError(ar ? 'الرسالة الصوتية طويلة جداً (الحد ~60 ثانية).' : 'Voice note is too long (max ~60s).');
          return;
        }

        setSendingVoice(true);
        try {
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error('Failed to encode audio.'));
            reader.readAsDataURL(blob);
          });
          if (!dataUrl || dataUrl.length > 475000) {
            onError(ar ? 'حجم الصوت تجاوز الحد المسموح.' : 'Voice clip exceeds max allowed size.');
            return;
          }
          await onSendVoice(dataUrl, dur);
        } catch (err) {
          onError(err instanceof Error ? err.message : ar ? 'فشل إرسال الصوت.' : 'Could not send voice note.');
        } finally {
          setSendingVoice(false);
        }
      };

      recorderRef.current = recorder;
      recorder.start(250);
      setRecording(true);
      timerRef.current = window.setInterval(() => {
        const s = Math.floor((Date.now() - recordStartMsRef.current) / 1000);
        setRecordSec(s);
        if (s >= 60 && recorder.state !== 'inactive') {
          recorder.stop();
        }
      }, 300);
    } catch {
      onError(ar ? 'يرجى السماح بالوصول إلى الميكروفون من إعدادات المتصفح.' : 'Please allow microphone access in your browser.');
    }
  };

  const stopRecording = (cancel: boolean) => {
    cancelledRef.current = cancel;
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        setRecording(false);
      }
    } else {
      setRecording(false);
    }
  };

  return (
    <div className="relative shrink-0 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl dark:border-white/[0.08] dark:bg-[#0B121F]/95">
      {/* Mention Autocomplete */}
      {mentionQuery !== null && (
        <div className="absolute inset-x-2 bottom-full z-30 mb-1.5 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-[#111A29]">
          <div className="flex items-center justify-between border-b border-slate-200/70 px-3 py-1.5 dark:border-white/[0.08]">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#0D9488] dark:text-[#45E6C6]">
              <AtSign className="h-3 w-3" />
              {ar ? 'منشن عضو في المجموعة' : 'Mention a member'}
            </span>
            <button
              type="button"
              onClick={() => setMentionQuery(null)}
              aria-label="Close mentions"
              className="rounded-md p-0.5 text-slate-400 hover:text-slate-900 dark:hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="max-h-56 overflow-y-auto p-1.5">
            {isGroupChat && (!mentionQuery || 'everyone'.includes(mentionQuery) || 'الكل'.includes(mentionQuery)) && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => insertMention('everyone')}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-start hover:bg-amber-500/10"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber-500/20 text-xs font-extrabold text-amber-500">
                  @
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-extrabold text-amber-600 dark:text-[#FFD166]">
                    {ar ? '@everyone — منشن للجميع' : '@everyone — Notify all'}
                  </p>
                  <p className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                    {ar ? 'يبرز الرسالة لكل الأعضاء' : 'Highlights message for everyone'}
                  </p>
                </div>
              </button>
            )}
            {mentionCandidates.length === 0 ? (
              <p className="px-3 py-3 text-center text-xs text-slate-400">
                {ar ? 'لا يوجد أعضاء مطابقون.' : 'No matching members.'}
              </p>
            ) : (
              mentionCandidates.map((m, idx) => (
                <button
                  key={m.uid}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => insertMention(m.username)}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-start transition-colors ${
                    idx === mentionHighlight
                      ? 'bg-[#14C8A5]/15'
                      : 'hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                  }`}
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
              ))
            )}
          </div>
        </div>
      )}

      {/* Stickers Drawer */}
      {stickersOpen && allowStickers && (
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
                disabled={sending || isSanctioned || chatDisabled || slowModeRemaining > 0}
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

      {/* Locked / Sanction Notice */}
      {chatDisabled ? (
        <div className="flex items-center justify-center gap-2 px-4 py-3.5 text-xs font-bold text-amber-500 dark:text-amber-300">
          <Lock className="h-4 w-4 shrink-0" />
          <span>
            {ar
              ? 'الدردشة الجماعية مغلقة مؤقتاً من قبل الإدارة.'
              : 'Community group chat is temporarily paused by admins.'}
          </span>
        </div>
      ) : isSanctioned ? (
        <div className="flex items-center justify-center gap-2 px-4 py-3.5 text-xs font-bold text-rose-400">
          <VolumeX className="h-4 w-4 shrink-0" />
          <span>
            {activeSanction?.type === 'ban'
              ? ar
                ? 'تم حظرك من الكتابة في الدردشة الجماعية.'
                : 'You are banned from chatting in the group.'
              : ar
              ? 'أنت مكتوم مؤقتاً في الدردشة.'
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
            aria-label={ar ? 'إلغاء' : 'Cancel'}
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
            aria-label={ar ? 'إرسال الصوت' : 'Send voice'}
          >
            <Send className="h-4 w-4 rtl:-scale-x-100" />
          </button>
        </div>
      ) : (
        <div className="flex items-end gap-1.5 px-2 py-2 sm:gap-2 sm:px-3">
          {allowStickers && (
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
          )}

          {allowImages && (
            <>
              <button
                type="button"
                disabled={uploadingImg || sending || sendingVoice || slowModeRemaining > 0}
                onClick={() => fileRef.current?.click()}
                title={ar ? 'إرسال صورة' : 'Send image'}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
              >
                {uploadingImg ? <Loader2 className="h-5 w-5 animate-spin text-[#14C8A5]" /> : <ImagePlus className="h-5 w-5" />}
              </button>
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleFile} />
            </>
          )}

          {isGroupChat && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={triggerMentionButton}
              title={ar ? 'منشن عضو (@)' : 'Mention member (@)'}
              aria-label={ar ? 'منشن عضو' : 'Mention member'}
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors ${
                mentionQuery !== null
                  ? 'bg-[#14C8A5]/20 text-[#14C8A5]'
                  : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-white'
              }`}
            >
              <AtSign className="h-5 w-5" />
            </button>
          )}

          <textarea
            ref={textareaRef}
            rows={1}
            value={text}
            maxLength={safeMaxLen}
            onChange={(e) => handleTextChange(e.target.value, e.target.selectionStart)}
            onClick={(e) => syncMentionFromCursor(e.currentTarget.value, e.currentTarget.selectionStart)}
            onKeyUp={(e) => {
              if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown' && e.key !== 'Enter' && e.key !== 'Escape') {
                syncMentionFromCursor(e.currentTarget.value, e.currentTarget.selectionStart);
              }
            }}
            onPaste={(e) => void handlePaste(e)}
            onKeyDown={(e) => {
              if (mentionQuery !== null && mentionCandidates.length > 0) {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setMentionHighlight((prev) => (prev + 1) % mentionCandidates.length);
                  return;
                }
                if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setMentionHighlight((prev) => (prev - 1 + mentionCandidates.length) % mentionCandidates.length);
                  return;
                }
                if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey)) {
                  e.preventDefault();
                  const chosen = mentionCandidates[mentionHighlight] || mentionCandidates[0];
                  if (chosen) insertMention(chosen.username);
                  return;
                }
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setMentionQuery(null);
                  return;
                }
              }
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

          {text.trim() || editTarget || !allowVoice ? (
            <button
              type="button"
              disabled={!text.trim() || sending || (!editTarget && slowModeRemaining > 0)}
              onClick={() => void submit()}
              aria-label={ar ? 'إرسال' : 'Send'}
              className="sd-press flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#14C8A5] text-[#051318] shadow-sm transition hover:brightness-105 disabled:opacity-45"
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
              disabled={sending || sendingVoice || uploadingImg || slowModeRemaining > 0}
              onClick={() => void startRecording()}
              title={ar ? 'رسالة صوتية' : 'Voice message'}
              className="sd-press flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#8B5CF6]/18 text-[#7C3AED] hover:bg-[#8B5CF6]/28 disabled:opacity-40 dark:text-[#C4B5FD]"
            >
              {sendingVoice ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : slowModeRemaining > 0 ? (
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
