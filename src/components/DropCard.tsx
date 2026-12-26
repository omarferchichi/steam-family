import { memo } from 'react';
import { Eye, Heart, MessageSquare, CheckCircle2, Crown, Coins, Gamepad2, Sparkles } from 'lucide-react';
import { DropItem } from '../types/steamdrop';
import { timeAgo } from '../lib/api';
import { ProfileBadgeIcon, UserAvatar, getNameTextClass, getNameTextStyle } from '../lib/nameStyles';

interface DropCardProps {
  drop: DropItem;
  onOpen: (id: string) => void;
  onOpenProfile?: (userId: string) => void;
  onToggleLike?: (drop: DropItem) => void;
}

export const DropCard = memo(function DropCard({ drop, onOpen, onOpenProfile, onToggleLike }: DropCardProps) {
  const shown = drop.games.slice(0, 2).join(' · ');
  const extra = Math.max(0, drop.gamesCount - 2);
  const publisherShownName = drop.publisherDisplayName || drop.publisherName;

  const isVip = drop.access === 'vip';
  const isPoints = !isVip && drop.pointsCost > 0;
  const isLike = !isVip && !isPoints && drop.unlockRequirement === 'like';

  const topAccentClass = isVip
    ? 'from-transparent via-[#F5B731] to-transparent'
    : isPoints
    ? 'from-transparent via-[#8B5CF6] to-transparent'
    : isLike
    ? 'from-transparent via-rose-400 to-transparent'
    : 'from-transparent via-[#14C8A5] to-transparent';

  const iconBoxClass = isVip
    ? 'bg-[#F5B731]/14 text-amber-600 ring-[#F5B731]/40 dark:text-[#FFD166]'
    : isPoints
    ? 'bg-[#8B5CF6]/14 text-violet-600 ring-[#8B5CF6]/40 dark:text-[#C4B5FD]'
    : isLike
    ? 'bg-rose-500/12 text-rose-600 ring-rose-500/35 dark:text-rose-300'
    : 'bg-[#14C8A5]/14 text-[#0D9488] ring-[#14C8A5]/35 dark:text-[#5CF2D6]';

  const badge = isVip ? (
    <span className="inline-flex items-center gap-1 rounded-full border border-[#F5B731]/45 bg-[#F5B731]/14 px-2.5 py-0.5 text-[11px] font-bold text-amber-600 dark:text-[#FFD166]">
      <Crown className="h-3 w-3" strokeWidth={2.2} />
      <span>VIP</span>
    </span>
  ) : isPoints ? (
    <span className="inline-flex items-center gap-1 rounded-full border border-[#8B5CF6]/45 bg-[#8B5CF6]/14 px-2.5 py-0.5 font-mono text-[11px] font-bold text-violet-600 tabular-nums dark:text-[#C4B5FD]">
      <Coins className="h-3 w-3" strokeWidth={2.2} />
      <span>{drop.pointsCost} pts</span>
    </span>
  ) : isLike ? (
    <span className="inline-flex items-center gap-1 rounded-full border border-rose-400/40 bg-rose-500/12 px-2.5 py-0.5 text-[11px] font-bold text-rose-600 dark:text-rose-300">
      <Heart className="h-3 w-3 fill-rose-400 text-rose-400" strokeWidth={2} />
      <span>Like</span>
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full border border-[#14C8A5]/45 bg-[#14C8A5]/12 px-2.5 py-0.5 text-[11px] font-bold text-[#0D9488] dark:text-[#5CF2D6]">
      <Sparkles className="h-3 w-3" strokeWidth={2} />
      <span>Free</span>
    </span>
  );

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpen(drop.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen(drop.id);
        }
      }}
      className={`sd-card-lift sd-hover-sheen group relative flex h-full w-full min-w-0 cursor-pointer flex-col gap-3 overflow-hidden rounded-2xl border bg-white p-4 text-start shadow-sm dark:bg-gradient-to-b dark:from-[#121B2E] dark:to-[#0C1320] sm:p-5 ${
        isVip
          ? 'border-amber-200 hover:border-[#F5B731]/70 dark:border-[#F5B731]/25 dark:hover:border-[#F5B731]/65'
          : 'border-slate-200 hover:border-[#14C8A5]/60 dark:border-[#A78BFA]/[0.14] dark:hover:border-[#14C8A5]/55'
      }`}
    >
      {/* Top accent line */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r opacity-75 transition-opacity duration-200 group-hover:opacity-100 ${topAccentClass}`}
      />

      {/* Top row: simple icon + badge + timestamp */}
      <div className="relative z-10 flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ring-1 transition-transform duration-200 group-hover:scale-105 ${iconBoxClass}`}
          >
            {isVip ? (
              <Crown className="h-4 w-4" strokeWidth={2} />
            ) : isPoints ? (
              <Coins className="h-4 w-4" strokeWidth={2} />
            ) : (
              <Gamepad2 className="h-4 w-4" strokeWidth={2} />
            )}
          </span>
          {badge}
          {drop.steamVerified && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0D9488] dark:text-[#5CF2D6]">
              <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2.2} />
              <span>Verified</span>
            </span>
          )}
        </div>
        <span className="shrink-0 whitespace-nowrap font-mono text-[11px] text-slate-400 tabular-nums">
          {timeAgo(drop.createdAt)}
        </span>
      </div>

      {/* Title & description — wraps cleanly on 2 lines, never awkward truncation */}
      <div className="relative z-10 min-w-0 space-y-1.5">
        <h3 className="line-clamp-2 break-words font-display text-[16.5px] font-bold leading-snug tracking-tight text-slate-900 transition-colors group-hover:text-[#0D9488] dark:text-white dark:group-hover:text-[#45E6C6]">
          {drop.title}
        </h3>
        {drop.description && (
          <p className="line-clamp-2 break-words text-[13px] leading-relaxed text-slate-600 dark:text-slate-300/80">
            {drop.description}
          </p>
        )}
      </div>

      {/* Games summary + sales */}
      <div className="relative z-10 flex items-center justify-between gap-2 text-xs">
        <p className="min-w-0 truncate font-semibold text-violet-600 dark:text-[#C4B5FD]">
          {shown}
          {extra > 0 ? ` · +${extra}` : ''}
        </p>
        {(drop.salesCount ?? 0) > 0 && (
          <span className="shrink-0 font-mono text-[11px] font-semibold text-amber-500 tabular-nums dark:text-[#FFD166]">
            {drop.salesCount} sold
          </span>
        )}
      </div>

      {/* Publisher & metrics footer */}
      <div className="relative z-10 mt-auto flex items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-white/[0.08] dark:text-slate-400">
        <button
          type="button"
          onClick={(e) => {
            if (!onOpenProfile) return;
            e.stopPropagation();
            onOpenProfile(drop.publisherId);
          }}
          className="group/pub flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden rounded-md py-0.5 text-start transition-colors hover:text-slate-900 dark:hover:text-white sm:gap-2"
        >
          <UserAvatar
            name={publisherShownName}
            avatarUrl={drop.publisherAvatarUrl || drop.steamAvatarUrl}
            avatarFrame={drop.publisherAvatarFrame}
            sizeClass="h-6 w-6 text-[10px]"
            className="shrink-0 ring-1 ring-[#14C8A5]/35"
          />
          <span
            className={`min-w-0 truncate font-bold group-hover/pub:underline ${getNameTextClass(drop.publisherColor)}`}
            style={getNameTextStyle(drop.publisherColor)}
          >
            {publisherShownName}
          </span>
          <ProfileBadgeIcon badge={drop.publisherBadge} className="h-3.5 w-3.5 shrink-0" />
          <span className="shrink-0 font-mono text-[10.5px] text-slate-400 tabular-nums max-[400px]:hidden">
            Lv.{drop.publisherLevel}
          </span>
        </button>

        <div className="flex shrink-0 items-center gap-1.5 font-mono text-[11px] tabular-nums sm:gap-2">
          <span className="inline-flex items-center gap-1">
            <Eye className="h-3.5 w-3.5" strokeWidth={1.85} />
            {drop.views}
          </span>
          <span className="inline-flex items-center gap-1">
            <MessageSquare className="h-3.5 w-3.5" strokeWidth={1.85} />
            {drop.commentsCount}
          </span>
          {onToggleLike ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleLike(drop);
              }}
              aria-label={drop.likedByMe ? 'Unlike' : 'Like'}
              className={`sd-press inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold transition-colors ${
                drop.likedByMe
                  ? 'bg-rose-500/18 text-rose-500 ring-1 ring-rose-500/30 dark:text-rose-300'
                  : 'hover:bg-rose-500/12 hover:text-rose-400'
              }`}
            >
              <Heart
                className={`h-3.5 w-3.5 ${drop.likedByMe ? 'sd-heart-pop fill-rose-500 text-rose-500' : ''}`}
                strokeWidth={1.85}
              />
              <span>{drop.likesCount}</span>
            </button>
          ) : (
            <span className="inline-flex items-center gap-1">
              <Heart
                className={`h-3.5 w-3.5 ${drop.likedByMe ? 'fill-rose-500 text-rose-500' : ''}`}
                strokeWidth={1.85}
              />
              {drop.likesCount}
            </span>
          )}
        </div>
      </div>
    </div>
  );
});
