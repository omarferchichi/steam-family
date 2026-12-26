import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  AtSign,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Flag,
  Forward,
  Loader2,
  MessageSquare,
  MoreVertical,
  Pencil,
  Pin,
  PinOff,
  Reply,
  Search,
  Shield,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import {
  CHAT_REACTION_EMOJIS,
  type AuthUser,
  type ChatModerationConfig,
  type ChatPresence,
  type ChatReaction,
  type ChatReactionEmoji,
  type ChatReport,
  type ChatSanction,
  type DirectThread,
  type DirectThreadMessage,
  type GroupMessage,
  type Lang,
} from '../types/steamdrop';
import {
  TELEGRAM_GROUP_URL,
  TELEGRAM_HANDLE,
  TELEGRAM_URL,
} from '../lib/api';
import { isOwnerEmail } from '../lib/firebase';
import {
  DEFAULT_CHAT_MODERATION_CONFIG,
  deleteDirectMessage,
  deleteGroupMsg,
  editDirectMessage,
  editGroupMessage,
  ensureDirectThread,
  findRichChatMemberByName,
  getDirectThreadId,
  liftChatSanction,
  loadOlderDirectMessages,
  loadOlderGroupMessages,
  loadRichChatMemberById,
  loadRichChatMembersMap,
  markDirectThreadRead,
  saveChatModeration,
  sendDirectMessage,
  sendRichGroupMessage,
  setChatSanction,
  submitChatReport,
  subscribeAllChatSanctions,
  subscribeChatModeration,
  subscribeChatPresence,
  subscribeChatReports,
  subscribeDirectMessages,
  subscribeDirectReactions,
  subscribeGroupChatWindow,
  subscribeGroupReactions,
  subscribeMyChatSanction,
  subscribeMyDirectThreads,
  toggleDirectReaction,
  toggleGroupReaction,
  togglePinGroupMessage,
  writeChatPresence,
  deleteChatReport,
  resolveChatReport,
  type RichChatMember,
} from '../lib/chatService';
import {
  findSuspiciousLinks,
  formatCompactListTime,
  formatDateSeparator,
  getDateDayKey,
  getGroupLastReadMs,
  getMsgPreview,
  setGroupLastReadMs,
} from '../lib/chatUtils';
import { UserAvatar, getNameTextClass, getNameTextStyle } from '../lib/nameStyles';
import { ChatBubble, type UnifiedChatMsg } from '../components/chat/ChatBubble';
import { ChatComposer } from '../components/chat/ChatComposer';
import { MemberCardModal } from '../components/chat/MemberCardModal';
import { ModerationSheet } from '../components/chat/ModerationSheet';

interface MessagesPageProps {
  user: AuthUser;
  lang?: Lang;
  initialRecipient?: string;
  initialRecipientUid?: string | null;
  defaultTab?: 'group' | 'direct';
  mentionAdminOnOpen?: boolean;
  onMentionAdminConsumed?: () => void;
  onTabReset?: () => void;
  onBack?: () => void;
  onOpenProfile?: (userId: string) => void;
  onUnreadCountChange?: (count: number) => void;
}

const ONLINE_WINDOW_MS = 2 * 60_000;
const GROUP_WINDOW_MS = 5 * 60_000;

export function MessagesPage({
  user,
  lang = 'en',
  initialRecipient,
  initialRecipientUid,
  defaultTab = 'group',
  mentionAdminOnOpen = false,
  onMentionAdminConsumed,
  onTabReset,
  onBack,
  onOpenProfile,
  onUnreadCountChange,
}: MessagesPageProps) {
  const ar = lang === 'ar';
  const isAdmin = isOwnerEmail(user.email);

  // Navigation: start on Conversations Home ('list') unless jumping straight to a DM
  const [mobileView, setMobileView] = useState<'list' | 'room'>(
    defaultTab === 'direct' ? 'room' : 'list'
  );
  const [activeRoom, setActiveRoom] = useState<string>(''); // '' | 'group' | directThreadId
  const [listFilter, setListFilter] = useState('');
  const [newDmOpen, setNewDmOpen] = useState(false);

  // Members directory cache
  const [membersMap, setMembersMap] = useState<Map<string, RichChatMember>>(new Map());
  const membersList = useMemo(() => Array.from(membersMap.values()), [membersMap]);

  // Group Chat state
  const [liveGroupMsgs, setLiveGroupMsgs] = useState<GroupMessage[]>([]);
  const [olderGroupMsgs, setOlderGroupMsgs] = useState<GroupMessage[]>([]);
  const [groupOldestDoc, setGroupOldestDoc] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [groupHasMore, setGroupHasMore] = useState(false);
  const [groupLoading, setGroupLoading] = useState(true);
  const [groupReactions, setGroupReactions] = useState<ChatReaction[]>([]);
  const [groupLastReadMs, setGroupLastReadMsState] = useState<number>(() => getGroupLastReadMs());

  // Direct Threads & active DM state
  const [directThreads, setDirectThreads] = useState<DirectThread[]>([]);
  const [pendingThread, setPendingThread] = useState<DirectThread | null>(null);
  const [liveDmMsgs, setLiveDmMsgs] = useState<DirectThreadMessage[]>([]);
  const [olderDmMsgs, setOlderDmMsgs] = useState<DirectThreadMessage[]>([]);
  const [dmOldestDoc, setDmOldestDoc] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [dmHasMore, setDmHasMore] = useState(false);
  const [dmReactions, setDmReactions] = useState<ChatReaction[]>([]);
  const [loadingOlder, setLoadingOlder] = useState(false);

  // Presence & Typing
  const [presenceList, setPresenceList] = useState<ChatPresence[]>([]);
  const lastTypingWriteRef = useRef(0);

  // Moderation & Sanctions
  const [modConfig, setModConfig] = useState<ChatModerationConfig>(DEFAULT_CHAT_MODERATION_CONFIG);
  const [mySanction, setMySanction] = useState<ChatSanction | null>(null);
  const [allSanctions, setAllSanctions] = useState<ChatSanction[]>([]);
  const [reports, setReports] = useState<ChatReport[]>([]);
  const [modOpen, setModOpen] = useState(false);
  const [slowUntilMs, setSlowUntilMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Interactive UI overlays
  const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState<UnifiedChatMsg | null>(null);
  const [editTarget, setEditTarget] = useState<UnifiedChatMsg | null>(null);
  const [actionMsg, setActionMsg] = useState<UnifiedChatMsg | null>(null);
  const [forwardMsg, setForwardMsg] = useState<UnifiedChatMsg | null>(null);
  const [reportTarget, setReportTarget] = useState<UnifiedChatMsg | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [memberCardUid, setMemberCardUid] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchIndex, setSearchIndex] = useState(0);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [externalMention, setExternalMention] = useState<{ username: string; nonce: number } | null>(null);
  const [toast, setToast] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);
  const [showScrollBtn, setShowScrollBtn] = useState(false);

  const feedRef = useRef<HTMLDivElement | null>(null);
  const nearBottomRef = useRef(true);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const showToast = useCallback((text: string, tone: 'ok' | 'err' = 'ok') => {
    setToast({ text, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3000);
  }, []);

  // Tick timer: 1s ONLY while slow-mode countdown or active typers exist, else every 30s for online status
  const hasActiveTyper = useMemo(
    () => presenceList.some((p) => p.uid !== user.id && p.roomId === activeRoom && p.typingUntilMs > nowMs),
    [presenceList, user.id, activeRoom, nowMs]
  );
  const needsFastTick = (activeRoom === 'group' && !isAdmin && slowUntilMs > nowMs) || hasActiveTyper;
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), needsFastTick ? 1000 : 30_000);
    return () => window.clearInterval(id);
  }, [needsFastTick]);

  // Close overflow menu on outside click
  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  // Load members directory once
  useEffect(() => {
    let active = true;
    void loadRichChatMembersMap().then((map) => {
      if (active) setMembersMap(map);
    });
    return () => {
      active = false;
    };
  }, []);

  // Subscribe to group chat, reactions, direct threads, presence, moderation & sanctions
  useEffect(() => {
    const unsubs: Array<() => void> = [];
    unsubs.push(
      subscribeGroupChatWindow(
        (items, oldest, hasMore) => {
          setLiveGroupMsgs(items);
          setGroupOldestDoc((prev) => prev || oldest);
          setGroupHasMore((prev) => (olderGroupMsgs.length === 0 ? hasMore : prev));
          setGroupLoading(false);
        },
        () => {
          setGroupLoading(false);
          showToast(
            ar ? 'تعذّر الاتصال بالدردشة الجماعية.' : 'Could not connect to group chat.',
            'err'
          );
        }
      )
    );
    unsubs.push(subscribeGroupReactions(setGroupReactions));
    unsubs.push(subscribeMyDirectThreads(user.id, setDirectThreads));
    unsubs.push(subscribeChatPresence(setPresenceList));
    unsubs.push(subscribeChatModeration(setModConfig));
    unsubs.push(subscribeMyChatSanction(user.id, setMySanction));
    if (isAdmin) {
      unsubs.push(subscribeAllChatSanctions(setAllSanctions));
      unsubs.push(subscribeChatReports(setReports));
    }
    return () => unsubs.forEach((u) => u());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id, isAdmin, ar]);

  // Presence heartbeat (every 45s while visible, never spamming)
  useEffect(() => {
    const roomTag = activeRoom || 'lobby';
    void writeChatPresence(user, roomTag, 0);
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void writeChatPresence(user, roomTag, 0);
      }
    }, 45_000);
    return () => window.clearInterval(interval);
  }, [user, activeRoom]);

  // Load single member into cache when opening member card if missing
  useEffect(() => {
    if (!memberCardUid || memberCardUid === user.id || membersMap.has(memberCardUid)) return;
    let active = true;
    void loadRichChatMemberById(memberCardUid).then((fetched) => {
      if (!active || !fetched) return;
      setMembersMap((prev) => {
        const next = new Map(prev);
        next.set(fetched.uid, fetched);
        return next;
      });
    });
    return () => {
      active = false;
    };
  }, [memberCardUid, membersMap, user.id]);

  // Open specific DM if navigated via "Message Publisher" or profile Message button
  useEffect(() => {
    if (defaultTab !== 'direct') return;
    if (!initialRecipientUid && !initialRecipient) {
      setMobileView('list');
      onTabReset?.();
      return;
    }
    let cancelled = false;
    const resolveAndOpen = async () => {
      try {
        let targetUid = initialRecipientUid && initialRecipientUid !== user.id ? initialRecipientUid : '';
        let targetName = (initialRecipient || '').trim();

        if (targetUid) {
          const cached = membersMap.get(targetUid) || (await loadRichChatMemberById(targetUid));
          if (cached) {
            targetName = cached.displayName || cached.username;
            setMembersMap((prev) => {
              const next = new Map(prev);
              next.set(cached.uid, cached);
              return next;
            });
          }
        } else if (targetName) {
          const localMatch = membersList.find(
            (m) =>
              m.uid !== user.id &&
              (m.username.toLowerCase() === targetName.toLowerCase() ||
                (m.displayName || '').toLowerCase() === targetName.toLowerCase())
          );
          if (localMatch) {
            targetUid = localMatch.uid;
            targetName = localMatch.displayName || localMatch.username;
          } else {
            const cloudMatch = await findRichChatMemberByName(targetName);
            if (cloudMatch && cloudMatch.uid !== user.id) {
              targetUid = cloudMatch.uid;
              targetName = cloudMatch.displayName || cloudMatch.username;
              setMembersMap((prev) => {
                const next = new Map(prev);
                next.set(cloudMatch.uid, cloudMatch);
                return next;
              });
            }
          }
        }

        if (cancelled) return;
        if (targetUid && targetUid !== user.id) {
          const thread = await ensureDirectThread(user, targetUid, targetName || 'Member');
          if (cancelled) return;
          setPendingThread(thread);
          setActiveRoom(thread.id);
          setMobileView('room');
        } else {
          setMobileView('list');
          showToast(
            ar ? 'تعذّر العثور على هذا العضو لبدء محادثة خاصة.' : 'Could not find member for direct chat.',
            'err'
          );
        }
      } catch (err) {
        if (!cancelled) {
          setMobileView('list');
          showToast(
            extractFriendlyErr(err, ar ? 'تعذّر فتح المحادثة الخاصة.' : 'Could not open DM.'),
            'err'
          );
        }
      } finally {
        if (!cancelled) onTabReset?.();
      }
    };
    void resolveAndOpen();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultTab, initialRecipientUid, initialRecipient, user.id]);

  // Subscribe to active DM room messages & reactions
  useEffect(() => {
    setOlderDmMsgs([]);
    setDmOldestDoc(null);
    setDmHasMore(false);
    setReplyTo(null);
    setEditTarget(null);
    setSearchOpen(false);
    setSearchQuery('');
    if (!activeRoom || activeRoom === 'group') {
      setLiveDmMsgs([]);
      setDmReactions([]);
      return;
    }
    const u1 = subscribeDirectMessages(activeRoom, (items, oldest, hasMore) => {
      setLiveDmMsgs(items);
      setDmOldestDoc((prev) => prev || oldest);
      setDmHasMore(hasMore);
    });
    const u2 = subscribeDirectReactions(activeRoom, setDmReactions);
    return () => {
      u1();
      u2();
    };
  }, [activeRoom]);

  const activeThread = useMemo(() => {
    if (!activeRoom || activeRoom === 'group') return null;
    return (
      directThreads.find((t) => t.id === activeRoom) ||
      (pendingThread?.id === activeRoom ? pendingThread : null)
    );
  }, [activeRoom, directThreads, pendingThread]);

  // Merge older + live messages deduplicated by id
  const mergedGroupMsgs = useMemo<UnifiedChatMsg[]>(() => {
    const map = new Map<string, UnifiedChatMsg>();
    for (const m of olderGroupMsgs) map.set(m.id, m);
    for (const m of liveGroupMsgs) map.set(m.id, m);
    return Array.from(map.values()).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }, [olderGroupMsgs, liveGroupMsgs]);

  const mergedDmMsgs = useMemo<UnifiedChatMsg[]>(() => {
    const map = new Map<string, UnifiedChatMsg>();
    for (const m of olderDmMsgs) map.set(m.id, m);
    for (const m of liveDmMsgs) map.set(m.id, m);
    return Array.from(map.values()).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }, [olderDmMsgs, liveDmMsgs]);

  const messages = !activeRoom ? [] : activeRoom === 'group' ? mergedGroupMsgs : mergedDmMsgs;
  const reactions = !activeRoom ? [] : activeRoom === 'group' ? groupReactions : dmReactions;

  // Group unread badge calculation + auto-mark read ONLY when group room is actively opened
  const isViewingGroupRoom =
    activeRoom === 'group' && (mobileView === 'room' || (typeof window !== 'undefined' && window.innerWidth >= 1024));

  useEffect(() => {
    if (isViewingGroupRoom && liveGroupMsgs.length > 0) {
      const latestMs = new Date(liveGroupMsgs[liveGroupMsgs.length - 1].createdAt).getTime();
      if (latestMs > groupLastReadMs) {
        setGroupLastReadMs(latestMs);
        setGroupLastReadMsState(latestMs);
      }
    }
  }, [isViewingGroupRoom, liveGroupMsgs, groupLastReadMs]);

  const groupUnreadCount = useMemo(() => {
    if (isViewingGroupRoom) return 0;
    return liveGroupMsgs.filter(
      (m) => m.uid !== user.id && new Date(m.createdAt).getTime() > groupLastReadMs
    ).length;
  }, [liveGroupMsgs, groupLastReadMs, user.id, isViewingGroupRoom]);

  const totalDirectUnread = useMemo(
    () =>
      directThreads.reduce((acc, t) => {
        const myUnread = t.participantA === user.id ? t.unreadA : t.unreadB;
        return acc + myUnread;
      }, 0),
    [directThreads, user.id]
  );

  useEffect(() => {
    onUnreadCountChange?.(groupUnreadCount + totalDirectUnread);
  }, [groupUnreadCount, totalDirectUnread, onUnreadCountChange]);

  // Mark active DM thread read automatically
  useEffect(() => {
    const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 1024;
    if (!activeThread || (mobileView !== 'room' && !isDesktop)) return;
    const hasUnread =
      (activeThread.participantA === user.id ? activeThread.unreadA : activeThread.unreadB) > 0 ||
      liveDmMsgs.some((m) => m.uid !== user.id && !m.read);
    if (hasUnread) {
      void markDirectThreadRead(activeThread, user.id, liveDmMsgs);
    }
  }, [activeThread, liveDmMsgs, user.id, mobileView]);

  // Online users & typing indicator
  const onlineUids = useMemo(() => {
    const set = new Set<string>([user.id]);
    for (const p of presenceList) {
      const seenMs = new Date(p.lastSeenAt).getTime();
      if (Number.isFinite(seenMs) && nowMs - seenMs <= ONLINE_WINDOW_MS) {
        set.add(p.uid);
      }
    }
    return set;
  }, [presenceList, nowMs, user.id]);

  const typingNames = useMemo(() => {
    return presenceList
      .filter(
        (p) =>
          p.uid !== user.id &&
          p.roomId === activeRoom &&
          p.typingUntilMs > nowMs
      )
      .map((p) => p.displayName || p.username);
  }, [presenceList, activeRoom, nowMs, user.id]);

  // Reactions lookup map: msgId -> grouped emoji pills
  const reactionsByMsg = useMemo(() => {
    const map = new Map<string, Map<ChatReactionEmoji, { count: number; mine: boolean }>>();
    for (const r of reactions) {
      let inner = map.get(r.msgId);
      if (!inner) {
        inner = new Map();
        map.set(r.msgId, inner);
      }
      const cur = inner.get(r.emoji) || { count: 0, mine: false };
      cur.count += 1;
      if (r.uid === user.id) cur.mine = true;
      inner.set(r.emoji, cur);
    }
    const out = new Map<string, Array<{ emoji: ChatReactionEmoji; count: number; mine: boolean }>>();
    for (const [msgId, inner] of map.entries()) {
      out.set(
        msgId,
        Array.from(inner.entries()).map(([emoji, info]) => ({ emoji, ...info }))
      );
    }
    return out;
  }, [reactions, user.id]);

  const myReactionForMsg = useCallback(
    (msgId: string): ChatReactionEmoji | null => {
      const found = reactions.find((r) => r.msgId === msgId && r.uid === user.id);
      return found ? found.emoji : null;
    },
    [reactions, user.id]
  );

  // Latest pinned message (Group chat)
  const pinnedMsgs = useMemo(
    () => (activeRoom === 'group' ? mergedGroupMsgs.filter((m) => m.pinned) : []),
    [activeRoom, mergedGroupMsgs]
  );
  const latestPinned = pinnedMsgs.length > 0 ? pinnedMsgs[pinnedMsgs.length - 1] : null;

  // Search matches
  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [] as string[];
    return messages
      .filter((m) => m.text.toLowerCase().includes(q) || m.username.toLowerCase().includes(q))
      .map((m) => m.id);
  }, [messages, searchQuery]);

  // Auto-scroll on new messages if user is near bottom
  const scrollToBottom = useCallback((smooth = true) => {
    const el = feedRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  }, []);

  useEffect(() => {
    if (nearBottomRef.current) {
      scrollToBottom(messages.length > 5);
    }
  }, [messages.length, activeRoom, scrollToBottom]);

  const jumpToMsg = useCallback((msgId: string) => {
    const node = document.getElementById(`chat-msg-${msgId}`);
    if (node) {
      node.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedId(msgId);
      window.setTimeout(() => setHighlightedId((prev) => (prev === msgId ? null : prev)), 1800);
    }
  }, []);

  const handleLoadOlder = async () => {
    const el = feedRef.current;
    if (loadingOlder || !el) return;
    const prevHeight = el.scrollHeight;
    setLoadingOlder(true);
    try {
      if (activeRoom === 'group' && groupOldestDoc && groupHasMore) {
        const res = await loadOlderGroupMessages(groupOldestDoc);
        setOlderGroupMsgs((prev) => [...res.items, ...prev]);
        setGroupOldestDoc(res.oldest);
        setGroupHasMore(res.hasMore);
      } else if (activeRoom !== 'group' && dmOldestDoc && dmHasMore) {
        const res = await loadOlderDirectMessages(activeRoom, dmOldestDoc);
        setOlderDmMsgs((prev) => [...res.items, ...prev]);
        setDmOldestDoc(res.oldest);
        setDmHasMore(res.hasMore);
      }
      requestAnimationFrame(() => {
        el.scrollTop = el.scrollHeight - prevHeight;
      });
    } catch {
      showToast(ar ? 'تعذّر تحميل الرسائل الأقدم.' : 'Could not load older messages.', 'err');
    } finally {
      setLoadingOlder(false);
    }
  };

  const handleFeedScroll = () => {
    const el = feedRef.current;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    nearBottomRef.current = distFromBottom < 120;
    setShowScrollBtn(distFromBottom > 260);
    if (el.scrollTop < 48 && (activeRoom === 'group' ? groupHasMore : dmHasMore)) {
      void handleLoadOlder();
    }
  };

  // Typing throttled emit (max once every 3s)
  const emitTyping = useCallback(() => {
    const now = Date.now();
    if (now - lastTypingWriteRef.current < 3000) return;
    lastTypingWriteRef.current = now;
    void writeChatPresence(user, activeRoom, now + 4500);
  }, [user, activeRoom]);

  // Slow mode enforcement
  const slowModeRemaining =
    activeRoom === 'group' && !isAdmin
      ? Math.max(0, Math.ceil((slowUntilMs - nowMs) / 1000))
      : 0;

  const markSlowSent = () => {
    if (activeRoom === 'group' && !isAdmin && modConfig.slowModeSeconds > 0) {
      setSlowUntilMs(Date.now() + modConfig.slowModeSeconds * 1000);
    }
    void writeChatPresence(user, activeRoom, 0);
  };

  const extractFriendlyErr = (err: unknown, fallback: string): string => {
    const raw = err instanceof Error ? err.message : String(err || '');
    if (!raw) return fallback;
    if (raw.startsWith('{')) {
      try {
        const parsed = JSON.parse(raw) as { error?: string };
        if (parsed.error?.toLowerCase().includes('permission')) {
          return ar
            ? 'لا توجد صلاحية لإتمام العملية (تأكد من تفعيل البريد أو إعدادات الإدارة).'
            : 'Permission denied. Please verify your email or chat permissions.';
        }
        return parsed.error || fallback;
      } catch {
        return fallback;
      }
    }
    return raw;
  };

  const canModifyGroup = activeRoom !== 'group' || isAdmin || modConfig.chatEnabled;

  // Send handlers
  const handleSendText = async (cleaned: string) => {
    if (!canModifyGroup) {
      showToast(ar ? 'الدردشة الجماعية مغلقة مؤقتاً.' : 'Group chat is paused.', 'err');
      return;
    }
    // Suspicious link filter (Group chat, non-admins)
    if (activeRoom === 'group' && modConfig.blockSuspiciousLinks && !isAdmin) {
      const bad = findSuspiciousLinks(cleaned);
      if (bad.length > 0) {
        showToast(
          ar ? 'تم حظر الرابط لأنه قد يكون مشبوهاً أو ضاراً.' : 'Blocked a suspicious link.',
          'err'
        );
        return;
      }
    }
    const maxLen = activeRoom === 'group' && !isAdmin ? modConfig.maxMessageLength || 1200 : 1200;
    const bounded = cleaned.slice(0, maxLen);

    setSending(true);
    try {
      if (editTarget) {
        if (activeRoom === 'group') {
          await editGroupMessage(editTarget.id, bounded);
          setOlderGroupMsgs((prev) =>
            prev.map((m) => (m.id === editTarget.id ? { ...m, text: bounded, edited: true } : m))
          );
        } else {
          await editDirectMessage(activeRoom, editTarget.id, bounded);
          setOlderDmMsgs((prev) =>
            prev.map((m) => (m.id === editTarget.id ? { ...m, text: bounded, edited: true } : m))
          );
        }
        setEditTarget(null);
        showToast(ar ? 'تم تعديل الرسالة.' : 'Message edited.');
        return;
      }
      const replyMeta = replyTo
        ? {
            replyToId: replyTo.id,
            replyToName: (replyTo.displayName || replyTo.username).slice(0, 32),
            replyToText: getMsgPreview(replyTo.text, replyTo.msgType, lang).slice(0, 120),
          }
        : {};
      if (activeRoom === 'group') {
        await sendRichGroupMessage(user, { msgType: 'text', text: bounded, ...replyMeta });
      } else if (activeThread) {
        await sendDirectMessage(activeThread, user, { msgType: 'text', text: bounded, ...replyMeta });
      }
      setReplyTo(null);
      markSlowSent();
      nearBottomRef.current = true;
      window.setTimeout(() => scrollToBottom(true), 40);
    } catch (err) {
      showToast(extractFriendlyErr(err, ar ? 'فشل الإرسال.' : 'Send failed.'), 'err');
    } finally {
      setSending(false);
    }
  };

  const handleSendImage = async (dataUrl: string, caption: string) => {
    if (!canModifyGroup || (activeRoom === 'group' && !isAdmin && !modConfig.allowImages)) {
      showToast(ar ? 'إرسال الصور معطّل حالياً في المجموعة.' : 'Images are currently disabled in group chat.', 'err');
      return;
    }
    setSending(true);
    try {
      const replyMeta = replyTo
        ? {
            replyToId: replyTo.id,
            replyToName: (replyTo.displayName || replyTo.username).slice(0, 32),
            replyToText: getMsgPreview(replyTo.text, replyTo.msgType, lang).slice(0, 120),
          }
        : {};
      if (activeRoom === 'group') {
        await sendRichGroupMessage(user, { msgType: 'image', text: caption, mediaUrl: dataUrl, ...replyMeta });
      } else if (activeThread) {
        await sendDirectMessage(activeThread, user, { msgType: 'image', text: caption, mediaUrl: dataUrl, ...replyMeta });
      }
      setReplyTo(null);
      markSlowSent();
      nearBottomRef.current = true;
      window.setTimeout(() => scrollToBottom(true), 60);
    } catch (err) {
      showToast(extractFriendlyErr(err, ar ? 'فشل إرسال الصورة.' : 'Image send failed.'), 'err');
    } finally {
      setSending(false);
    }
  };

  const handleSendVoice = async (dataUrl: string, durationSec: number) => {
    if (!canModifyGroup || (activeRoom === 'group' && !isAdmin && !modConfig.allowVoice)) {
      showToast(ar ? 'الرسائل الصوتية معطّلة حالياً في المجموعة.' : 'Voice notes are currently disabled in group chat.', 'err');
      return;
    }
    setSending(true);
    try {
      const replyMeta = replyTo
        ? {
            replyToId: replyTo.id,
            replyToName: (replyTo.displayName || replyTo.username).slice(0, 32),
            replyToText: getMsgPreview(replyTo.text, replyTo.msgType, lang).slice(0, 120),
          }
        : {};
      if (activeRoom === 'group') {
        await sendRichGroupMessage(user, {
          msgType: 'voice',
          text: '',
          mediaUrl: dataUrl,
          audioDuration: durationSec,
          ...replyMeta,
        });
      } else if (activeThread) {
        await sendDirectMessage(activeThread, user, {
          msgType: 'voice',
          text: '',
          mediaUrl: dataUrl,
          audioDuration: durationSec,
          ...replyMeta,
        });
      }
      setReplyTo(null);
      markSlowSent();
      nearBottomRef.current = true;
      window.setTimeout(() => scrollToBottom(true), 60);
    } catch (err) {
      showToast(extractFriendlyErr(err, ar ? 'فشل إرسال الصوت.' : 'Voice send failed.'), 'err');
    } finally {
      setSending(false);
    }
  };

  const handleSendSticker = async (stickerId: string) => {
    if (!canModifyGroup || (activeRoom === 'group' && !isAdmin && !modConfig.allowStickers)) {
      showToast(ar ? 'الملصقات معطّلة حالياً في المجموعة.' : 'Stickers are currently disabled in group chat.', 'err');
      return;
    }
    setSending(true);
    try {
      const replyMeta = replyTo
        ? {
            replyToId: replyTo.id,
            replyToName: (replyTo.displayName || replyTo.username).slice(0, 32),
            replyToText: getMsgPreview(replyTo.text, replyTo.msgType, lang).slice(0, 120),
          }
        : {};
      if (activeRoom === 'group') {
        await sendRichGroupMessage(user, { msgType: 'sticker', text: '', stickerId, ...replyMeta });
      } else if (activeThread) {
        await sendDirectMessage(activeThread, user, { msgType: 'sticker', text: '', stickerId, ...replyMeta });
      }
      setReplyTo(null);
      markSlowSent();
      nearBottomRef.current = true;
      window.setTimeout(() => scrollToBottom(true), 60);
    } catch (err) {
      showToast(extractFriendlyErr(err, ar ? 'فشل إرسال الملصق.' : 'Sticker send failed.'), 'err');
    } finally {
      setSending(false);
    }
  };

  const handleDeleteMsg = useCallback(async (target: UnifiedChatMsg) => {
    const allowed =
      activeRoom === 'group'
        ? isAdmin || (target.uid === user.id && modConfig.allowMemberDelete)
        : target.uid === user.id;
    if (!allowed) {
      showToast(ar ? 'حذف الرسائل غير مسموح حالياً.' : 'Deleting messages is disabled.', 'err');
      return;
    }
    try {
      if (activeRoom === 'group') {
        await deleteGroupMsg(target.id);
        setLiveGroupMsgs((prev) => prev.filter((m) => m.id !== target.id));
        setOlderGroupMsgs((prev) => prev.filter((m) => m.id !== target.id));
      } else {
        await deleteDirectMessage(activeRoom, target.id);
        setLiveDmMsgs((prev) => prev.filter((m) => m.id !== target.id));
        setOlderDmMsgs((prev) => prev.filter((m) => m.id !== target.id));
      }
      setEditTarget((prev) => (prev?.id === target.id ? null : prev));
      setReplyTo((prev) => (prev?.id === target.id ? null : prev));
      showToast(ar ? 'تم حذف الرسالة.' : 'Message deleted.');
    } catch (err) {
      showToast(extractFriendlyErr(err, ar ? 'تعذّر حذف الرسالة.' : 'Delete failed.'), 'err');
    }
  }, [activeRoom, isAdmin, user.id, modConfig.allowMemberDelete, ar, showToast]);

  const handleToggleReaction = useCallback(async (msgId: string, emoji: ChatReactionEmoji) => {
    try {
      const current = myReactionForMsg(msgId);
      if (activeRoom === 'group') {
        await toggleGroupReaction(msgId, emoji, current);
      } else {
        await toggleDirectReaction(activeRoom, msgId, emoji, current);
      }
    } catch {
      showToast(ar ? 'تعذّر التفاعل.' : 'Reaction failed.', 'err');
    }
  }, [activeRoom, myReactionForMsg, ar, showToast]);

  const handleOpenMemberCard = useCallback((uid: string) => setMemberCardUid(uid), []);
  const handleReplyMsg = useCallback((m: UnifiedChatMsg) => {
    setEditTarget(null);
    setReplyTo(m);
  }, []);
  const handleOpenMsgActions = useCallback((m: UnifiedChatMsg) => setActionMsg(m), []);
  const handleQuickDeleteMsg = useCallback((m: UnifiedChatMsg) => {
    void handleDeleteMsg(m);
  }, [handleDeleteMsg]);
  const handleToggleReactionCb = useCallback((id: string, emoji: ChatReactionEmoji) => {
    void handleToggleReaction(id, emoji);
  }, [handleToggleReaction]);
  const handlePreviewImage = useCallback((url: string) => setLightboxUrl(url), []);
  const handleMentionClick = useCallback((uname: string) => {
    const unameLower = uname.toLowerCase();
    for (const m of membersMap.values()) {
      if (m.username.toLowerCase() === unameLower) {
        setMemberCardUid(m.uid);
        return;
      }
    }
    void findRichChatMemberByName(uname).then((remote) => {
      if (remote) {
        setMembersMap((prev) => {
          const next = new Map(prev);
          next.set(remote.uid, remote);
          return next;
        });
        setMemberCardUid(remote.uid);
      }
    });
  }, [membersMap]);

  const handleStartDm = async (member: RichChatMember) => {
    if (member.uid === user.id) return;
    setMemberCardUid(null);
    setNewDmOpen(false);
    try {
      setMembersMap((prev) => {
        if (prev.has(member.uid)) return prev;
        const next = new Map(prev);
        next.set(member.uid, member);
        return next;
      });
      const thread = await ensureDirectThread(user, member.uid, member.displayName || member.username);
      setPendingThread(thread);
      setActiveRoom(thread.id);
      setMobileView('room');
    } catch (err) {
      showToast(
        extractFriendlyErr(err, ar ? 'تعذّر فتح المحادثة الخاصة.' : 'Could not open DM.'),
        'err'
      );
    }
  };

  const handleForwardTo = async (targetRoomId: string) => {
    if (!forwardMsg) return;
    const fromName = (forwardMsg.displayName || forwardMsg.username || 'Member').slice(0, 40);
    const payload = {
      msgType: forwardMsg.msgType || 'text',
      text: forwardMsg.text,
      mediaUrl: forwardMsg.mediaUrl,
      audioDuration: forwardMsg.audioDuration,
      stickerId: forwardMsg.stickerId,
      forwardedFrom: fromName,
    };
    setForwardMsg(null);
    try {
      if (targetRoomId === 'group') {
        await sendRichGroupMessage(user, payload);
      } else {
        const th = directThreads.find((t) => t.id === targetRoomId);
        if (th) await sendDirectMessage(th, user, payload);
      }
      showToast(ar ? 'تمت إعادة التوجيه.' : 'Message forwarded.');
    } catch {
      showToast(ar ? 'تعذّرت إعادة التوجيه.' : 'Forward failed.', 'err');
    }
  };

  const getOtherMemberForThread = (t: DirectThread): { uid: string; name: string; meta?: RichChatMember } => {
    const otherUid = t.participantA === user.id ? t.participantB : t.participantA;
    const fallbackName = t.participantA === user.id ? t.participantBName : t.participantAName;
    const meta = membersMap.get(otherUid);
    return {
      uid: otherUid,
      name: meta?.displayName || meta?.username || fallbackName || 'Member',
      meta,
    };
  };

  const activeOther = activeThread ? getOtherMemberForThread(activeThread) : null;
  const activeMemberForCard = memberCardUid
    ? membersMap.get(memberCardUid) ||
      (memberCardUid === user.id
        ? {
            uid: user.id,
            username: user.username,
            displayName: user.displayName,
            avatarUrl: user.avatarUrl,
            avatarFrame: user.avatarFrame,
            bannerUrl: user.bannerUrl,
            bannerStyle: user.bannerStyle,
            bio: user.bio,
            nameColor: user.nameColor,
            badge: user.badge,
            xp: user.xp,
            level: user.level,
            role: user.role,
            plan: user.plan,
          }
        : (() => {
            const msgMeta = [...liveGroupMsgs, ...olderGroupMsgs].find((m) => m.uid === memberCardUid);
            return {
              uid: memberCardUid,
              username: msgMeta?.username || 'Member',
              displayName: msgMeta?.displayName,
              nameColor: msgMeta?.nameColor,
              badge: msgMeta?.badge,
              xp: 0,
              level: 1,
              role: msgMeta?.role || ('user' as const),
              plan: msgMeta?.plan || ('free' as const),
            };
          })())
    : null;

  const allKnownMembers = useMemo(() => {
    const map = new Map<string, RichChatMember>(membersMap);
    for (const m of liveGroupMsgs) {
      if (m.uid && !map.has(m.uid)) {
        map.set(m.uid, {
          uid: m.uid,
          username: m.username,
          displayName: m.displayName,
          nameColor: m.nameColor,
          badge: m.badge,
          xp: 0,
          level: 1,
          role: m.role,
          plan: m.plan,
        });
      }
    }
    return Array.from(map.values());
  }, [membersMap, liveGroupMsgs]);

  const recentSpeakerUids = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (let i = liveGroupMsgs.length - 1; i >= 0; i--) {
      const uid = liveGroupMsgs[i].uid;
      if (uid && !seen.has(uid)) {
        seen.add(uid);
        out.push(uid);
      }
    }
    return out;
  }, [liveGroupMsgs]);

  const triggerExternalMention = useCallback((username: string) => {
    setExternalMention({ username, nonce: Date.now() });
  }, []);

  const mentionAdminDoneRef = useRef(false);
  useEffect(() => {
    if (!mentionAdminOnOpen) {
      mentionAdminDoneRef.current = false;
      return;
    }
    if (mentionAdminDoneRef.current) return;

    setActiveRoom('group');
    setMobileView('room');

    const adminFromMembers = allKnownMembers.find((m) => m.role === 'admin')?.username;
    const adminFromMsgs = [...liveGroupMsgs].reverse().find((m) => m.role === 'admin')?.username;
    const resolvedAdmin = (adminFromMembers || adminFromMsgs || '').trim();

    if (resolvedAdmin) {
      mentionAdminDoneRef.current = true;
      window.setTimeout(() => {
        triggerExternalMention(resolvedAdmin);
      }, 60);
      onMentionAdminConsumed?.();
      return;
    }

    const fallbackTimer = window.setTimeout(() => {
      if (mentionAdminDoneRef.current) return;
      mentionAdminDoneRef.current = true;
      triggerExternalMention(TELEGRAM_HANDLE.replace(/^@/, ''));
      onMentionAdminConsumed?.();
    }, 650);

    return () => window.clearTimeout(fallbackTimer);
  }, [mentionAdminOnOpen, allKnownMembers, liveGroupMsgs, triggerExternalMention, onMentionAdminConsumed]);

  const filteredMembersForNewDm = allKnownMembers.filter((m) => {
    if (m.uid === user.id) return false;
    const q = listFilter.trim().toLowerCase();
    if (!q) return true;
    return (
      m.username.toLowerCase().includes(q) ||
      (m.displayName || '').toLowerCase().includes(q)
    );
  });

  const filteredThreads = directThreads.filter((t) => {
    const q = listFilter.trim().toLowerCase();
    if (!q) return true;
    const other = getOtherMemberForThread(t);
    return other.name.toLowerCase().includes(q) || t.lastText.toLowerCase().includes(q);
  });

  const latestGroupPreview =
    liveGroupMsgs.length > 0
      ? getMsgPreview(
          liveGroupMsgs[liveGroupMsgs.length - 1].text,
          liveGroupMsgs[liveGroupMsgs.length - 1].msgType,
          lang
        )
      : ar
      ? 'ابدأ المحادثة مع الجميع'
      : 'Say hi to the community';
  const latestGroupTime =
    liveGroupMsgs.length > 0 ? liveGroupMsgs[liveGroupMsgs.length - 1].createdAt : '';

  return (
    <div className="fixed inset-0 z-50 flex h-dvh w-full items-center justify-center overflow-hidden bg-slate-100 text-slate-900 dark:bg-[#060B13] dark:text-slate-100 lg:p-4">
      <div className="relative flex h-full w-full overflow-hidden bg-white dark:bg-[#0A101D] lg:max-w-5xl lg:rounded-3xl lg:border lg:border-slate-200/90 lg:shadow-[0_24px_60px_-15px_rgba(0,0,0,0.45)] lg:dark:border-white/[0.09]">
      {/* Subtle Toast */}
      {toast && (
        <div
          className={`sd-pop-in fixed inset-x-4 top-16 z-[70] mx-auto w-fit max-w-sm rounded-full px-4 py-2 text-center text-xs font-extrabold shadow-xl ${
            toast.tone === 'err'
              ? 'bg-rose-500 text-white'
              : 'bg-[#14C8A5] text-[#051318]'
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* ---------------- LEFT / CONVERSATIONS HOME ---------------- */}
      <aside
        className={`flex h-full w-full flex-col border-e border-slate-200 bg-white dark:border-white/[0.08] dark:bg-[#0A101D] lg:w-[320px] lg:shrink-0 xl:w-[350px] ${
          mobileView === 'room' ? 'hidden lg:flex' : 'flex'
        }`}
      >
        {/* Conversations Header */}
        <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-3 dark:border-white/[0.08]">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onBack}
              aria-label={ar ? 'رجوع' : 'Back'}
              className="flex h-9 w-9 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/[0.06]"
            >
              <ArrowLeft className="h-5 w-5 rtl:rotate-180" />
            </button>
            <h1 className="font-display text-lg font-extrabold">
              {ar ? 'المحادثات' : 'Chats'}
            </h1>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setNewDmOpen((v) => !v)}
              title={ar ? 'محادثة خاصة جديدة' : 'New direct message'}
              className={`inline-flex h-8 items-center gap-1 rounded-xl px-2.5 text-xs font-bold transition-colors ${
                newDmOpen
                  ? 'bg-[#14C8A5] text-[#051318]'
                  : 'bg-[#14C8A5]/15 text-[#0D9488] dark:text-[#45E6C6]'
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              {ar ? 'جديد' : 'New'}
            </button>
          </div>
        </div>

        {/* Search Conversations / Members */}
        <div className="shrink-0 px-3 py-2">
          <div className="flex items-center gap-2 rounded-xl bg-slate-100 px-3 py-2 dark:bg-[#131C2B]">
            <Search className="h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={listFilter}
              onChange={(e) => setListFilter(e.target.value)}
              placeholder={
                newDmOpen
                  ? ar
                    ? 'ابحث عن عضو لبدء محادثة...'
                    : 'Search member to message...'
                  : ar
                  ? 'بحث في المحادثات...'
                  : 'Search chats...'
              }
              className="w-full bg-transparent text-xs outline-none placeholder:text-slate-400 dark:text-white"
            />
            {listFilter && (
              <button type="button" onClick={() => setListFilter('')} className="text-slate-400">
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Conversations / New DM List */}
        <div className="flex-1 overflow-y-auto px-2 pb-4">
          {newDmOpen ? (
            <div className="space-y-1">
              <p className="px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                {ar ? 'اختر عضواً للمراسلة الخاصة' : 'Pick a member for private chat'}
              </p>
              {filteredMembersForNewDm.map((m) => (
                <button
                  key={m.uid}
                  type="button"
                  onClick={() => void handleStartDm(m)}
                  className="flex w-full items-center gap-3 rounded-2xl px-2.5 py-2.5 text-start transition-colors hover:bg-slate-100 dark:hover:bg-white/[0.05]"
                >
                  <div className="relative">
                    <UserAvatar
                      name={m.displayName || m.username}
                      avatarUrl={m.avatarUrl}
                      avatarFrame={m.plan !== 'free' ? m.avatarFrame : undefined}
                      sizeClass="h-10 w-10 text-xs"
                    />
                    {onlineUids.has(m.uid) && (
                      <span className="absolute bottom-0 end-0 h-3 w-3 rounded-full bg-emerald-400 ring-2 ring-white dark:ring-[#0A101D]" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p
                      className={`truncate text-sm font-extrabold ${getNameTextClass(m.nameColor)}`}
                      style={getNameTextStyle(m.nameColor)}
                    >
                      {m.displayName || m.username}
                    </p>
                    <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                      @{m.username} · Lv {m.level}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <div className="space-y-1">
              {/* Pinned Community Group Row */}
              <button
                type="button"
                onClick={() => {
                  setActiveRoom('group');
                  setMobileView('room');
                }}
                className={`flex w-full items-center gap-3 rounded-2xl px-2.5 py-2.5 text-start transition-colors ${
                  activeRoom === 'group'
                    ? 'bg-[#14C8A5]/15 ring-1 ring-[#14C8A5]/30'
                    : 'hover:bg-slate-100 dark:hover:bg-white/[0.04]'
                }`}
              >
                <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#14C8A5] to-[#8B5CF6] text-white shadow">
                  <Users className="h-5 w-5" />
                  <span className="absolute bottom-0 end-0 h-3 w-3 rounded-full bg-emerald-400 ring-2 ring-white dark:ring-[#0A101D]" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-extrabold text-slate-900 dark:text-white">
                      {ar ? 'مجموعة Steam Family' : 'Steam Family Group'}
                    </p>
                    {latestGroupTime && (
                      <span className="shrink-0 text-[10px] text-slate-400">
                        {formatCompactListTime(latestGroupTime, lang)}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 flex items-center justify-between gap-2">
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {latestGroupPreview}
                    </p>
                    {groupUnreadCount > 0 && (
                      <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-[#14C8A5] px-1.5 text-[10px] font-extrabold text-[#051318]">
                        {groupUnreadCount}
                      </span>
                    )}
                  </div>
                </div>
              </button>

              {/* Direct Message Threads */}
              {filteredThreads.length > 0 && (
                <p className="px-2 pt-3 pb-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                  {ar ? 'الرسائل الخاصة' : 'Direct Messages'}
                </p>
              )}
              {filteredThreads.map((t) => {
                const other = getOtherMemberForThread(t);
                const myUnread = t.participantA === user.id ? t.unreadA : t.unreadB;
                const isActive = activeRoom === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setActiveRoom(t.id);
                      setMobileView('room');
                    }}
                    className={`flex w-full items-center gap-3 rounded-2xl px-2.5 py-2.5 text-start transition-colors ${
                      isActive
                        ? 'bg-[#14C8A5]/15 ring-1 ring-[#14C8A5]/30'
                        : 'hover:bg-slate-100 dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="relative shrink-0">
                      <UserAvatar
                        name={other.name}
                        avatarUrl={other.meta?.avatarUrl}
                        avatarFrame={other.meta?.plan !== 'free' ? other.meta?.avatarFrame : undefined}
                        sizeClass="h-12 w-12 text-sm"
                      />
                      {onlineUids.has(other.uid) && (
                        <span className="absolute bottom-0 end-0 h-3 w-3 rounded-full bg-emerald-400 ring-2 ring-white dark:ring-[#0A101D]" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-extrabold text-slate-900 dark:text-white">
                          {other.name}
                        </p>
                        <span className="shrink-0 text-[10px] text-slate-400">
                          {formatCompactListTime(t.updatedAt, lang)}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-2">
                        <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                          {getMsgPreview(t.lastText, t.lastMsgType, lang) ||
                            (ar ? 'لا توجد رسائل بعد' : 'No messages yet')}
                        </p>
                        {myUnread > 0 && (
                          <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-[#8B5CF6] px-1.5 text-[10px] font-extrabold text-white">
                            {myUnread}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}

              {filteredThreads.length === 0 && !listFilter && (
                <p className="px-4 pt-6 text-center text-[11px] text-slate-400">
                  {ar
                    ? 'اضغط «جديد» أو اسم أي عضو داخل المجموعة لبدء محادثة خاصة محمية.'
                    : 'Tap New or any member name in the group to start a private chat.'}
                </p>
              )}
            </div>
          )}
        </div>
      </aside>

      {/* ---------------- RIGHT / ACTIVE CHAT ROOM ---------------- */}
      <section
        className={`relative flex h-full min-w-0 flex-1 flex-col bg-[#EAF0F6] dark:bg-[#070D17] ${
          mobileView === 'list' ? 'hidden lg:flex' : 'flex'
        }`}
      >
        {!activeRoom ? (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <span className="flex h-16 w-16 items-center justify-center rounded-3xl bg-gradient-to-br from-[#14C8A5]/20 to-[#8B5CF6]/20 text-[#14C8A5] ring-1 ring-[#14C8A5]/30">
              <MessageSquare className="h-8 w-8" />
            </span>
            <h2 className="mt-4 font-display text-xl font-extrabold text-slate-900 dark:text-white">
              {ar ? 'اختر محادثة للبدء' : 'Select a chat to start'}
            </h2>
            <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {ar
                ? 'يمكنك دخول المجموعة العامة للتحدث مع جميع الأعضاء أو اختيار محادثة خاصة من القائمة.'
                : 'Open the community group to chat with everyone or pick a private conversation from the list.'}
            </p>
            <button
              type="button"
              onClick={() => {
                setActiveRoom('group');
                setMobileView('room');
              }}
              className="sd-press mt-5 inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-[#14C8A5] to-[#0EA5E9] px-5 py-2.5 text-xs font-extrabold text-[#051318] shadow-lg"
            >
              <Users className="h-4 w-4" />
              {ar ? 'دخول مجموعة Steam Family' : 'Open Steam Family Group'}
            </button>
          </div>
        ) : (
        <>
        {/* Slim Chat Header */}
        <header className="relative z-20 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-slate-200/90 bg-white/95 px-2 backdrop-blur-sm dark:border-white/[0.08] dark:bg-[#0B121F]/95 sm:px-3">
          <div className="flex min-w-0 items-center gap-2">
            {/* Back button: returns to Conversations List on mobile or closes active room on PC */}
            <button
              type="button"
              onClick={() => {
                if (window.innerWidth < 1024) {
                  setMobileView('list');
                } else {
                  setActiveRoom('');
                  setMobileView('list');
                }
              }}
              aria-label={ar ? 'رجوع' : 'Back'}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/[0.06]"
            >
              <ArrowLeft className="h-5 w-5 rtl:rotate-180" />
            </button>

            <button
              type="button"
              onClick={() => {
                if (activeOther) setMemberCardUid(activeOther.uid);
              }}
              className="flex min-w-0 items-center gap-2.5 text-start"
            >
              {activeRoom === 'group' ? (
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#14C8A5] to-[#8B5CF6] text-white">
                  <Users className="h-4 w-4" />
                </div>
              ) : (
                <div className="relative shrink-0">
                  <UserAvatar
                    name={activeOther?.name || 'Member'}
                    avatarUrl={activeOther?.meta?.avatarUrl}
                    avatarFrame={activeOther?.meta?.plan !== 'free' ? activeOther?.meta?.avatarFrame : undefined}
                    sizeClass="h-9 w-9 text-xs"
                  />
                  {activeOther && onlineUids.has(activeOther.uid) && (
                    <span className="absolute bottom-0 end-0 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-white dark:ring-[#0B121F]" />
                  )}
                </div>
              )}

              <div className="min-w-0">
                <h2 className="truncate text-sm font-extrabold leading-tight text-slate-900 dark:text-white">
                  {activeRoom === 'group'
                    ? ar
                      ? 'مجموعة Steam Family'
                      : 'Steam Family Group'
                    : activeOther?.name || 'Chat'}
                </h2>
                <p className="truncate text-[11px] font-medium text-[#0D9488] dark:text-[#45E6C6]">
                  {typingNames.length > 0
                    ? ar
                      ? `${typingNames[0]} يكتب الآن...`
                      : `${typingNames[0]} is typing...`
                    : activeRoom === 'group'
                    ? ar
                      ? `${onlineUids.size} متصل الآن`
                      : `${onlineUids.size} online`
                    : activeOther && onlineUids.has(activeOther.uid)
                    ? ar
                      ? 'متصل الآن'
                      : 'Online now'
                    : ar
                    ? 'محادثة خاصة محمية'
                    : 'Private chat'}
                </p>
              </div>
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={() => {
                setSearchOpen((v) => !v);
                setSearchQuery('');
                setSearchIndex(0);
              }}
              aria-label={ar ? 'بحث' : 'Search'}
              className="flex h-9 w-9 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/[0.06]"
            >
              <Search className="h-[18px] w-[18px]" />
            </button>

            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                aria-label="Menu"
                className="flex h-9 w-9 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/[0.06]"
              >
                <MoreVertical className="h-[18px] w-[18px]" />
              </button>

              {menuOpen && (
                <div className="sd-pop-in absolute end-0 mt-1.5 w-56 overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xl dark:border-white/10 dark:bg-[#111A29]">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setMobileView('list');
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-start text-xs font-bold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/[0.06] lg:hidden"
                  >
                    <MessageSquare className="h-4 w-4 text-[#14C8A5]" />
                    {ar ? 'كل المحادثات' : 'All Chats'}
                  </button>
                  <a
                    href={TELEGRAM_GROUP_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setMenuOpen(false)}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-bold text-[#0D9488] hover:bg-slate-100 dark:text-[#45E6C6] dark:hover:bg-white/[0.06]"
                  >
                    <Users className="h-4 w-4" />
                    <span className="flex-1">{ar ? 'جروب تيليجرام' : 'Telegram Group'}</span>
                    <ExternalLink className="h-3.5 w-3.5 opacity-70" />
                  </a>
                  <a
                    href={TELEGRAM_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setMenuOpen(false)}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-bold text-sky-600 hover:bg-slate-100 dark:text-sky-400 dark:hover:bg-white/[0.06]"
                  >
                    <ExternalLink className="h-4 w-4" />
                    <span className="flex-1">{TELEGRAM_HANDLE}</span>
                  </a>
                  {isAdmin && (
                    <>
                      <div className="my-1 border-t border-slate-200 dark:border-white/[0.08]" />
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          setModOpen(true);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-start text-xs font-extrabold text-rose-400 hover:bg-rose-500/10"
                      >
                        <Shield className="h-4 w-4" />
                        {ar ? 'إدارة الدردشة' : 'Moderation'}
                        {reports.some((r) => !r.resolved) && (
                          <span className="ms-auto h-2 w-2 rounded-full bg-rose-500" />
                        )}
                      </button>
                    </>
                  )}
                  <div className="my-1 border-t border-slate-200 dark:border-white/[0.08]" />
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onBack?.();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-start text-xs font-bold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/[0.06]"
                  >
                    <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
                    {ar ? 'العودة إلى الموقع' : 'Back to Steam Family'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Expandable In-Chat Search Bar */}
        {searchOpen && (
          <div className="flex shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-3 py-2 dark:border-white/[0.08] dark:bg-[#0E1625]">
            <Search className="h-4 w-4 text-slate-400" />
            <input
              autoFocus
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchIndex(0);
              }}
              placeholder={ar ? 'ابحث في الرسائل...' : 'Search messages...'}
              className="flex-1 bg-transparent text-xs outline-none dark:text-white"
            />
            {searchMatches.length > 0 && (
              <div className="flex items-center gap-1 text-[11px] font-mono text-slate-400">
                <span>
                  {searchIndex + 1}/{searchMatches.length}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const next = (searchIndex + 1) % searchMatches.length;
                    setSearchIndex(next);
                    jumpToMsg(searchMatches[next]);
                  }}
                  className="rounded p-0.5 hover:bg-slate-200 dark:hover:bg-white/10"
                >
                  <ChevronUp className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = (searchIndex - 1 + searchMatches.length) % searchMatches.length;
                    setSearchIndex(next);
                    jumpToMsg(searchMatches[next]);
                  }}
                  className="rounded p-0.5 hover:bg-slate-200 dark:hover:bg-white/10"
                >
                  <ChevronDown className="h-4 w-4" />
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                setSearchOpen(false);
                setSearchQuery('');
              }}
              className="rounded p-1 text-slate-400 hover:bg-slate-200 dark:hover:bg-white/10"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Admin Group Notice Banner */}
        {activeRoom === 'group' && modConfig.noticeText.trim() && (
          <div className="flex shrink-0 items-center gap-2 border-b border-[#14C8A5]/25 bg-[#14C8A5]/10 px-3 py-1.5 text-xs font-semibold text-[#0F766E] dark:text-[#7CF4DC]">
            <Shield className="h-3.5 w-3.5 shrink-0 text-[#14C8A5]" />
            <p className="truncate">{modConfig.noticeText}</p>
          </div>
        )}

        {/* Slim Pinned Message Bar */}
        {latestPinned && (
          <button
            type="button"
            onClick={() => jumpToMsg(latestPinned.id)}
            className="flex shrink-0 items-center gap-2 border-b border-slate-200/80 bg-white/90 px-3 py-1.5 text-start backdrop-blur hover:bg-white dark:border-white/[0.06] dark:bg-[#0E1625]/95 dark:hover:bg-[#131C2B]"
          >
            <Pin className="h-3.5 w-3.5 shrink-0 text-[#F5B731]" />
            <div className="min-w-0 flex-1 border-s-2 border-[#F5B731] ps-2">
              <p className="text-[10px] font-extrabold text-amber-600 dark:text-[#FFD166]">
                {ar ? 'رسالة مثبّتة' : 'Pinned Message'}
              </p>
              <p className="truncate text-[11px] text-slate-600 dark:text-slate-300">
                {getMsgPreview(latestPinned.text, latestPinned.msgType, lang)}
              </p>
            </div>
          </button>
        )}

        {/* Messages Feed */}
        <div
          ref={feedRef}
          onScroll={handleFeedScroll}
          className="relative flex-1 overflow-y-auto overflow-x-hidden py-3"
        >
          {loadingOlder && (
            <div className="flex items-center justify-center gap-2 py-2 text-xs text-slate-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#14C8A5]" />
              {ar ? 'جاري تحميل الرسائل الأقدم...' : 'Loading older messages...'}
            </div>
          )}

          {!loadingOlder && (activeRoom === 'group' ? groupHasMore : dmHasMore) && (
            <div className="flex justify-center py-2">
              <button
                type="button"
                onClick={() => void handleLoadOlder()}
                className="rounded-full bg-white/80 px-3 py-1 text-[11px] font-bold text-slate-600 shadow-sm dark:bg-white/[0.06] dark:text-slate-300"
              >
                {ar ? 'تحميل رسائل أقدم' : 'Load older messages'}
              </button>
            </div>
          )}

          {groupLoading && activeRoom === 'group' ? (
            <div className="flex h-full items-center justify-center gap-2 text-xs text-slate-400">
              <Loader2 className="h-5 w-5 animate-spin text-[#14C8A5]" />
              {ar ? 'جاري الاتصال بالدردشة...' : 'Connecting to chat...'}
            </div>
          ) : messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center px-6 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-3xl bg-gradient-to-br from-[#14C8A5]/20 to-[#8B5CF6]/20 text-[#14C8A5]">
                <Users className="h-7 w-7" />
              </span>
              <p className="mt-3 text-sm font-extrabold text-slate-900 dark:text-white">
                {ar ? 'ابدأ المحادثة الآن!' : 'Start chatting!'}
              </p>
              <p className="mt-1 max-w-xs text-xs text-slate-500 dark:text-slate-400">
                {ar
                  ? 'أرسل نصاً أو صورة أو رسالة صوتية أو ملصقاً.'
                  : 'Send a text, image, voice note, or sticker.'}
              </p>
            </div>
          ) : (
            messages.map((msg, idx) => {
              const prev = idx > 0 ? messages[idx - 1] : null;
              const next = idx < messages.length - 1 ? messages[idx + 1] : null;
              const dayKey = getDateDayKey(msg.createdAt);
              const showDate = !prev || getDateDayKey(prev.createdAt) !== dayKey;

              const samePrev =
                !showDate &&
                prev &&
                prev.uid === msg.uid &&
                new Date(msg.createdAt).getTime() - new Date(prev.createdAt).getTime() <
                  GROUP_WINDOW_MS;
              const sameNext =
                next &&
                getDateDayKey(next.createdAt) === dayKey &&
                next.uid === msg.uid &&
                new Date(next.createdAt).getTime() - new Date(msg.createdAt).getTime() <
                  GROUP_WINDOW_MS;

              return (
                <div key={msg.id} className="sd-content-auto">
                  {showDate && (
                    <div className="sticky top-1 z-10 my-3 flex justify-center">
                      <span className="rounded-full bg-white/90 px-3 py-1 text-[10px] font-bold text-slate-600 shadow-sm dark:bg-[#141D2B]/95 dark:text-slate-300">
                        {formatDateSeparator(msg.createdAt, lang)}
                      </span>
                    </div>
                  )}
                  <ChatBubble
                    msg={msg}
                    lang={lang}
                    isMine={msg.uid === user.id}
                    isFirstInGroup={!samePrev}
                    isLastInGroup={!sameNext}
                    isHighlighted={highlightedId === msg.id}
                    isGroupChat={activeRoom === 'group'}
                    canDelete={
                      activeRoom === 'group'
                        ? isAdmin || (msg.uid === user.id && modConfig.allowMemberDelete)
                        : msg.uid === user.id
                    }
                    member={membersMap.get(msg.uid)}
                    myUid={user.id}
                    myUsername={user.username}
                    reactions={reactionsByMsg.get(msg.id) || []}
                    onOpenMember={handleOpenMemberCard}
                    onReply={handleReplyMsg}
                    onOpenActions={handleOpenMsgActions}
                    onQuickDelete={handleQuickDeleteMsg}
                    onToggleReaction={handleToggleReactionCb}
                    onJumpToMsg={jumpToMsg}
                    onPreviewImage={handlePreviewImage}
                    onMentionClick={handleMentionClick}
                  />
                </div>
              );
            })
          )}

          {/* Animated Typing Indicator Row */}
          {typingNames.length > 0 && (
            <div className="mt-2 flex items-center gap-2 px-4">
              <div className="flex items-center gap-1 rounded-2xl border border-slate-200 bg-white px-3 py-2 dark:border-white/[0.08] dark:bg-[#131C2B]">
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#14C8A5]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#14C8A5] [animation-delay:120ms]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#14C8A5] [animation-delay:240ms]" />
                <span className="ms-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-300">
                  {typingNames.slice(0, 2).join(', ')} {ar ? 'يكتب...' : 'typing...'}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Floating Scroll-to-Bottom Button */}
        {showScrollBtn && (
          <button
            type="button"
            onClick={() => scrollToBottom(true)}
            aria-label="Scroll down"
            className="sd-pop-in absolute bottom-20 end-4 z-20 flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-xl hover:bg-slate-50 dark:border-white/10 dark:bg-[#141D2B] dark:text-white"
          >
            <ArrowDown className="h-5 w-5" />
          </button>
        )}

        {/* Composer */}
        <ChatComposer
          lang={lang}
          members={allKnownMembers}
          onlineUids={onlineUids}
          myUid={user.id}
          isGroupChat={activeRoom === 'group'}
          recentSpeakerUids={recentSpeakerUids}
          externalMention={externalMention}
          replyTo={replyTo}
          editTarget={editTarget}
          slowModeRemaining={slowModeRemaining}
          activeSanction={activeRoom === 'group' ? mySanction : null}
          sending={sending}
          chatDisabled={activeRoom === 'group' && !isAdmin && !modConfig.chatEnabled}
          allowImages={activeRoom !== 'group' || isAdmin || modConfig.allowImages}
          allowVoice={activeRoom !== 'group' || isAdmin || modConfig.allowVoice}
          allowStickers={activeRoom !== 'group' || isAdmin || modConfig.allowStickers}
          maxLength={activeRoom === 'group' && !isAdmin ? modConfig.maxMessageLength : 1200}
          onCancelReply={() => setReplyTo(null)}
          onCancelEdit={() => setEditTarget(null)}
          onSendText={handleSendText}
          onSendImage={handleSendImage}
          onSendVoice={handleSendVoice}
          onSendSticker={handleSendSticker}
          onTyping={emitTyping}
          onError={(m) => showToast(m, 'err')}
        />
        </>
        )}
      </section>

      {/* ---------------- MESSAGE ACTION SHEET ---------------- */}
      {actionMsg && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
          <div className="fixed inset-0 bg-black/55 backdrop-blur-[2px]" onClick={() => setActionMsg(null)} />
          <div className="sd-pop-in relative z-10 w-full max-w-sm space-y-2 rounded-t-3xl border border-slate-200 bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl dark:border-white/10 dark:bg-[#0F1726] sm:rounded-3xl">
            {/* Emoji Quick Bar */}
            <div className="flex items-center justify-between rounded-2xl bg-slate-100 px-2 py-1.5 dark:bg-white/[0.05]">
              {CHAT_REACTION_EMOJIS.map((emoji) => {
                const mine = myReactionForMsg(actionMsg.id) === emoji;
                return (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => {
                      const target = actionMsg;
                      setActionMsg(null);
                      void handleToggleReaction(target.id, emoji);
                    }}
                    className={`flex h-10 w-10 items-center justify-center rounded-xl text-xl transition-transform hover:scale-125 active:scale-95 ${
                      mine ? 'bg-[#14C8A5]/25 ring-1 ring-[#14C8A5]/50' : ''
                    }`}
                  >
                    {emoji}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 gap-0.5 text-sm font-bold">
              {actionMsg.uid !== user.id && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const target = actionMsg;
                      setActionMsg(null);
                      const cached = membersMap.get(target.uid);
                      const fallbackMember: RichChatMember = cached || {
                        uid: target.uid,
                        username: target.username,
                        displayName: target.displayName,
                        nameColor: target.nameColor,
                        badge: target.badge,
                        xp: 0,
                        level: 1,
                        role: target.role,
                        plan: target.plan,
                      };
                      void handleStartDm(fallbackMember);
                    }}
                    className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-start text-[#0D9488] hover:bg-[#14C8A5]/10 dark:text-[#45E6C6]"
                  >
                    <MessageSquare className="h-4 w-4" />
                    {ar
                      ? `مراسلة ${actionMsg.displayName || actionMsg.username}`
                      : `Message ${actionMsg.displayName || actionMsg.username}`}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const uid = actionMsg.uid;
                      setActionMsg(null);
                      setMemberCardUid(uid);
                    }}
                    className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-start hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                  >
                    <Users className="h-4 w-4 text-sky-400" />
                    {ar ? 'ملف العضو' : 'Member profile'}
                  </button>
                  {activeRoom === 'group' && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = actionMsg;
                        setActionMsg(null);
                        const cached = membersMap.get(target.uid);
                        triggerExternalMention(cached?.username || target.username);
                      }}
                      className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-start hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                    >
                      <AtSign className="h-4 w-4 text-[#F5B731]" />
                      {ar
                        ? `منشن @${membersMap.get(actionMsg.uid)?.username || actionMsg.username}`
                        : `Mention @${membersMap.get(actionMsg.uid)?.username || actionMsg.username}`}
                    </button>
                  )}
                </>
              )}

              <button
                type="button"
                onClick={() => {
                  setEditTarget(null);
                  setReplyTo(actionMsg);
                  setActionMsg(null);
                }}
                className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-start hover:bg-slate-100 dark:hover:bg-white/[0.06]"
              >
                <Reply className="h-4 w-4 text-[#14C8A5]" />
                {ar ? 'رد على الرسالة' : 'Reply'}
              </button>

              {actionMsg.text && (
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(actionMsg.text);
                    setActionMsg(null);
                    showToast(ar ? 'تم النسخ!' : 'Copied!');
                  }}
                  className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-start hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                >
                  <Copy className="h-4 w-4 text-slate-400" />
                  {ar ? 'نسخ النص' : 'Copy text'}
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setForwardMsg(actionMsg);
                  setActionMsg(null);
                }}
                className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-start hover:bg-slate-100 dark:hover:bg-white/[0.06]"
              >
                <Forward className="h-4 w-4 text-[#8B5CF6]" />
                {ar ? 'إعادة توجيه' : 'Forward'}
              </button>

              {actionMsg.uid === user.id &&
                actionMsg.msgType !== 'voice' &&
                actionMsg.msgType !== 'sticker' &&
                (activeRoom !== 'group' || isAdmin || modConfig.allowMemberEdit) && (
                <button
                  type="button"
                  onClick={() => {
                    setReplyTo(null);
                    setEditTarget(actionMsg);
                    setActionMsg(null);
                  }}
                  className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-start hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                >
                  <Pencil className="h-4 w-4 text-[#F5B731]" />
                  {ar ? 'تعديل' : 'Edit'}
                </button>
              )}

              {activeRoom === 'group' && isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    const target = actionMsg;
                    setActionMsg(null);
                    void togglePinGroupMessage(target.id, !target.pinned)
                      .then(() => {
                        setOlderGroupMsgs((prev) =>
                          prev.map((m) => (m.id === target.id ? { ...m, pinned: !target.pinned } : m))
                        );
                        showToast(
                          !target.pinned
                            ? ar
                              ? 'تم تثبيت الرسالة.'
                              : 'Message pinned.'
                            : ar
                            ? 'تم إلغاء التثبيت.'
                            : 'Message unpinned.'
                        );
                      })
                      .catch((err) => showToast(extractFriendlyErr(err, ar ? 'فشل التثبيت.' : 'Pin failed.'), 'err'));
                  }}
                  className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-start hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                >
                  {actionMsg.pinned ? (
                    <PinOff className="h-4 w-4 text-[#F5B731]" />
                  ) : (
                    <Pin className="h-4 w-4 text-[#F5B731]" />
                  )}
                  {actionMsg.pinned ? (ar ? 'إلغاء التثبيت' : 'Unpin') : ar ? 'تثبيت الرسالة' : 'Pin message'}
                </button>
              )}

              {actionMsg.uid !== user.id && (
                <button
                  type="button"
                  onClick={() => {
                    setReportTarget(actionMsg);
                    setReportReason('');
                    setActionMsg(null);
                  }}
                  className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-start text-amber-500 hover:bg-amber-500/10"
                >
                  <Flag className="h-4 w-4" />
                  {ar ? 'إبلاغ عن الرسالة' : 'Report message'}
                </button>
              )}

              {(activeRoom === 'group'
                ? isAdmin || (actionMsg.uid === user.id && modConfig.allowMemberDelete)
                : actionMsg.uid === user.id) && (
                <button
                  type="button"
                  onClick={() => {
                    const target = actionMsg;
                    setActionMsg(null);
                    void handleDeleteMsg(target);
                  }}
                  className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-start text-rose-500 hover:bg-rose-500/10"
                >
                  <Trash2 className="h-4 w-4" />
                  {ar ? 'حذف' : 'Delete'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ---------------- FORWARD PICKER MODAL ---------------- */}
      {forwardMsg && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setForwardMsg(null)} />
          <div className="sd-pop-in relative z-10 w-full max-w-sm overflow-hidden rounded-t-3xl border border-slate-200 bg-white p-4 shadow-2xl dark:border-white/10 dark:bg-[#0F1726] sm:rounded-3xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-extrabold">{ar ? 'إعادة توجيه إلى...' : 'Forward to...'}</h3>
              <button type="button" onClick={() => setForwardMsg(null)} className="text-slate-400">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-72 space-y-1 overflow-y-auto">
              <button
                type="button"
                onClick={() => void handleForwardTo('group')}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-start hover:bg-slate-100 dark:hover:bg-white/[0.06]"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-[#14C8A5] to-[#8B5CF6] text-white">
                  <Users className="h-4 w-4" />
                </div>
                <span className="text-xs font-extrabold">{ar ? 'مجموعة Steam Family' : 'Steam Family Group'}</span>
              </button>
              {directThreads.map((t) => {
                const other = getOtherMemberForThread(t);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => void handleForwardTo(t.id)}
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-start hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                  >
                    <UserAvatar
                      name={other.name}
                      avatarUrl={other.meta?.avatarUrl}
                      avatarFrame={other.meta?.plan !== 'free' ? other.meta?.avatarFrame : undefined}
                      sizeClass="h-9 w-9 text-xs"
                    />
                    <span className="text-xs font-bold">{other.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ---------------- REPORT MESSAGE MODAL ---------------- */}
      {reportTarget && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setReportTarget(null)} />
          <div className="sd-pop-in relative z-10 w-full max-w-sm space-y-3 rounded-t-3xl border border-slate-200 bg-white p-4 shadow-2xl dark:border-white/10 dark:bg-[#0F1726] sm:rounded-3xl">
            <h3 className="text-sm font-extrabold">{ar ? 'إبلاغ عن الرسالة' : 'Report message'}</h3>
            <p className="line-clamp-2 rounded-xl bg-slate-100 px-3 py-2 text-xs text-slate-600 dark:bg-white/[0.05] dark:text-slate-300">
              {getMsgPreview(reportTarget.text, reportTarget.msgType, lang)}
            </p>
            <input
              type="text"
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              maxLength={300}
              placeholder={ar ? 'سبب البلاغ (سبام، رابط مشبوه، إساءة...)' : 'Reason (spam, phishing, abuse...)'}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-rose-400 dark:border-white/10 dark:bg-white/[0.04] dark:text-white"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                className="rounded-xl px-3 py-2 text-xs font-bold text-slate-500"
              >
                {ar ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = reportTarget;
                  setReportTarget(null);
                  void submitChatReport({
                    targetUid: target.uid,
                    msgId: target.id,
                    roomId: activeRoom,
                    textSnippet: getMsgPreview(target.text, target.msgType, lang),
                    reason: reportReason || 'Inappropriate message',
                  })
                    .then(() => showToast(ar ? 'تم إرسال البلاغ للإدارة.' : 'Report sent to admins.'))
                    .catch(() => showToast(ar ? 'فشل إرسال البلاغ.' : 'Report failed.', 'err'));
                }}
                className="rounded-xl bg-rose-500 px-4 py-2 text-xs font-extrabold text-white"
              >
                {ar ? 'إرسال البلاغ' : 'Submit Report'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---------------- MEMBER PROFILE CARD MODAL ---------------- */}
      {activeMemberForCard && (
        <MemberCardModal
          member={activeMemberForCard}
          lang={lang}
          isMe={activeMemberForCard.uid === user.id}
          isAdmin={isAdmin}
          isOnline={onlineUids.has(activeMemberForCard.uid)}
          activeSanction={allSanctions.find((s) => s.uid === activeMemberForCard.uid) || null}
          onClose={() => setMemberCardUid(null)}
          onStartDm={(m) => void handleStartDm(m)}
          onMention={
            activeRoom === 'group'
              ? (uname) => {
                  setMemberCardUid(null);
                  triggerExternalMention(uname);
                }
              : undefined
          }
          onOpenProfile={(uid) => {
            setMemberCardUid(null);
            onOpenProfile?.(uid);
          }}
          onSanction={(uid, uname, type, mins, reason) => {
            void setChatSanction(uid, uname, type, mins, reason)
              .then(() => showToast(ar ? 'تم تطبيق العقوبة.' : 'Sanction applied.'))
              .catch(() => showToast(ar ? 'تعذّر تطبيق العقوبة.' : 'Failed.', 'err'));
          }}
          onLiftSanction={(uid) => {
            void liftChatSanction(uid)
              .then(() => showToast(ar ? 'تم رفع العقوبة.' : 'Sanction lifted.'))
              .catch(() => showToast(ar ? 'فشل الرفع.' : 'Failed.', 'err'));
          }}
        />
      )}

      {/* ---------------- ADMIN MODERATION SHEET ---------------- */}
      {isAdmin && modOpen && (
        <ModerationSheet
          lang={lang}
          config={modConfig}
          sanctions={allSanctions}
          reports={reports}
          onClose={() => setModOpen(false)}
          onUpdateConfig={(slow, block) => {
            void saveChatModeration(slow, block)
              .then(() => showToast(ar ? 'تم حفظ إعدادات الدردشة.' : 'Moderation updated.'))
              .catch(() => showToast(ar ? 'تعذّر الحفظ.' : 'Failed.', 'err'));
          }}
          onLiftSanction={(uid) => {
            void liftChatSanction(uid).then(() =>
              showToast(ar ? 'تم رفع العقوبة.' : 'Sanction lifted.')
            );
          }}
          onResolveReport={(id) => void resolveChatReport(id)}
          onDeleteReport={(id) => void deleteChatReport(id)}
        />
      )}

      {/* ---------------- IMAGE LIGHTBOX ---------------- */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/90 p-4 backdrop-blur"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            className="absolute end-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={lightboxUrl}
            alt="preview"
            className="max-h-[88dvh] max-w-full rounded-2xl object-contain shadow-2xl"
          />
        </div>
      )}

      {/* Keep unused import clean */}
      <span className="hidden">{getDirectThreadId(user.id, user.id)}</span>
      </div>
    </div>
  );
}
