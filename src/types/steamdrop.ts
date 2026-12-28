export type Lang = 'en' | 'ar';
export type UserPlan = 'free' | 'premium' | 'pro';
export type AppPage =
  | 'home'
  | 'browse'
  | 'detail'
  | 'submit'
  | 'leaderboard'
  | 'giveaways'
  | 'store'
  | 'wheel'
  | 'premium'
  | 'profile'
  | 'edit-profile'
  | 'messages'
  | 'notifications'
  | 'invite'
  | 'owner-codes'
  | 'admin';

export interface AuthUser {
  id: string;
  email: string;
  username: string;
  displayName?: string;
  avatarUrl?: string;
  avatarFrame?: string;
  bannerUrl?: string;
  bannerStyle?: string;
  xp: number;
  level: number;
  points: number;
  plan: UserPlan;
  planUntil: string | null;
  role: 'user' | 'mod' | 'admin';
  nameColor: string;
  badge: string;
  bio: string;
  createdAt: string;
  unlocksToday: number;
  spinsToday?: number;
  storeAdsToday?: number;
  referralCode?: string;
  referredBy?: string | null;
  referralsCount?: number;
  referralPointsEarned?: number;
}

export interface DropItem {
  id: string;
  title: string;
  description: string;
  games: string[];
  gamesCount: number;
  pointsCost: number;
  unlockRequirement: 'login' | 'like' | 'comment' | 'vip';
  access: 'free' | 'vip';
  status: 'active' | 'disabled';
  pinned: boolean;
  publisherId: string;
  publisherName: string;
  publisherDisplayName?: string;
  publisherAvatarUrl?: string;
  publisherAvatarFrame?: string;
  publisherLevel: number;
  publisherRole: 'user' | 'mod' | 'admin';
  publisherColor: string;
  publisherBadge: string;
  publisherJoinedAt: string;
  publisherUploadsCount?: number;
  publisherTotalLikes?: number;
  views: number;
  likesCount: number;
  likedByMe: boolean;
  commentsCount: number;
  salesCount?: number;
  reportsCount: number;
  unlockedByMe: boolean;
  steamVerified: boolean;
  steamId64: string;
  steamPersonaName: string;
  steamProfileUrl: string;
  steamAvatarUrl: string;
  steamPrivacy: string;
  vacBanned: boolean;
  instructions: string;
  credentialsAvailable?: boolean;
  createdAt: string;
}

export interface DropComment {
  id: string;
  dropId: string;
  uid: string;
  username: string;
  displayName?: string;
  avatarUrl?: string;
  avatarFrame?: string;
  level: number;
  role: 'user' | 'mod' | 'admin';
  nameColor: string;
  badge: string;
  text: string;
  parentId: string | null;
  likesCount: number;
  likedByMe: boolean;
  createdAt: string;
}

export interface VerifiedSteamProfile {
  exists: boolean;
  steamId64: string;
  personaName: string;
  profileUrl: string;
  avatarUrl: string;
  privacyState: string;
  onlineState: string;
  vacBanned: boolean;
  tradeBanState: string;
  isLimitedAccount: boolean;
  queryNormalized: string;
}

export interface LeaderboardEntry {
  rank: number;
  id: string;
  username: string;
  displayName?: string;
  avatarUrl?: string;
  avatarFrame?: string;
  xp: number;
  level: number;
  role: 'user' | 'mod' | 'admin';
  nameColor: string;
  badge: string;
  plan: UserPlan;
}

export interface GiveawayItem {
  id: string;
  title: string;
  description: string;
  prize: string;
  status: 'active' | 'ended';
  entriesCount: number;
  maxEntries: number;
  enteredByMe: boolean;
  endsAt: string;
  taskLabel: string;
  taskUrl: string;
  requiresCode: boolean;
  winner: string | null;
  imageUrl?: string;
}

export interface StoreProduct {
  id: string;
  title: string;
  category: string;
  pricePoints: number;
  inStock: boolean;
  stockCount: number;
  rating: number;
  gradient: string;
  tag: string;
  description: string;
  imageUrl?: string;
}

export interface DirectMessage {
  id: string;
  fromUid: string;
  fromName: string;
  toUid: string;
  text: string;
  createdAt: string;
  read: boolean;
}

export type ChatMsgType = 'text' | 'image' | 'voice' | 'sticker';

export const CHAT_REACTION_EMOJIS = ['❤️', '🔥', '😂', '👍', '🎮', '😮'] as const;
export type ChatReactionEmoji = (typeof CHAT_REACTION_EMOJIS)[number];

export interface GroupMessage {
  id: string;
  uid: string;
  username: string;
  displayName?: string;
  nameColor?: string;
  badge?: string;
  role: 'user' | 'mod' | 'admin';
  plan: UserPlan;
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
  edited?: boolean;
  editedAt?: string;
  createdAt: string;
  pending?: boolean;
}

export interface ChatReaction {
  id: string;
  msgId: string;
  uid: string;
  emoji: ChatReactionEmoji;
  createdAt: string;
}

export interface DirectThread {
  id: string;
  participants: [string, string];
  participantA: string;
  participantB: string;
  participantAName: string;
  participantBName: string;
  lastText: string;
  lastSenderUid: string;
  lastMsgType?: ChatMsgType;
  unreadA: number;
  unreadB: number;
  createdAt: string;
  updatedAt: string;
}

export interface DirectThreadMessage {
  id: string;
  uid: string;
  username: string;
  displayName?: string;
  role: 'user' | 'mod' | 'admin';
  plan: UserPlan;
  msgType?: ChatMsgType;
  text: string;
  mediaUrl?: string;
  audioDuration?: number;
  stickerId?: string;
  replyToId?: string;
  replyToName?: string;
  replyToText?: string;
  forwardedFrom?: string;
  read: boolean;
  edited?: boolean;
  editedAt?: string;
  createdAt: string;
  pending?: boolean;
}

export interface ChatPresence {
  uid: string;
  username: string;
  displayName?: string;
  role: 'user' | 'mod' | 'admin';
  plan: UserPlan;
  roomId: string;
  typingUntilMs: number;
  lastSeenAt: string;
}

export interface ChatModerationConfig {
  chatEnabled: boolean;
  slowModeSeconds: number;
  blockSuspiciousLinks: boolean;
  allowImages: boolean;
  allowVoice: boolean;
  allowStickers: boolean;
  allowMemberDelete: boolean;
  allowMemberEdit: boolean;
  maxMessageLength: number;
  noticeText: string;
  updatedBy: string;
  updatedAt: string;
}

export interface ChatSanction {
  uid: string;
  username?: string;
  type: 'mute' | 'ban';
  reason: string;
  untilMs: number;
  createdBy: string;
  createdAt: string;
}

export interface ChatReport {
  id: string;
  reporterUid: string;
  targetUid: string;
  msgId: string;
  roomId: string;
  textSnippet: string;
  reason: string;
  resolved: boolean;
  createdAt: string;
}

export type NotificationType =
  | 'drop_sale'
  | 'drop_buy'
  | 'store_buy'
  | 'premium_buy'
  | 'wheel_win'
  | 'ad_reward'
  | 'referral'
  | 'referral_welcome'
  | 'redeem_code'
  | 'drop_published'
  | 'welcome'
  | 'system'
  | 'store_order_admin';

export interface NotificationItem {
  id: string;
  uid: string;
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
  type?: NotificationType;
  actorUid?: string;
  actorName?: string;
  pointsDelta?: number;
  dropId?: string;
  itemTitle?: string;
  source?: 'cloud_notif' | 'cloud_order' | 'server';
}

export type ReferralQualificationStatus = 'pending_return' | 'qualified' | 'rejected';

export interface ReferralRecordItem {
  id: string;
  inviterUid: string;
  inviterName?: string;
  inviteeUid?: string;
  inviteeName: string;
  rewardPts: number;
  status: ReferralQualificationStatus;
  signupDayUtc?: string;
  qualifiedDayUtc?: string | null;
  qualifiedAt?: string | null;
  rejectReason?: string | null;
  createdAt: string;
}

export type ReferralPayoutStatus = 'pending' | 'paid' | 'rejected';

export interface ReferralPayoutItem {
  id: string;
  inviterUid: string;
  inviterName: string;
  inviterEmail?: string;
  cycleNumber: number;
  amountUsd: number;
  qualifiedCount: number;
  status: ReferralPayoutStatus;
  payoutMethod?: string;
  rejectReason?: string | null;
  createdAt: string;
  reviewedAt?: string | null;
  reviewedBy?: string | null;
}

export interface ReferralProgramStatus {
  referralCode: string;
  shareUrl: string;
  referralsCount: number;
  referralPointsEarned: number;
  inviterRewardPts: number;
  inviterRewardXp: number;
  inviteeRewardPts: number;
  inviteeRewardXp: number;
  referredByName: string | null;
  canClaimCode: boolean;
  // $2 per 1000 qualified referrals
  targetCount: number;
  rewardUsd: number;
  qualifiedInCycle: number;
  pendingReturnCount: number;
  rejectedCount: number;
  totalQualified: number;
  cyclesCompleted: number;
  pendingBalanceUsd: number;
  paidBalanceUsd: number;
  payoutMethod: string;
  recentReferrals: ReferralRecordItem[];
  payouts: ReferralPayoutItem[];
  user?: AuthUser;
}

export interface AdminReferralOverview {
  payouts: ReferralPayoutItem[];
  referrals: ReferralRecordItem[];
  summary: {
    totalReferrals: number;
    pendingReturnCount: number;
    qualifiedCount: number;
    rejectedCount: number;
    pendingPayoutsCount: number;
    pendingBalanceUsd: number;
    paidBalanceUsd: number;
  };
}
