import { useState } from 'react';
import {
  AtSign,
  Ban,
  Crown,
  ExternalLink,
  MessageSquare,
  Shield,
  ShieldCheck,
  VolumeX,
  X,
} from 'lucide-react';
import type { ChatSanction, Lang } from '../../types/steamdrop';
import type { RichChatMember } from '../../lib/chatService';
import {
  ProfileBadgeIcon,
  ProfileBanner,
  UserAvatar,
  getNameTextClass,
  getNameTextStyle,
} from '../../lib/nameStyles';

interface MemberCardModalProps {
  member: RichChatMember;
  lang: Lang;
  isMe: boolean;
  isAdmin: boolean;
  isOnline: boolean;
  activeSanction?: ChatSanction | null;
  onClose: () => void;
  onStartDm: (member: RichChatMember) => void;
  onMention?: (username: string) => void;
  onOpenProfile: (uid: string) => void;
  onSanction: (uid: string, username: string, type: 'mute' | 'ban', minutes: number, reason: string) => void;
  onLiftSanction: (uid: string) => void;
}

export function MemberCardModal({
  member,
  lang,
  isMe,
  isAdmin,
  isOnline,
  activeSanction,
  onClose,
  onStartDm,
  onMention,
  onOpenProfile,
  onSanction,
  onLiftSanction,
}: MemberCardModalProps) {
  const ar = lang === 'ar';
  const [reason, setReason] = useState('');
  const shownName = member.displayName || member.username;
  const isVip = member.plan === 'premium' || member.plan === 'pro';
  const xpInLevel = member.xp % 100;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4">
      <div className="fixed inset-0 bg-black/65 backdrop-blur-sm" onClick={onClose} />
      <div className="sd-pop-in relative z-10 w-full max-w-sm overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl dark:border-white/[0.1] dark:bg-[#0F1726] sm:rounded-3xl">
        {/* Banner */}
        <ProfileBanner
          bannerUrl={member.bannerUrl}
          bannerStyle={member.bannerStyle}
          isVip={isVip}
          className="h-24"
        >
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute end-3 top-3 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur hover:bg-black/65"
          >
            <X className="h-4 w-4" />
          </button>
        </ProfileBanner>

        {/* Body */}
        <div className="px-5 pb-5">
          <div className="-mt-10 mb-3 flex items-end justify-between">
            <div className="relative">
              <UserAvatar
                name={shownName}
                avatarUrl={member.avatarUrl}
                avatarFrame={isVip ? member.avatarFrame : undefined}
                sizeClass="h-20 w-20 text-xl"
                className="ring-4 ring-white dark:ring-[#0F1726]"
              />
              <span
                className={`absolute bottom-1 end-1 h-4 w-4 rounded-full ring-[3px] ring-white dark:ring-[#0F1726] ${
                  isOnline ? 'bg-emerald-400' : 'bg-slate-400'
                }`}
              />
            </div>

            <div className="flex flex-wrap justify-end gap-1.5 pb-1">
              {member.role === 'admin' && (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[10px] font-extrabold text-rose-500 dark:text-rose-300">
                  <Shield className="h-3 w-3" />
                  ADMIN
                </span>
              )}
              {isVip && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#F5B731]/20 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-600 dark:text-[#FFD166]">
                  <Crown className="h-3 w-3" />
                  {member.plan === 'pro' ? 'PRO' : 'VIP'}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <h3
              className={`truncate font-display text-xl font-extrabold ${getNameTextClass(member.nameColor)}`}
              style={getNameTextStyle(member.nameColor)}
            >
              {shownName}
            </h3>
            <ProfileBadgeIcon badge={member.badge} className="h-4 w-4 shrink-0" />
          </div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            @{member.username} · {isOnline ? (ar ? 'متصل الآن' : 'Online now') : ar ? 'غير متصل' : 'Offline'}
          </p>

          {member.bio && (
            <p className="mt-2.5 rounded-xl bg-slate-100 px-3 py-2 text-xs text-slate-700 dark:bg-white/[0.04] dark:text-slate-300">
              {member.bio}
            </p>
          )}

          {/* XP & Level */}
          <div className="mt-3 rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-white/[0.07] dark:bg-white/[0.03]">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="text-slate-700 dark:text-slate-200">
                {ar ? `المستوى ${member.level}` : `Level ${member.level}`}
              </span>
              <span className="font-mono text-[#0D9488] dark:text-[#45E6C6]">
                {member.xp.toLocaleString()} XP
              </span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-white/[0.08]">
              <div
                className="sd-xp-bar h-full rounded-full transition-all"
                style={{ width: `${Math.min(100, Math.max(6, xpInLevel))}%` }}
              />
            </div>
          </div>

          {/* Primary Actions */}
          <div className="mt-4 grid grid-cols-2 gap-2">
            {!isMe && (
              <button
                type="button"
                onClick={() => onStartDm(member)}
                className="sd-press inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#14C8A5] px-3 py-2.5 text-xs font-extrabold text-[#051318] shadow-sm hover:brightness-105"
              >
                <MessageSquare className="h-4 w-4" />
                {ar ? 'مراسلة خاصة' : 'Message'}
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenProfile(member.uid)}
              className={`sd-press inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-100 px-3 py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-200 dark:border-white/10 dark:bg-white/[0.06] dark:text-white dark:hover:bg-white/10 ${
                isMe ? 'col-span-2' : ''
              }`}
            >
              <ExternalLink className="h-4 w-4" />
              {ar ? 'عرض الملف' : 'View Profile'}
            </button>
            {!isMe && onMention && (
              <button
                type="button"
                onClick={() => onMention(member.username)}
                className="sd-press col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#14C8A5]/35 bg-[#14C8A5]/10 px-3 py-2 text-xs font-extrabold text-[#0D9488] hover:bg-[#14C8A5]/20 dark:text-[#45E6C6]"
              >
                <AtSign className="h-3.5 w-3.5" />
                {ar ? `منشن @${member.username}` : `Mention @${member.username}`}
              </button>
            )}
          </div>

          {/* Admin Moderation Controls */}
          {isAdmin && !isMe && member.role !== 'admin' && (
            <div className="mt-4 space-y-2 border-t border-slate-200 pt-3 dark:border-white/[0.08]">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-rose-400">
                {ar ? 'أدوات الإدارة' : 'Admin Moderation'}
              </p>

              {activeSanction ? (
                <div className="flex items-center justify-between gap-2 rounded-xl bg-rose-500/12 px-3 py-2 text-xs">
                  <span className="font-bold text-rose-400">
                    {activeSanction.type === 'ban'
                      ? ar
                        ? 'محظور من الشات'
                        : 'Banned from chat'
                      : ar
                      ? 'مكتوم مؤقتاً'
                      : 'Muted'}
                  </span>
                  <button
                    type="button"
                    onClick={() => onLiftSanction(member.uid)}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 px-2.5 py-1 font-bold text-emerald-400 hover:bg-emerald-500/30"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {ar ? 'رفع العقوبة' : 'Lift'}
                  </button>
                </div>
              ) : (
                <>
                  <input
                    type="text"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder={ar ? 'سبب الكتم أو الحظر (اختياري)' : 'Reason (optional)'}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-rose-400 dark:border-white/10 dark:bg-white/[0.04] dark:text-white"
                  />
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => onSanction(member.uid, member.username, 'mute', 10, reason)}
                      className="inline-flex items-center justify-center gap-1 rounded-xl bg-amber-500/15 py-2 text-[11px] font-bold text-amber-500 hover:bg-amber-500/25"
                    >
                      <VolumeX className="h-3.5 w-3.5" />
                      {ar ? 'كتم 10د' : 'Mute 10m'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onSanction(member.uid, member.username, 'mute', 60, reason)}
                      className="inline-flex items-center justify-center gap-1 rounded-xl bg-orange-500/15 py-2 text-[11px] font-bold text-orange-400 hover:bg-orange-500/25"
                    >
                      <VolumeX className="h-3.5 w-3.5" />
                      {ar ? 'كتم 1س' : 'Mute 1h'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onSanction(member.uid, member.username, 'ban', 0, reason)}
                      className="inline-flex items-center justify-center gap-1 rounded-xl bg-rose-500/15 py-2 text-[11px] font-bold text-rose-400 hover:bg-rose-500/25"
                    >
                      <Ban className="h-3.5 w-3.5" />
                      {ar ? 'حظر' : 'Ban'}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
