import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  type QueryDocumentSnapshot,
  type DocumentData,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, isOwnerEmail, OperationType } from './firebase';
import { getGroupLastReadMs } from './chatUtils';
import type {
  AuthUser,
  ChatModerationConfig,
  ChatMsgType,
  ChatPresence,
  ChatReaction,
  ChatReactionEmoji,
  ChatReport,
  ChatSanction,
  DirectThread,
  DirectThreadMessage,
  GroupMessage,
  UserPlan,
} from '../types/steamdrop';

const VALID_ID = /^[a-zA-Z0-9_-]{1,128}$/;

export interface RichChatMember {
  uid: string;
  username: string;
  displayName?: string;
  avatarUrl?: string;
  bannerUrl?: string;
  bannerStyle?: string;
  bio?: string;
  nameColor?: string;
  badge?: string;
  xp: number;
  level: number;
  role: 'user' | 'mod' | 'admin';
  plan: UserPlan;
}

function toIso(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && val !== null) {
    if ('toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
      return (val as { toDate: () => Date }).toDate().toISOString();
    }
    if ('seconds' in val && typeof (val as { seconds: number }).seconds === 'number') {
      return new Date((val as { seconds: number }).seconds * 1000).toISOString();
    }
  }
  return new Date().toISOString();
}

function safeRole(val: unknown): 'user' | 'mod' | 'admin' {
  return val === 'admin' || val === 'mod' ? val : 'user';
}

function safePlan(val: unknown): UserPlan {
  return val === 'pro' || val === 'premium' ? val : 'free';
}

function safeMsgType(val: unknown): ChatMsgType {
  return val === 'image' || val === 'voice' || val === 'sticker' ? val : 'text';
}

function safeEmoji(val: unknown): ChatReactionEmoji | null {
  if (val === '❤️' || val === '🔥' || val === '😂' || val === '👍' || val === '🎮' || val === '😮') {
    return val;
  }
  return null;
}

export function getDirectThreadId(uid1: string, uid2: string): string {
  return [uid1, uid2].sort().join('__');
}

function mapGroupDoc(id: string, d: Record<string, unknown>, pending = false): GroupMessage {
  return {
    id,
    uid: typeof d.uid === 'string' ? d.uid : '',
    username: typeof d.username === 'string' && d.username.trim() ? d.username.trim() : 'Member',
    displayName: typeof d.displayName === 'string' ? d.displayName : undefined,
    nameColor: typeof d.nameColor === 'string' ? d.nameColor : undefined,
    badge: typeof d.badge === 'string' ? d.badge : undefined,
    role: safeRole(d.role),
    plan: safePlan(d.plan),
    msgType: safeMsgType(d.msgType),
    text: typeof d.text === 'string' ? d.text : '',
    mediaUrl: typeof d.mediaUrl === 'string' ? d.mediaUrl : undefined,
    audioDuration: typeof d.audioDuration === 'number' ? d.audioDuration : undefined,
    stickerId: typeof d.stickerId === 'string' ? d.stickerId : undefined,
    replyToId: typeof d.replyToId === 'string' ? d.replyToId : undefined,
    replyToName: typeof d.replyToName === 'string' ? d.replyToName : undefined,
    replyToText: typeof d.replyToText === 'string' ? d.replyToText : undefined,
    forwardedFrom: typeof d.forwardedFrom === 'string' ? d.forwardedFrom : undefined,
    pinned: d.pinned === true,
    edited: d.edited === true,
    editedAt: d.editedAt ? toIso(d.editedAt) : undefined,
    createdAt: toIso(d.createdAt),
    pending,
  };
}

function mapDirectMsgDoc(id: string, d: Record<string, unknown>, pending = false): DirectThreadMessage {
  return {
    id,
    uid: typeof d.uid === 'string' ? d.uid : '',
    username: typeof d.username === 'string' && d.username.trim() ? d.username.trim() : 'Member',
    displayName: typeof d.displayName === 'string' ? d.displayName : undefined,
    role: safeRole(d.role),
    plan: safePlan(d.plan),
    msgType: safeMsgType(d.msgType),
    text: typeof d.text === 'string' ? d.text : '',
    mediaUrl: typeof d.mediaUrl === 'string' ? d.mediaUrl : undefined,
    audioDuration: typeof d.audioDuration === 'number' ? d.audioDuration : undefined,
    stickerId: typeof d.stickerId === 'string' ? d.stickerId : undefined,
    replyToId: typeof d.replyToId === 'string' ? d.replyToId : undefined,
    replyToName: typeof d.replyToName === 'string' ? d.replyToName : undefined,
    replyToText: typeof d.replyToText === 'string' ? d.replyToText : undefined,
    forwardedFrom: typeof d.forwardedFrom === 'string' ? d.forwardedFrom : undefined,
    read: d.read === true,
    edited: d.edited === true,
    editedAt: d.editedAt ? toIso(d.editedAt) : undefined,
    createdAt: toIso(d.createdAt),
    pending,
  };
}

// ---------------- Rich Public Profiles Cache for Chat ----------------
export async function loadRichChatMembersMap(): Promise<Map<string, RichChatMember>> {
  const map = new Map<string, RichChatMember>();
  try {
    const snap = await getDocs(query(collection(db, 'publicProfiles'), limit(200)));
    for (const d of snap.docs) {
      const data = d.data() as Record<string, unknown>;
      const username = typeof data.username === 'string' && data.username.trim() ? data.username.trim() : 'Member';
      map.set(d.id, {
        uid: d.id,
        username,
        displayName: typeof data.displayName === 'string' ? data.displayName : undefined,
        avatarUrl: typeof data.avatarUrl === 'string' && data.avatarUrl.trim() ? data.avatarUrl : undefined,
        bannerUrl: typeof data.bannerUrl === 'string' && data.bannerUrl.trim() ? data.bannerUrl : undefined,
        bannerStyle: typeof data.bannerStyle === 'string' ? data.bannerStyle : undefined,
        bio: typeof data.bio === 'string' ? data.bio : undefined,
        nameColor: typeof data.nameColor === 'string' ? data.nameColor : undefined,
        badge: typeof data.badge === 'string' ? data.badge : undefined,
        xp: Math.max(0, Number(data.xp) || 0),
        level: Math.max(1, Number(data.level) || 1),
        role: safeRole(data.role),
        plan: safePlan(data.plan),
      });
    }
  } catch (err) {
    console.warn('loadRichChatMembersMap warning:', err);
  }
  return map;
}

// ---------------- Group Chat Messages (Live + Pagination) ----------------
export const CHAT_PAGE_SIZE = 40;

export function subscribeGroupChatWindow(
  onUpdate: (items: GroupMessage[], oldestDoc: QueryDocumentSnapshot<DocumentData> | null, hasMore: boolean) => void,
  onError?: (err: unknown) => void
): () => void {
  const q = query(collection(db, 'groupChat'), orderBy('createdAt', 'desc'), limit(CHAT_PAGE_SIZE));
  return onSnapshot(
    q,
    (snap) => {
      const docs = snap.docs;
      const items = docs
        .map((docSnap) => mapGroupDoc(docSnap.id, docSnap.data() as Record<string, unknown>, docSnap.metadata.hasPendingWrites))
        .reverse();
      const oldest = docs.length > 0 ? docs[docs.length - 1] : null;
      onUpdate(items, oldest, docs.length >= CHAT_PAGE_SIZE);
    },
    (err) => {
      console.warn('subscribeGroupChatWindow warning:', err);
      onError?.(err);
    }
  );
}

export async function loadOlderGroupMessages(
  oldestDoc: QueryDocumentSnapshot<DocumentData>
): Promise<{ items: GroupMessage[]; oldest: QueryDocumentSnapshot<DocumentData> | null; hasMore: boolean }> {
  const q = query(
    collection(db, 'groupChat'),
    orderBy('createdAt', 'desc'),
    startAfter(oldestDoc),
    limit(CHAT_PAGE_SIZE)
  );
  const snap = await getDocs(q);
  const docs = snap.docs;
  const items = docs
    .map((docSnap) => mapGroupDoc(docSnap.id, docSnap.data() as Record<string, unknown>))
    .reverse();
  return {
    items,
    oldest: docs.length > 0 ? docs[docs.length - 1] : null,
    hasMore: docs.length >= CHAT_PAGE_SIZE,
  };
}

export interface SendRichPayload {
  msgType?: ChatMsgType;
  text: string;
  mediaUrl?: string;
  audioDuration?: number;
  stickerId?: string;
  replyToId?: string;
  replyToName?: string;
  replyToText?: string;
  forwardedFrom?: string;
}

async function resolveAuthoritativeRolePlan(sender: AuthUser): Promise<{ role: 'user' | 'mod' | 'admin'; plan: UserPlan }> {
  const fbUser = auth.currentUser;
  if (!fbUser) return { role: safeRole(sender.role), plan: safePlan(sender.plan) };
  try {
    const snap = await getDoc(doc(db, 'users', fbUser.uid));
    if (snap.exists()) {
      const u = snap.data() as Record<string, unknown>;
      return { role: safeRole(u.role), plan: safePlan(u.plan) };
    }
  } catch {
    // fallback below
  }
  if (isOwnerEmail(fbUser.email)) return { role: 'admin', plan: 'pro' };
  return { role: safeRole(sender.role), plan: safePlan(sender.plan) };
}

export async function sendRichGroupMessage(sender: AuthUser, input: SendRichPayload): Promise<GroupMessage> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) {
    throw new Error('Please sign in with a verified account to chat.');
  }
  const msgType = input.msgType || 'text';
  const text = (input.text || '').trim().slice(0, 1200);
  if (!text && !input.mediaUrl && !input.stickerId) {
    throw new Error('Message cannot be empty.');
  }
  const { role, plan } = await resolveAuthoritativeRolePlan(sender);
  const msgId = `gm_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const username = (sender.username || 'Member').trim().slice(0, 32) || 'Member';
  const displayName = (sender.displayName || '').trim().slice(0, 32);
  const nameColor = (sender.nameColor || '').trim().slice(0, 32);
  const badge = (sender.badge || '').trim().slice(0, 24);

  const payload: Record<string, unknown> = {
    uid: fbUser.uid,
    username,
    role,
    plan,
    msgType,
    text,
    createdAt: serverTimestamp(),
  };
  if (displayName) payload.displayName = displayName;
  if (nameColor) payload.nameColor = nameColor;
  if (badge) payload.badge = badge;
  if (input.mediaUrl) payload.mediaUrl = input.mediaUrl.slice(0, 480000);
  if (typeof input.audioDuration === 'number' && Number.isFinite(input.audioDuration)) {
    payload.audioDuration = Math.min(120, Math.max(0, Math.round(input.audioDuration)));
  }
  if (input.stickerId) payload.stickerId = input.stickerId.slice(0, 32);
  if (input.replyToId) payload.replyToId = input.replyToId.slice(0, 128);
  if (input.replyToName) payload.replyToName = input.replyToName.slice(0, 32);
  if (input.replyToText) payload.replyToText = input.replyToText.slice(0, 120);
  if (input.forwardedFrom) payload.forwardedFrom = input.forwardedFrom.slice(0, 40);

  try {
    await setDoc(doc(db, 'groupChat', msgId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `groupChat/${msgId}`);
  }
  return {
    id: msgId,
    uid: fbUser.uid,
    username,
    displayName: displayName || undefined,
    nameColor: nameColor || undefined,
    badge: badge || undefined,
    role,
    plan,
    msgType,
    text,
    mediaUrl: input.mediaUrl,
    audioDuration: input.audioDuration,
    stickerId: input.stickerId,
    replyToId: input.replyToId,
    replyToName: input.replyToName,
    replyToText: input.replyToText,
    forwardedFrom: input.forwardedFrom,
    createdAt: new Date().toISOString(),
  };
}

export async function editGroupMessage(msgId: string, newText: string): Promise<void> {
  if (!VALID_ID.test(msgId)) return;
  const text = newText.trim().slice(0, 1200);
  if (!text) return;
  try {
    await updateDoc(doc(db, 'groupChat', msgId), {
      text,
      edited: true,
      editedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `groupChat/${msgId}`);
  }
}

export async function togglePinGroupMessage(msgId: string, pinned: boolean): Promise<void> {
  if (!VALID_ID.test(msgId)) return;
  try {
    await updateDoc(doc(db, 'groupChat', msgId), { pinned });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `groupChat/${msgId}`);
  }
}

export async function deleteGroupMsg(msgId: string): Promise<void> {
  if (!VALID_ID.test(msgId)) return;
  try {
    await deleteDoc(doc(db, 'groupChat', msgId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `groupChat/${msgId}`);
  }
}

// ---------------- Reactions (Group & Private DM) ----------------
export function subscribeGroupReactions(onItems: (items: ChatReaction[]) => void): () => void {
  const q = query(collection(db, 'groupChatReactions'), orderBy('createdAt', 'desc'), limit(250));
  return onSnapshot(
    q,
    (snap) => {
      const items: ChatReaction[] = [];
      for (const d of snap.docs) {
        const data = d.data() as Record<string, unknown>;
        const emoji = safeEmoji(data.emoji);
        if (!emoji) continue;
        items.push({
          id: d.id,
          msgId: typeof data.msgId === 'string' ? data.msgId : '',
          uid: typeof data.uid === 'string' ? data.uid : '',
          emoji,
          createdAt: toIso(data.createdAt),
        });
      }
      onItems(items);
    },
    (err) => console.warn('subscribeGroupReactions warning:', err)
  );
}

export async function toggleGroupReaction(msgId: string, emoji: ChatReactionEmoji, currentEmoji?: ChatReactionEmoji | null): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !VALID_ID.test(msgId)) return;
  const rid = `${msgId}_${fbUser.uid}`;
  const ref = doc(db, 'groupChatReactions', rid);
  try {
    if (currentEmoji === emoji) {
      await deleteDoc(ref);
    } else if (currentEmoji) {
      await updateDoc(ref, { emoji, createdAt: serverTimestamp() });
    } else {
      await setDoc(ref, {
        msgId,
        uid: fbUser.uid,
        emoji,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `groupChatReactions/${rid}`);
  }
}

// ---------------- Private Direct Threads (STRICT Participant Isolation) ----------------
export function subscribeMyDirectThreads(
  myUid: string,
  onThreads: (threads: DirectThread[]) => void
): () => void {
  if (!VALID_ID.test(myUid)) return () => {};
  const q = query(
    collection(db, 'directThreads'),
    where('participants', 'array-contains', myUid),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const threads: DirectThread[] = snap.docs
        .map((docSnap) => {
          const d = docSnap.data() as Record<string, unknown>;
          const a = typeof d.participantA === 'string' ? d.participantA : '';
          const b = typeof d.participantB === 'string' ? d.participantB : '';
          return {
            id: docSnap.id,
            participants: [a, b] as [string, string],
            participantA: a,
            participantB: b,
            participantAName: typeof d.participantAName === 'string' ? d.participantAName : 'Member',
            participantBName: typeof d.participantBName === 'string' ? d.participantBName : 'Member',
            lastText: typeof d.lastText === 'string' ? d.lastText : '',
            lastSenderUid: typeof d.lastSenderUid === 'string' ? d.lastSenderUid : '',
            lastMsgType: safeMsgType(d.lastMsgType),
            unreadA: Math.max(0, Number(d.unreadA) || 0),
            unreadB: Math.max(0, Number(d.unreadB) || 0),
            createdAt: toIso(d.createdAt),
            updatedAt: toIso(d.updatedAt),
          };
        })
        .sort((x, y) => y.updatedAt.localeCompare(x.updatedAt));
      onThreads(threads);
    },
    (err) => console.warn('subscribeMyDirectThreads warning:', err)
  );
}

export async function ensureDirectThread(
  me: AuthUser,
  otherUid: string,
  otherName: string
): Promise<string> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !VALID_ID.test(otherUid) || fbUser.uid === otherUid) {
    throw new Error('Cannot start direct conversation.');
  }
  const threadId = getDirectThreadId(fbUser.uid, otherUid);
  const [participantA, participantB] = [fbUser.uid, otherUid].sort();
  const meName = (me.displayName || me.username || 'Member').trim().slice(0, 32) || 'Member';
  const cleanOther = (otherName || 'Member').trim().slice(0, 32) || 'Member';
  const ref = doc(db, 'directThreads', threadId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        participants: [participantA, participantB],
        participantA,
        participantB,
        participantAName: participantA === fbUser.uid ? meName : cleanOther,
        participantBName: participantB === fbUser.uid ? meName : cleanOther,
        lastText: '',
        lastSenderUid: '',
        lastMsgType: 'text',
        unreadA: 0,
        unreadB: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    // Handle race where thread was created right before
    const retry = await getDoc(ref).catch(() => null);
    if (!retry?.exists()) {
      handleFirestoreError(err, OperationType.WRITE, `directThreads/${threadId}`);
    }
  }
  return threadId;
}

export function subscribeDirectMessages(
  threadId: string,
  onUpdate: (items: DirectThreadMessage[], oldest: QueryDocumentSnapshot<DocumentData> | null, hasMore: boolean) => void
): () => void {
  if (!VALID_ID.test(threadId)) return () => {};
  const q = query(
    collection(db, 'directThreads', threadId, 'messages'),
    orderBy('createdAt', 'desc'),
    limit(CHAT_PAGE_SIZE)
  );
  return onSnapshot(
    q,
    (snap) => {
      const docs = snap.docs;
      const items = docs
        .map((d) => mapDirectMsgDoc(d.id, d.data() as Record<string, unknown>, d.metadata.hasPendingWrites))
        .reverse();
      const oldest = docs.length > 0 ? docs[docs.length - 1] : null;
      onUpdate(items, oldest, docs.length >= CHAT_PAGE_SIZE);
    },
    (err) => console.warn('subscribeDirectMessages warning:', err)
  );
}

export async function loadOlderDirectMessages(
  threadId: string,
  oldestDoc: QueryDocumentSnapshot<DocumentData>
): Promise<{ items: DirectThreadMessage[]; oldest: QueryDocumentSnapshot<DocumentData> | null; hasMore: boolean }> {
  const q = query(
    collection(db, 'directThreads', threadId, 'messages'),
    orderBy('createdAt', 'desc'),
    startAfter(oldestDoc),
    limit(CHAT_PAGE_SIZE)
  );
  const snap = await getDocs(q);
  const docs = snap.docs;
  return {
    items: docs.map((d) => mapDirectMsgDoc(d.id, d.data() as Record<string, unknown>)).reverse(),
    oldest: docs.length > 0 ? docs[docs.length - 1] : null,
    hasMore: docs.length >= CHAT_PAGE_SIZE,
  };
}

export async function sendDirectMessage(
  thread: DirectThread,
  sender: AuthUser,
  input: SendRichPayload
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !VALID_ID.test(thread.id)) {
    throw new Error('Please sign in with a verified account.');
  }
  const msgType = input.msgType || 'text';
  const text = (input.text || '').trim().slice(0, 1200);
  if (!text && !input.mediaUrl && !input.stickerId) return;
  const msgId = `dm_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const username = (sender.username || 'Member').trim().slice(0, 32) || 'Member';
  const displayName = (sender.displayName || '').trim().slice(0, 32);

  const payload: Record<string, unknown> = {
    uid: fbUser.uid,
    username,
    role: safeRole(sender.role),
    plan: safePlan(sender.plan),
    msgType,
    text,
    read: false,
    createdAt: serverTimestamp(),
  };
  if (displayName) payload.displayName = displayName;
  if (input.mediaUrl) payload.mediaUrl = input.mediaUrl.slice(0, 480000);
  if (typeof input.audioDuration === 'number' && Number.isFinite(input.audioDuration)) {
    payload.audioDuration = Math.min(120, Math.max(0, Math.round(input.audioDuration)));
  }
  if (input.stickerId) payload.stickerId = input.stickerId.slice(0, 32);
  if (input.replyToId) payload.replyToId = input.replyToId.slice(0, 128);
  if (input.replyToName) payload.replyToName = input.replyToName.slice(0, 32);
  if (input.replyToText) payload.replyToText = input.replyToText.slice(0, 120);
  if (input.forwardedFrom) payload.forwardedFrom = input.forwardedFrom.slice(0, 40);

  await setDoc(doc(db, 'directThreads', thread.id, 'messages', msgId), payload);

  const iAmA = thread.participantA === fbUser.uid;
  const preview = text
    ? text.slice(0, 160)
    : msgType === 'image'
    ? '📷 Photo'
    : msgType === 'voice'
    ? '🎤 Voice'
    : '✨ Sticker';
  await updateDoc(doc(db, 'directThreads', thread.id), {
    lastText: preview,
    lastSenderUid: fbUser.uid,
    lastMsgType: msgType,
    unreadA: iAmA ? 0 : Math.min(10000, thread.unreadA + 1),
    unreadB: iAmA ? Math.min(10000, thread.unreadB + 1) : 0,
    ...(iAmA
      ? { participantAName: displayName || username }
      : { participantBName: displayName || username }),
    updatedAt: serverTimestamp(),
  });
}

export async function markDirectThreadRead(thread: DirectThread, myUid: string, unreadMsgs: DirectThreadMessage[]): Promise<void> {
  if (!VALID_ID.test(thread.id)) return;
  const iAmA = thread.participantA === myUid;
  const myUnread = iAmA ? thread.unreadA : thread.unreadB;
  if (myUnread > 0) {
    await updateDoc(doc(db, 'directThreads', thread.id), {
      ...(iAmA ? { unreadA: 0 } : { unreadB: 0 }),
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  }
  const toMark = unreadMsgs.filter((m) => m.uid !== myUid && !m.read).slice(-12);
  for (const m of toMark) {
    await updateDoc(doc(db, 'directThreads', thread.id, 'messages', m.id), {
      read: true,
    }).catch(() => {});
  }
}

export async function editDirectMessage(threadId: string, msgId: string, newText: string): Promise<void> {
  if (!VALID_ID.test(threadId) || !VALID_ID.test(msgId)) return;
  const text = newText.trim().slice(0, 1200);
  if (!text) return;
  await updateDoc(doc(db, 'directThreads', threadId, 'messages', msgId), {
    text,
    edited: true,
    editedAt: serverTimestamp(),
  });
}

export async function deleteDirectMessage(threadId: string, msgId: string): Promise<void> {
  if (!VALID_ID.test(threadId) || !VALID_ID.test(msgId)) return;
  await deleteDoc(doc(db, 'directThreads', threadId, 'messages', msgId));
}

export function subscribeDirectReactions(threadId: string, onItems: (items: ChatReaction[]) => void): () => void {
  if (!VALID_ID.test(threadId)) return () => {};
  const q = query(collection(db, 'directThreads', threadId, 'reactions'), orderBy('createdAt', 'desc'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const items: ChatReaction[] = [];
      for (const d of snap.docs) {
        const data = d.data() as Record<string, unknown>;
        const emoji = safeEmoji(data.emoji);
        if (!emoji) continue;
        items.push({
          id: d.id,
          msgId: typeof data.msgId === 'string' ? data.msgId : '',
          uid: typeof data.uid === 'string' ? data.uid : '',
          emoji,
          createdAt: toIso(data.createdAt),
        });
      }
      onItems(items);
    },
    (err) => console.warn('subscribeDirectReactions warning:', err)
  );
}

export async function toggleDirectReaction(
  threadId: string,
  msgId: string,
  emoji: ChatReactionEmoji,
  currentEmoji?: ChatReactionEmoji | null
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !VALID_ID.test(threadId) || !VALID_ID.test(msgId)) return;
  const rid = `${msgId}_${fbUser.uid}`;
  const ref = doc(db, 'directThreads', threadId, 'reactions', rid);
  if (currentEmoji === emoji) {
    await deleteDoc(ref);
  } else if (currentEmoji) {
    await updateDoc(ref, { emoji, createdAt: serverTimestamp() });
  } else {
    await setDoc(ref, { msgId, uid: fbUser.uid, emoji, createdAt: serverTimestamp() });
  }
}

// ---------------- Presence & Typing Indicator ----------------
export function subscribeChatPresence(onItems: (items: ChatPresence[]) => void): () => void {
  const q = query(collection(db, 'chatPresence'), orderBy('lastSeenAt', 'desc'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const items: ChatPresence[] = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          uid: d.id,
          username: typeof data.username === 'string' ? data.username : 'Member',
          displayName: typeof data.displayName === 'string' ? data.displayName : undefined,
          role: safeRole(data.role),
          plan: safePlan(data.plan),
          roomId: typeof data.roomId === 'string' ? data.roomId : 'group',
          typingUntilMs: Number(data.typingUntilMs) || 0,
          lastSeenAt: toIso(data.lastSeenAt),
        };
      });
      onItems(items);
    },
    (err) => console.warn('subscribeChatPresence warning:', err)
  );
}

export async function writeChatPresence(user: AuthUser, roomId: string, typingUntilMs: number): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) return;
  const payload: Record<string, unknown> = {
    uid: fbUser.uid,
    username: (user.username || 'Member').trim().slice(0, 32) || 'Member',
    role: safeRole(user.role),
    plan: safePlan(user.plan),
    roomId: roomId.slice(0, 260),
    typingUntilMs: Math.max(0, Math.floor(typingUntilMs)),
    lastSeenAt: serverTimestamp(),
  };
  if (user.displayName) payload.displayName = user.displayName.trim().slice(0, 32);
  await setDoc(doc(db, 'chatPresence', fbUser.uid), payload).catch(() => {});
}

// ---------------- Moderation Config, Sanctions & Reports ----------------
export function subscribeChatModeration(onConfig: (cfg: ChatModerationConfig) => void): () => void {
  return onSnapshot(
    doc(db, 'config', 'chatModeration'),
    (snap) => {
      if (!snap.exists()) {
        onConfig({
          slowModeSeconds: 0,
          blockSuspiciousLinks: true,
          updatedBy: 'system',
          updatedAt: new Date().toISOString(),
        });
        return;
      }
      const d = snap.data() as Record<string, unknown>;
      onConfig({
        slowModeSeconds: Math.min(60, Math.max(0, Number(d.slowModeSeconds) || 0)),
        blockSuspiciousLinks: d.blockSuspiciousLinks !== false,
        updatedBy: typeof d.updatedBy === 'string' ? d.updatedBy : 'admin',
        updatedAt: toIso(d.updatedAt),
      });
    },
    () => {
      onConfig({
        slowModeSeconds: 0,
        blockSuspiciousLinks: true,
        updatedBy: 'system',
        updatedAt: new Date().toISOString(),
      });
    }
  );
}

export async function saveChatModeration(slowModeSeconds: number, blockSuspiciousLinks: boolean): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !isOwnerEmail(fbUser.email)) return;
  await setDoc(doc(db, 'config', 'chatModeration'), {
    slowModeSeconds: Math.min(60, Math.max(0, Math.floor(slowModeSeconds))),
    blockSuspiciousLinks: Boolean(blockSuspiciousLinks),
    updatedBy: fbUser.uid,
    updatedAt: serverTimestamp(),
  });
}

export function subscribeMyChatSanction(uid: string, onSanction: (s: ChatSanction | null) => void): () => void {
  if (!VALID_ID.test(uid)) return () => {};
  return onSnapshot(
    doc(db, 'chatSanctions', uid),
    (snap) => {
      if (!snap.exists()) {
        onSanction(null);
        return;
      }
      const d = snap.data() as Record<string, unknown>;
      onSanction({
        uid: snap.id,
        username: typeof d.username === 'string' ? d.username : undefined,
        type: d.type === 'ban' ? 'ban' : 'mute',
        reason: typeof d.reason === 'string' ? d.reason : '',
        untilMs: Number(d.untilMs) || 0,
        createdBy: typeof d.createdBy === 'string' ? d.createdBy : '',
        createdAt: toIso(d.createdAt),
      });
    },
    () => onSanction(null)
  );
}

export function subscribeAllChatSanctions(onItems: (items: ChatSanction[]) => void): () => void {
  const q = query(collection(db, 'chatSanctions'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const items: ChatSanction[] = snap.docs.map((docSnap) => {
        const d = docSnap.data() as Record<string, unknown>;
        return {
          uid: docSnap.id,
          username: typeof d.username === 'string' ? d.username : undefined,
          type: d.type === 'ban' ? 'ban' : 'mute',
          reason: typeof d.reason === 'string' ? d.reason : '',
          untilMs: Number(d.untilMs) || 0,
          createdBy: typeof d.createdBy === 'string' ? d.createdBy : '',
          createdAt: toIso(d.createdAt),
        };
      });
      onItems(items);
    },
    () => {}
  );
}

export async function setChatSanction(
  targetUid: string,
  username: string,
  type: 'mute' | 'ban',
  durationMinutes: number,
  reason: string
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !isOwnerEmail(fbUser.email) || !VALID_ID.test(targetUid)) return;
  const untilMs = type === 'ban' || durationMinutes <= 0 ? 0 : Date.now() + durationMinutes * 60_000;
  await setDoc(doc(db, 'chatSanctions', targetUid), {
    uid: targetUid,
    username: username.slice(0, 32),
    type,
    reason: reason.trim().slice(0, 200),
    untilMs,
    createdBy: fbUser.uid,
    createdAt: serverTimestamp(),
  });
}

export async function liftChatSanction(targetUid: string): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !isOwnerEmail(fbUser.email) || !VALID_ID.test(targetUid)) return;
  await deleteDoc(doc(db, 'chatSanctions', targetUid));
}

export async function submitChatReport(params: {
  targetUid: string;
  msgId: string;
  roomId: string;
  textSnippet: string;
  reason: string;
}): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) throw new Error('Sign in required.');
  const reportId = `cr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  await setDoc(doc(db, 'chatReports', reportId), {
    reporterUid: fbUser.uid,
    targetUid: params.targetUid,
    msgId: params.msgId,
    roomId: params.roomId.slice(0, 260),
    textSnippet: params.textSnippet.slice(0, 300),
    reason: params.reason.trim().slice(0, 300) || 'Inappropriate message',
    resolved: false,
    createdAt: serverTimestamp(),
  });
}

export function subscribeChatReports(onItems: (items: ChatReport[]) => void): () => void {
  const q = query(collection(db, 'chatReports'), orderBy('createdAt', 'desc'), limit(60));
  return onSnapshot(
    q,
    (snap) => {
      const items: ChatReport[] = snap.docs.map((docSnap) => {
        const d = docSnap.data() as Record<string, unknown>;
        return {
          id: docSnap.id,
          reporterUid: typeof d.reporterUid === 'string' ? d.reporterUid : '',
          targetUid: typeof d.targetUid === 'string' ? d.targetUid : '',
          msgId: typeof d.msgId === 'string' ? d.msgId : '',
          roomId: typeof d.roomId === 'string' ? d.roomId : 'group',
          textSnippet: typeof d.textSnippet === 'string' ? d.textSnippet : '',
          reason: typeof d.reason === 'string' ? d.reason : '',
          resolved: d.resolved === true,
          createdAt: toIso(d.createdAt),
        };
      });
      onItems(items);
    },
    () => {}
  );
}

export async function resolveChatReport(reportId: string): Promise<void> {
  if (!VALID_ID.test(reportId)) return;
  await updateDoc(doc(db, 'chatReports', reportId), { resolved: true });
}

export async function deleteChatReport(reportId: string): Promise<void> {
  if (!VALID_ID.test(reportId)) return;
  await deleteDoc(doc(db, 'chatReports', reportId));
}

// ---------------- Lightweight Global Unread Counter ----------------
export function subscribeUnreadChatCount(
  myUid: string,
  onCount: (count: number) => void
): () => void {
  if (!VALID_ID.test(myUid)) return () => {};
  let directUnread = 0;
  let groupUnread = 0;
  const emit = () => onCount(directUnread + groupUnread);

  const u1 = onSnapshot(
    query(
      collection(db, 'directThreads'),
      where('participants', 'array-contains', myUid),
      limit(50)
    ),
    (snap) => {
      directUnread = snap.docs.reduce((acc, d) => {
        const data = d.data() as Record<string, unknown>;
        const mine = data.participantA === myUid ? Number(data.unreadA) : Number(data.unreadB);
        return acc + (Number.isFinite(mine) && mine > 0 ? Math.floor(mine) : 0);
      }, 0);
      emit();
    },
    () => {}
  );

  const u2 = onSnapshot(
    query(collection(db, 'groupChat'), orderBy('createdAt', 'desc'), limit(20)),
    (snap) => {
      const lastReadMs = getGroupLastReadMs();
      groupUnread = snap.docs.filter((d) => {
        const data = d.data() as Record<string, unknown>;
        if (data.uid === myUid) return false;
        const ms = new Date(toIso(data.createdAt)).getTime();
        return Number.isFinite(ms) && ms > lastReadMs;
      }).length;
      emit();
    },
    () => {}
  );

  return () => {
    u1();
    u2();
  };
}

