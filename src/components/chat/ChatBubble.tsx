import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCheck,
  Clock,
  Crown,
  Forward,
  MoreHorizontal,
  Pause,
  Pin,
  Play,
  Reply,
  Shield,
  SmilePlus,
  Trash2,
} from 'lucide-react';
import type { ChatMsgType, ChatReactionEmoji, Lang } from '../../types/steamdrop';
import type { RichChatMember } from '../../lib/chatService';
import {
  dataUrlToObjectUrl,
  formatChatTime,
  formatDuration,
  getStickerById,
  isSuspiciousUrl,
} from '../../lib/chatUtils';
import {
  ProfileBadgeIcon,
  UserAvatar,
  getNameTextClass,
  getNameTextStyle,
} from '../../lib/nameStyles';

export interface UnifiedChatMsg {
  id: string;
  uid: string;
  username: string;
  displayName?: string;
  nameColor?: string;
  badge?: string;
  role: 'user' | 'mod' | 'admin';
  plan: 'free' | 'premium' | 'pro';
  msgType?: ChatMsgType;
  text: string;
  mediaUrl?: string;
  audioDuration?: number;
  stickerId?: string;
  replyToId?: string;
  replyToName?: string;
  replyToText?: string;
  forwardedFrom?: string;
  pinned?: boolean;
  read?: boolean;
  edited?: boolean;
  editedAt?: string;
  createdAt: string;
  pending?: boolean;
}

interface ChatBubbleProps {
  msg: UnifiedChatMsg;
  lang: Lang;
  isMine: boolean;
  isFirstInGroup: boolean;
  isLastInGroup: boolean;
  isHighlighted?: boolean;
  isGroupChat: boolean;
  canDelete?: boolean;
  member?: RichChatMember;
  myUid: string;
  myUsername?: string;
  reactions: Array<{ emoji: ChatReactionEmoji; count: number; mine: boolean }>;
  onOpenMember: (uid: string) => void;
  onReply: (msg: UnifiedChatMsg) => void;
  onOpenActions: (msg: UnifiedChatMsg) => void;
  onQuickDelete?: (msg: UnifiedChatMsg) => void;
  onToggleReaction: (msgId: string, emoji: ChatReactionEmoji) => void;
  onJumpToMsg: (msgId: string) => void;
  onPreviewImage: (url: string) => void;
  onMentionClick?: (username: string) => void;
}

const VOICE_PLAY_EVENT = 'sf-voice-play';

function VoicePlayer({
  msgId,
  url,
  duration,
  isMine,
  lang,
}: {
  msgId: string;
  url: string;
  duration?: number;
  isMine: boolean;
  lang: Lang;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [curTime, setCurTime] = useState(0);
  const [totalDur, setTotalDur] = useState(duration || 0);
  const [playErr, setPlayErr] = useState(false);

  const resolved = useMemo(() => dataUrlToObjectUrl(url), [url]);

  useEffect(() => {
    return () => {
      if (resolved.revoke && resolved.url) {
        URL.revokeObjectURL(resolved.url);
      }
    };
  }, [resolved]);

  useEffect(() => {
    const onOtherPlay = (ev: Event) => {
      const custom = ev as CustomEvent<string>;
      if (custom.detail !== msgId && audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause();
      }
    };
    window.addEventListener(VOICE_PLAY_EVENT, onOtherPlay);
    return () => window.removeEventListener(VOICE_PLAY_EVENT, onOtherPlay);
  }, [msgId]);

  const toggle = () => {
    const el = audioRef.current;
    if (!el) return;
    setPlayErr(false);
    if (playing) {
      el.pause();
    } else {
      window.dispatchEvent(new CustomEvent(VOICE_PLAY_EVENT, { detail: msgId }));
      void el.play().catch(() => {
        setPlayErr(true);
        setPlaying(false);
      });
    }
  };

  return (
    <div className="flex min-w-[205px] max-w-[265px] items-center gap-2.5 py-0.5">
      <audio
        ref={audioRef}
        src={resolved.url}
        preload="metadata"
        onPlay={() => {
          setPlaying(true);
          setPlayErr(false);
        }}
        onPause={() => setPlaying(false)}
        onError={() => {
          setPlaying(false);
          setPlayErr(true);
        }}
        onEnded={() => {
          setPlaying(false);
          setProgress(0);
          setCurTime(0);
        }}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setTotalDur(d);
        }}
        onTimeUpdate={(e) => {
          const el = e.currentTarget;
          const t = el.currentTime || 0;
          setCurTime(t);
          const effectiveDur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : totalDur;
          if (effectiveDur > 0) {
            setProgress(Math.min(100, (t / effectiveDur) * 100));
          }
        }}
      />
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          toggle();
        }}
        aria-label={playing ? 'Pause voice' : 'Play voice'}
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-transform active:scale-95 ${
          isMine
            ? 'bg-[#14C8A5] text-[#051318]'
            : 'bg-[#8B5CF6] text-white'
        }`}
      >
        {playing ? <Pause className="h-4 w-4" /> : <Play className="ms-0.5 h-4 w-4" />}
      </button>
      <div className="min-w-0 flex-1 space-y-1">
        <div
          className="flex h-5 cursor-pointer items-center gap-[2px]"
          onClick={(e) => {
            e.stopPropagation();
            const el = audioRef.current;
            const effectiveDur = el && Number.isFinite(el.duration) && el.duration > 0 ? el.duration : totalDur;
            if (!el || effectiveDur <= 0) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
            try {
              el.currentTime = ratio * effectiveDur;
            } catch {
              // ignore seek on unbuffered streams
            }
          }}
        >
          {[35, 70, 50, 90, 65, 45, 80, 55, 95, 60, 40, 75, 50, 85, 60, 35, 65, 45, 70, 40].map((h, idx) => {
            const filled = (idx / 20) * 100 <= progress;
            return (
              <span
                key={idx}
                className={`w-[3px] flex-1 rounded-full transition-colors ${
                  filled
                    ? isMine
                      ? 'bg-[#14C8A5]'
                      : 'bg-[#A78BFA]'
                    : 'bg-slate-400/35 dark:bg-white/20'
                }`}
                style={{ height: `${h}%` }}
              />
            );
          })}
        </div>
        <div className="flex items-center justify-between text-[10px] font-mono opacity-75">
          <span>{formatDuration(playing ? curTime : totalDur)}</span>
          <span>
            {playErr ? (lang === 'ar' ? 'تعذر التشغيل' : 'UNSUPPORTED') : 'VOICE'}
          </span>
        </div>
      </div>
    </div>
  );
}

function renderRichText(
  text: string,
  lang: Lang,
  onMentionClick?: (username: string) => void,
  myUsername?: string
) {
  const tokenRe = /(https?:\/\/[^\s<>"']+|@[a-zA-Z0-9._-]{2,24})/g;
  const parts = text.split(tokenRe);
  const myLower = (myUsername || '').trim().toLowerCase();
  return parts.map((part, i) => {
    if (/^https?:\/\//i.test(part)) {
      const suspicious = isSuspiciousUrl(part);
      return (
        <a
          key={i}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => {
            e.stopPropagation();
            if (suspicious) {
              const ok = window.confirm(
                lang === 'ar'
                  ? `تحذير: هذا الرابط قد يكون مشبوهاً!\n${part}\nهل تريد المتابعة؟`
                  : `Warning: This link may be suspicious!\n${part}\nContinue anyway?`
              );
              if (!ok) e.preventDefault();
            }
          }}
          className={`inline-flex items-center gap-0.5 break-all underline underline-offset-2 ${
            suspicious ? 'text-rose-400 decoration-rose-400' : 'text-[#0D9488] dark:text-[#45E6C6]'
          }`}
        >
          {suspicious && <AlertTriangle className="inline h-3 w-3 shrink-0" />}
          {part}
        </a>
      );
    }
    if (/^@[a-zA-Z0-9._-]{2,24}$/.test(part)) {
      const uname = part.slice(1);
      const unameLower = uname.toLowerCase();
      const isHighlightMention = unameLower === 'everyone' || (Boolean(myLower) && unameLower === myLower);
      return (
        <button
          key={i}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (unameLower !== 'everyone') onMentionClick?.(uname);
          }}
          className={`rounded px-1 font-extrabold transition-colors ${
            isHighlightMention
              ? 'bg-[#F5B731]/25 text-amber-700 ring-1 ring-[#F5B731]/45 dark:text-[#FFD166]'
              : 'bg-[#14C8A5]/18 text-[#0D9488] hover:bg-[#14C8A5]/28 dark:text-[#45E6C6]'
          }`}
        >
          {part}
        </button>
      );
    }
    return <span key={i}>{part}</span>;
  });
}

export const ChatBubble = memo(function ChatBubble({
  msg,
  lang,
  isMine,
  isFirstInGroup,
  isLastInGroup,
  isHighlighted,
  isGroupChat,
  canDelete = false,
  member,
  myUid,
  myUsername,
  reactions,
  onOpenMember,
  onReply,
  onOpenActions,
  onQuickDelete,
  onToggleReaction,
  onJumpToMsg,
  onPreviewImage,
  onMentionClick,
}: ChatBubbleProps) {
  const ar = lang === 'ar';
  const shownName = member?.displayName || msg.displayName || member?.username || msg.username || 'Member';
  const avatarUrl = member?.avatarUrl;
  const nameColor = member?.nameColor || msg.nameColor || '';
  const badge = member?.badge ?? msg.badge ?? '';
  const role = member?.role || msg.role;
  const plan = member?.plan || msg.plan;
  const level = member?.level;
  const isVip = plan === 'premium' || plan === 'pro';
  const avatarFrame = isVip ? member?.avatarFrame : undefined;
  const sticker = msg.msgType === 'sticker' ? getStickerById(msg.stickerId) : null;
  const isStickerOnly = Boolean(sticker && !msg.text);
  const mentionsMe = useMemo(() => {
    if (!msg.text || isMine) return false;
    const tokens = (msg.text.match(/@[a-zA-Z0-9._-]+/g) || []).map((t) => t.slice(1).toLowerCase());
    if (tokens.includes('everyone')) return true;
    return Boolean(myUsername && tokens.includes(myUsername.trim().toLowerCase()));
  }, [msg.text, isMine, myUsername]);

  // Swipe-to-reply & long-press touch state
  const startXRef = useRef<number | null>(null);
  const startYRef = useRef<number | null>(null);
  const swipingRef = useRef(false);
  const longPressedRef = useRef(false);
  const [swipeX, setSwipeX] = useState(0);
  const pressTimerRef = useRef<number | null>(null);

  const handleTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    startXRef.current = t.clientX;
    startYRef.current = t.clientY;
    swipingRef.current = false;
    longPressedRef.current = false;
    pressTimerRef.current = window.setTimeout(() => {
      if (!swipingRef.current) {
        longPressedRef.current = true;
        onOpenActions(msg);
      }
    }, 460);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (startXRef.current === null || startYRef.current === null) return;
    const t = e.touches[0];
    const dx = t.clientX - startXRef.current;
    const dy = t.clientY - startYRef.current;
    if (Math.abs(dy) > 12 || Math.abs(dx) > 10) {
      if (pressTimerRef.current) {
        window.clearTimeout(pressTimerRef.current);
        pressTimerRef.current = null;
      }
    }
    if (Math.abs(dx) > Math.abs(dy) * 1.4 && Math.abs(dx) > 10) {
      swipingRef.current = true;
      const clamped = Math.max(-72, Math.min(72, dx));
      setSwipeX(ar ? Math.min(72, Math.max(0, clamped)) : Math.max(-72, Math.min(0, clamped)));
    }
  };

  const handleTouchEnd = () => {
    if (pressTimerRef.current) {
      window.clearTimeout(pressTimerRef.current);
      pressTimerRef.current = null;
    }
    if (Math.abs(swipeX) >= 48) {
      onReply(msg);
    }
    setSwipeX(0);
    startXRef.current = null;
    startYRef.current = null;
    swipingRef.current = false;
  };

  const radiusClass = isMine
    ? `${isFirstInGroup ? 'rounded-t-2xl' : 'rounded-t-lg'} ${isLastInGroup ? 'rounded-s-2xl rounded-ee-sm' : 'rounded-s-2xl rounded-e-lg'}`
    : `${isFirstInGroup ? 'rounded-t-2xl' : 'rounded-t-lg'} ${isLastInGroup ? 'rounded-e-2xl rounded-es-sm' : 'rounded-e-2xl rounded-s-lg'}`;

  return (
    <div
      id={`chat-msg-${msg.id}`}
      className={`group relative flex items-end gap-2 px-2.5 sm:px-4 ${
        isFirstInGroup ? 'mt-2.5' : 'mt-0.5'
      } ${isMine ? 'flex-row-reverse' : 'flex-row'} ${
        isHighlighted ? 'rounded-2xl bg-[#14C8A5]/15 py-1 transition-colors duration-500' : ''
      }`}
    >
      {/* Swipe reply arrow hint */}
      {Math.abs(swipeX) > 12 && (
        <span
          className={`pointer-events-none absolute top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-[#14C8A5]/20 text-[#14C8A5] ${
            ar ? 'start-2' : 'end-2'
          }`}
          style={{ opacity: Math.min(1, Math.abs(swipeX) / 48) }}
        >
          <Reply className="h-4 w-4" />
        </span>
      )}

      {/* Avatar column (only in group chat for incoming messages) */}
      {isGroupChat && !isMine && (
        <div className="w-8 shrink-0">
          {isLastInGroup && (
            <button
              type="button"
              onClick={() => onOpenMember(msg.uid)}
              className="block rounded-full focus:outline-none focus:ring-2 focus:ring-[#14C8A5]"
              title={shownName}
            >
              <UserAvatar
                name={shownName}
                avatarUrl={avatarUrl}
                avatarFrame={avatarFrame}
                sizeClass="h-8 w-8 text-[11px]"
                className={
                  role === 'admin'
                    ? 'ring-2 ring-rose-500/70'
                    : isVip
                    ? 'ring-2 ring-[#F5B731]/75'
                    : 'ring-1 ring-slate-300/60 dark:ring-white/10'
                }
              />
            </button>
          )}
        </div>
      )}

      {/* Bubble + reactions column */}
      <div
        className={`flex max-w-[84%] min-w-0 flex-col sm:max-w-[70%] ${
          isMine ? 'items-end' : 'items-start'
        }`}
        style={{
          transform: swipeX ? `translateX(${swipeX}px)` : undefined,
          transition: swipeX ? 'none' : 'transform 180ms ease-out',
        }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
      >
        <div className="relative flex items-center gap-1">
          {/* Desktop hover quick actions */}
          <div
            className={`hidden shrink-0 items-center gap-0.5 rounded-full border border-slate-200 bg-white/95 px-1 py-0.5 shadow-sm backdrop-blur transition-opacity group-hover:opacity-100 dark:border-white/10 dark:bg-[#141D2B]/95 lg:flex lg:opacity-0 ${
              isMine ? 'order-first' : 'order-last'
            }`}
          >
            <button
              type="button"
              onClick={() => onReply(msg)}
              title={ar ? 'رد' : 'Reply'}
              className="rounded-full p-1 text-slate-500 hover:bg-slate-100 hover:text-[#14C8A5] dark:text-slate-300 dark:hover:bg-white/10"
            >
              <Reply className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onOpenActions(msg)}
              title={ar ? 'تفاعل وخيارات' : 'React & actions'}
              className="rounded-full p-1 text-slate-500 hover:bg-slate-100 hover:text-[#F5B731] dark:text-slate-300 dark:hover:bg-white/10"
            >
              <SmilePlus className="h-3.5 w-3.5" />
            </button>
            {canDelete && onQuickDelete && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onQuickDelete(msg);
                }}
                title={ar ? 'حذف الرسالة' : 'Delete message'}
                className="rounded-full p-1 text-slate-500 hover:bg-rose-500/15 hover:text-rose-500 dark:text-slate-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenActions(msg)}
              title={ar ? 'المزيد' : 'More'}
              className="rounded-full p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <MoreHorizontal className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Main Bubble */}
          <div
            onClick={() => {
              if (longPressedRef.current) {
                longPressedRef.current = false;
                return;
              }
              const sel = typeof window !== 'undefined' ? window.getSelection()?.toString() : '';
              if (sel) return;
              onOpenActions(msg);
            }}
            className={`relative min-w-[74px] cursor-pointer select-text transition-shadow ${
              isStickerOnly
                ? 'bg-transparent p-1'
                : `${radiusClass} px-3 py-2 shadow-sm ${
                    isMine
                      ? 'border border-[#14C8A5]/35 bg-gradient-to-br from-[#14C8A5]/22 to-[#0EA5E9]/16 text-slate-900 dark:from-[#0F3F3B] dark:to-[#0C2D38] dark:text-white'
                      : mentionsMe
                      ? 'border border-[#F5B731]/65 bg-amber-50/95 text-slate-900 ring-1 ring-[#F5B731]/30 dark:border-[#F5B731]/55 dark:bg-[#221D11] dark:text-slate-100'
                      : 'border border-slate-200/90 bg-white text-slate-900 dark:border-white/[0.08] dark:bg-[#131C2B] dark:text-slate-100'
                  }`
            }`}
          >
            {/* Sender Name & Rank Badges (Group chat incoming first msg) */}
            {isGroupChat && !isMine && isFirstInGroup && !isStickerOnly && (
              <div className="mb-1 flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenMember(msg.uid);
                  }}
                  className="inline-flex items-center gap-1 text-start hover:underline"
                >
                  <span
                    className={`text-xs font-extrabold leading-tight ${getNameTextClass(nameColor)}`}
                    style={getNameTextStyle(nameColor)}
                  >
                    {shownName}
                  </span>
                  <ProfileBadgeIcon badge={badge} className="h-3 w-3 shrink-0" />
                </button>
                {role === 'admin' && (
                  <span className="inline-flex items-center gap-0.5 rounded bg-rose-500/15 px-1.5 py-0.5 text-[9px] font-extrabold text-rose-500 dark:text-rose-300">
                    <Shield className="h-2.5 w-2.5" />
                    ADMIN
                  </span>
                )}
                {role !== 'admin' && isVip && (
                  <span className="inline-flex items-center gap-0.5 rounded bg-[#F5B731]/20 px-1.5 py-0.5 text-[9px] font-extrabold text-amber-600 dark:text-[#FFD166]">
                    <Crown className="h-2.5 w-2.5" />
                    {plan === 'pro' ? 'PRO' : 'VIP'}
                  </span>
                )}
                {level && (
                  <span className="rounded bg-slate-200/80 px-1 py-0.5 font-mono text-[9px] font-bold text-slate-600 dark:bg-white/[0.08] dark:text-slate-300">
                    Lv {level}
                  </span>
                )}
              </div>
            )}

            {/* Forwarded header */}
            {msg.forwardedFrom && !isStickerOnly && (
              <div className="mb-1 flex items-center gap-1 text-[10px] font-semibold italic text-[#0D9488] dark:text-[#45E6C6]">
                <Forward className="h-3 w-3" />
                <span>
                  {ar ? 'مُعاد توجيهها من' : 'Forwarded from'} {msg.forwardedFrom}
                </span>
              </div>
            )}

            {/* Reply quote preview */}
            {msg.replyToId && !isStickerOnly && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (msg.replyToId) onJumpToMsg(msg.replyToId);
                }}
                className="mb-1.5 flex w-full flex-col items-start rounded-lg border-s-[3px] border-[#14C8A5] bg-black/[0.05] px-2 py-1 text-start transition-colors hover:bg-black/10 dark:bg-white/[0.06] dark:hover:bg-white/10"
              >
                <span className="truncate text-[10px] font-extrabold text-[#0D9488] dark:text-[#45E6C6]">
                  {msg.replyToName || 'Member'}
                </span>
                <span className="line-clamp-1 text-[11px] opacity-75">
                  {msg.replyToText || (ar ? 'رسالة' : 'Message')}
                </span>
              </button>
            )}

            {/* Sticker Card */}
            {sticker && (
              <div
                className={`flex h-28 w-28 flex-col items-center justify-center rounded-2xl bg-gradient-to-br ${sticker.bg} border border-white/15 shadow-lg`}
              >
                <span className="text-5xl leading-none drop-shadow">{sticker.emoji}</span>
                <span className={`mt-1.5 font-display text-xs font-extrabold tracking-wide ${sticker.accent}`}>
                  {ar ? sticker.labelAr : sticker.labelEn}
                </span>
              </div>
            )}

            {/* Image attachment */}
            {msg.msgType === 'image' && msg.mediaUrl && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (msg.mediaUrl) onPreviewImage(msg.mediaUrl);
                }}
                className="mb-1 block overflow-hidden rounded-xl"
              >
                <img
                  src={msg.mediaUrl}
                  alt="attachment"
                  loading="lazy"
                  decoding="async"
                  className="max-h-64 max-w-[235px] rounded-xl object-cover sm:max-w-[300px]"
                />
              </button>
            )}

            {/* Voice message */}
            {msg.msgType === 'voice' && msg.mediaUrl && (
              <VoicePlayer
                msgId={msg.id}
                url={msg.mediaUrl}
                duration={msg.audioDuration}
                isMine={isMine}
                lang={lang}
              />
            )}

            {/* Text body */}
            {msg.text && !sticker && (
              <p className="whitespace-pre-wrap break-words text-[13.5px] leading-[1.45] sm:text-sm">
                {renderRichText(msg.text, lang, onMentionClick, myUsername)}
              </p>
            )}

            {/* Timestamp + Edited + Pinned + Read Receipts + Mobile Quick Menu Trigger */}
            <div
              className={`mt-1 flex items-center justify-end gap-1.5 text-[10px] leading-none ${
                isStickerOnly
                  ? 'rounded-full bg-black/45 px-2 py-0.5 text-white'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {msg.pinned && <Pin className="h-2.5 w-2.5 text-[#F5B731]" />}
              {msg.edited && (
                <span className="italic opacity-80">{ar ? 'معدّلة' : 'edited'}</span>
              )}
              <span className="tabular-nums">{formatChatTime(msg.createdAt, lang)}</span>
              {isMine && (
                <span className="inline-flex items-center">
                  {msg.pending ? (
                    <Clock className="h-3 w-3 opacity-60" />
                  ) : isGroupChat ? (
                    <CheckCheck className="h-3.5 w-3.5 text-[#14C8A5]" />
                  ) : msg.read ? (
                    <CheckCheck className="h-3.5 w-3.5 text-[#14C8A5]" />
                  ) : (
                    <Check className="h-3.5 w-3.5 opacity-60" />
                  )}
                </span>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenActions(msg);
                }}
                aria-label={ar ? 'خيارات الرسالة' : 'Message options'}
                className="inline-flex h-4 w-4 items-center justify-center rounded opacity-70 hover:bg-black/10 hover:opacity-100 dark:hover:bg-white/10 lg:hidden"
              >
                <MoreHorizontal className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Emoji Reactions Strip */}
        {reactions.length > 0 && (
          <div className={`mt-1 flex flex-wrap gap-1 ${isMine ? 'justify-end' : 'justify-start'}`}>
            {reactions.map((r) => (
              <button
                key={r.emoji}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleReaction(msg.id, r.emoji);
                }}
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold transition-transform active:scale-95 ${
                  r.mine
                    ? 'border-[#14C8A5]/60 bg-[#14C8A5]/20 text-[#0D9488] dark:text-[#45E6C6]'
                    : 'border-slate-200 bg-white/90 text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-[#141D2B] dark:text-slate-200'
                }`}
              >
                <span>{r.emoji}</span>
                <span className="font-mono text-[10px] tabular-nums">{r.count}</span>
              </button>
            ))}
          </div>
        )}

        <span className="hidden">{myUid && ''}</span>
      </div>
    </div>
  );
});
