import { useEffect, useState } from 'react';
import { Award, Crown, Medal, Shield, Trophy } from 'lucide-react';
import { AuthUser, Lang, LeaderboardEntry } from '../types/steamdrop';
import { apiRequest } from '../lib/api';
import { auth, loadPublicProfilesFromFirestore } from '../lib/firebase';
import { ProfileBadgeIcon, UserAvatar, getNameTextClass, getNameTextStyle } from '../lib/nameStyles';
import { AnimatedNumber, ScrollReveal } from '../components/MotionPrimitives';

interface LeaderboardPageProps {
  lang?: Lang;
  currentUser?: AuthUser;
  onOpenProfile?: (userId: string) => void;
}

export function LeaderboardPage({ lang = 'en', currentUser, onOpenProfile }: LeaderboardPageProps) {
  const ar = lang === 'ar';
  const [top10, setTop10] = useState<LeaderboardEntry[]>([]);
  const [me, setMe] = useState<LeaderboardEntry | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest<{
        top10: LeaderboardEntry[];
        myPosition: {
          rank: number;
          id: string;
          username: string;
          displayName?: string;
          avatarUrl?: string;
          avatarFrame?: string;
          xp: number;
        } | null;
      }>('/api/leaderboard').catch(() => ({ top10: [] as LeaderboardEntry[], myPosition: null })),
      loadPublicProfilesFromFirestore().catch(() => ({})),
    ])
      .then(([data, cloudProfiles]) => {
        if (!active) return;

        // Single source of truth: merge server + Firestore profiles keeping the highest real XP
        const mergedMap = new Map<string, LeaderboardEntry>();

        for (const entry of data.top10 || []) {
          const level = Math.max(1, Number(entry.level) || 1);
          const xp = Math.max(1, Number(entry.xp) || 1, level > 1 ? (level - 1) * 100 : 1);
          mergedMap.set(entry.id, {
            ...entry,
            xp,
            level: Math.max(level, Math.floor(xp / 100) + 1),
          });
        }

        for (const [uid, cp] of Object.entries(cloudProfiles)) {
          const cpLevel = Math.max(1, Number(cp.level) || 1);
          const cpXp = Math.max(1, Number(cp.xp) || 1, cpLevel > 1 ? (cpLevel - 1) * 100 : 1);
          const existing = mergedMap.get(uid);
          if (!existing) {
            mergedMap.set(uid, {
              rank: 0,
              id: uid,
              username: cp.username || 'Member',
              displayName: cp.displayName || '',
              avatarUrl: cp.avatarUrl || '',
              avatarFrame: cp.plan && cp.plan !== 'free' ? cp.avatarFrame || '' : '',
              xp: cpXp,
              level: Math.max(cpLevel, Math.floor(cpXp / 100) + 1),
              plan: cp.plan || 'free',
              role: cp.role || 'user',
              nameColor: cp.nameColor || '#E2E8F0',
              badge: cp.badge || '',
            });
          } else {
            const bestXp = Math.max(existing.xp, cpXp);
            const bestLevel = Math.max(existing.level, cpLevel, Math.floor(bestXp / 100) + 1);
            const nextPlan = cp.plan || existing.plan;
            mergedMap.set(uid, {
              ...existing,
              xp: bestXp,
              level: bestLevel,
              plan: nextPlan,
              displayName: cp.displayName || existing.displayName || '',
              avatarUrl: cp.avatarUrl || existing.avatarUrl || '',
              avatarFrame: nextPlan && nextPlan !== 'free' ? cp.avatarFrame || existing.avatarFrame || '' : '',
              nameColor:
                cp.nameColor && cp.nameColor !== '#E2E8F0'
                  ? cp.nameColor
                  : existing.nameColor || '#E2E8F0',
              badge: cp.badge ?? existing.badge ?? '',
            });
          }
        }

        // Guarantee the signed-in user is also in the unified sorted array so ranks can never disagree
        const myUid = currentUser?.id || auth.currentUser?.uid || data.myPosition?.id;
        if (myUid && currentUser) {
          const uLevel = Math.max(1, Number(currentUser.level) || 1);
          const uXp = Math.max(1, Number(currentUser.xp) || 1, uLevel > 1 ? (uLevel - 1) * 100 : 1);
          const existingMe = mergedMap.get(myUid);
          if (!existingMe) {
            mergedMap.set(myUid, {
              rank: 0,
              id: myUid,
              username: currentUser.username,
              displayName: currentUser.displayName || '',
              avatarUrl: currentUser.avatarUrl || '',
              avatarFrame: currentUser.plan !== 'free' ? currentUser.avatarFrame || '' : '',
              xp: uXp,
              level: Math.max(uLevel, Math.floor(uXp / 100) + 1),
              plan: currentUser.plan || 'free',
              role: currentUser.role || 'user',
              nameColor: currentUser.nameColor || '#E2E8F0',
              badge: currentUser.badge || '',
            });
          } else {
            const bestXp = Math.max(existingMe.xp, uXp);
            mergedMap.set(myUid, {
              ...existingMe,
              xp: bestXp,
              level: Math.max(existingMe.level, uLevel, Math.floor(bestXp / 100) + 1),
              displayName: currentUser.displayName || existingMe.displayName,
              avatarUrl: currentUser.avatarUrl || existingMe.avatarUrl,
              avatarFrame: currentUser.plan !== 'free' ? currentUser.avatarFrame || existingMe.avatarFrame || '' : '',
              nameColor:
                currentUser.nameColor && currentUser.nameColor !== '#E2E8F0'
                  ? currentUser.nameColor
                  : existingMe.nameColor,
              badge: currentUser.badge ?? existingMe.badge,
            });
          }
        }

        // Deterministic sort + sequential rank assignment
        const sorted = Array.from(mergedMap.values())
          .sort(
            (a, b) =>
              b.xp - a.xp ||
              b.level - a.level ||
              (a.username || '').localeCompare(b.username || '') ||
              a.id.localeCompare(b.id)
          )
          .map((e, idx) => ({ ...e, rank: idx + 1 }));

        setTop10(sorted.slice(0, 10));

        // Always derive "Your Position" from the exact same sorted list
        const myUsernameLower = (currentUser?.username || data.myPosition?.username || '').toLowerCase();
        const foundMe =
          (myUid ? sorted.find((e) => e.id === myUid) : undefined) ||
          (myUsernameLower
            ? sorted.find((e) => (e.username || '').toLowerCase() === myUsernameLower)
            : undefined) ||
          null;

        setMe(foundMe);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [currentUser]);

  const first = top10[0];
  const second = top10[1];
  const third = top10[2];
  const rest = top10.slice(3);

  const renderPodiumSlot = (entry: LeaderboardEntry, place: 1 | 2 | 3) => {
    const shownName = entry.displayName || entry.username;
    const isMe = me?.id === entry.id;
    const isGold = place === 1;
    const isSilver = place === 2;

    const ringClass = isGold
      ? 'from-[#F5B731] via-amber-200 to-[#F59E0B] shadow-[0_10px_28px_-6px_rgba(245,183,49,0.6)]'
      : isSilver
      ? 'from-slate-200 via-slate-400 to-slate-300 shadow-[0_8px_22px_-8px_rgba(148,163,184,0.45)]'
      : 'from-amber-600 via-orange-400 to-amber-700 shadow-[0_8px_22px_-8px_rgba(234,88,12,0.45)]';

    const pedestalClass = isGold
      ? 'h-24 sm:h-28 border-[#F5B731]/55 bg-gradient-to-b from-[#F5B731]/22 via-[#F5B731]/10 to-transparent'
      : isSilver
      ? 'h-18 sm:h-22 border-slate-400/45 bg-gradient-to-b from-slate-300/18 via-slate-400/8 to-transparent'
      : 'h-14 sm:h-18 border-orange-400/45 bg-gradient-to-b from-orange-400/18 via-orange-500/8 to-transparent';

    return (
      <button
        key={entry.id}
        type="button"
        onClick={() => onOpenProfile?.(entry.id)}
        style={{ animationDelay: isGold ? '80ms' : isSilver ? '160ms' : '220ms' }}
        className={`sd-podium-rise sd-press group flex min-w-0 flex-1 flex-col items-center ${
          isGold ? 'order-2 z-10' : isSilver ? 'order-1' : 'order-3'
        }`}
      >
        <div className="mb-2 flex h-6 items-center justify-center">
          {isGold ? (
            <Crown className="sd-float-gentle h-6 w-6 text-[#F5B731] drop-shadow-[0_0_8px_rgba(245,183,49,0.7)]" />
          ) : isSilver ? (
            <Medal className="h-5 w-5 text-slate-300" />
          ) : (
            <Award className="h-5 w-5 text-orange-400" />
          )}
        </div>

        <div className={`rounded-full bg-gradient-to-br p-[2.5px] transition-transform duration-200 group-hover:scale-105 ${ringClass}`}>
          <UserAvatar
            name={shownName}
            avatarUrl={entry.avatarUrl}
            avatarFrame={entry.plan !== 'free' ? entry.avatarFrame : undefined}
            sizeClass={isGold ? 'h-12 w-12 text-sm sm:h-16 sm:w-16 sm:text-lg' : 'h-10 w-10 text-xs sm:h-14 sm:w-14 sm:text-sm'}
            className="ring-2 ring-white dark:ring-[#0F1624]"
          />
        </div>

        <p className="mt-2 flex w-full max-w-full items-center justify-center gap-1 overflow-hidden px-0.5 text-center text-[11px] font-extrabold sm:px-1 sm:text-sm">
          <span
            className={`min-w-0 truncate ${getNameTextClass(entry.nameColor)}`}
            style={getNameTextStyle(entry.nameColor)}
          >
            {shownName}
          </span>
          <ProfileBadgeIcon badge={entry.badge} className="h-3.5 w-3.5 shrink-0" />
        </p>

        <p className="mt-0.5 font-mono text-[11px] font-bold text-[#0D9488] dark:text-[#45E6C6] sm:text-xs">
          <AnimatedNumber value={entry.xp} /> XP
        </p>

        <div
          className={`mt-2 flex w-full flex-col items-center justify-center rounded-t-2xl border-x border-t ${pedestalClass} ${
            isMe ? 'ring-1 ring-[#14C8A5]/50' : ''
          }`}
        >
          <span
            className={`font-display text-xl font-black sm:text-2xl ${
              isGold
                ? 'text-amber-500 dark:text-[#F5B731]'
                : isSilver
                ? 'text-slate-500 dark:text-slate-200'
                : 'text-orange-500 dark:text-orange-300'
            }`}
          >
            #{place}
          </span>
          <span className="font-mono text-[10px] font-semibold text-slate-500 dark:text-slate-400">
            Lv.{entry.level}
          </span>
        </div>
      </button>
    );
  };

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 overflow-x-clip px-3 pb-6 pt-4 sm:px-6 sm:pt-6">
      <div className="sd-fade-up text-center">
        <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#F5B731]/22 to-[#8B5CF6]/18 text-[#F5B731] ring-1 ring-[#F5B731]/35">
          <Trophy className="h-6 w-6" strokeWidth={2} />
        </div>
        <h1 className="font-display text-2xl font-extrabold text-slate-900 dark:text-white sm:text-3xl">
          {ar ? 'لوحة المتصدرين' : 'Top 10 Leaderboard'}
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          {ar
            ? 'ترتيب حقيقي وموحد للمستخدمين المسجلين حسب الـ XP'
            : 'Real unified ranking of registered players by total XP'}
        </p>
      </div>

      {loading ? (
        <div className="space-y-4">
          <div className="flex items-end gap-2.5 px-2 pt-4">
            <div className="sd-shimmer h-36 flex-1 rounded-2xl" />
            <div className="sd-shimmer h-44 flex-1 rounded-2xl" />
            <div className="sd-shimmer h-32 flex-1 rounded-2xl" />
          </div>
          <div className="sd-surface space-y-2 rounded-2xl p-4">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="sd-shimmer h-12 rounded-xl" />
            ))}
          </div>
        </div>
      ) : top10.length === 0 ? (
        <div className="sd-surface rounded-2xl px-6 py-12 text-center">
          <Trophy className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-3 text-sm font-semibold text-slate-500 dark:text-slate-400">
            {ar ? 'لا يوجد مستخدمون في القائمة بعد.' : 'No ranked members yet.'}
          </p>
        </div>
      ) : (
        <>
          {/* Top-3 Podium */}
          {first && (
            <div className="sd-surface overflow-hidden rounded-2xl px-3 pt-5 sm:px-6 sm:pt-6">
              <div className="mx-auto flex max-w-xl items-end justify-center gap-2 sm:gap-4">
                {second && renderPodiumSlot(second, 2)}
                {renderPodiumSlot(first, 1)}
                {third && renderPodiumSlot(third, 3)}
              </div>
            </div>
          )}

          {/* Ranks #4 - #10 List */}
          <ScrollReveal>
            <div className="sd-surface overflow-hidden rounded-2xl">
              {rest.length > 0 && (
                <>
                  <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 text-xs font-bold text-slate-500 dark:border-white/[0.08] dark:text-slate-400 sm:px-5">
                    <span className="flex items-center gap-4 sm:gap-6">
                      <span>{ar ? 'الترتيب' : 'Rank'}</span>
                      <span>{ar ? 'اللاعب' : 'Player'}</span>
                    </span>
                    <span>XP</span>
                  </div>

                  <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                    {rest.map((entry) => {
                      const shownName = entry.displayName || entry.username;
                      const isMe = me?.id === entry.id;
                      return (
                        <button
                          key={entry.id}
                          type="button"
                          onClick={() => onOpenProfile?.(entry.id)}
                          className={`sd-press flex w-full items-center justify-between gap-2 px-4 py-3 text-start transition-colors sm:px-5 sm:py-3.5 ${
                            isMe
                              ? 'bg-[#14C8A5]/10 hover:bg-[#14C8A5]/15'
                              : 'hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                          }`}
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-3 sm:gap-4">
                            <span className="w-7 shrink-0 text-center font-mono text-sm font-extrabold text-slate-400">
                              #{entry.rank}
                            </span>

                            <UserAvatar
                              name={shownName}
                              avatarUrl={entry.avatarUrl}
                              avatarFrame={entry.plan !== 'free' ? entry.avatarFrame : undefined}
                              sizeClass="h-9 w-9 text-xs"
                              className="ring-1 ring-[#A78BFA]/35"
                            />

                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`truncate font-bold text-slate-900 dark:text-white ${getNameTextClass(entry.nameColor)}`}
                                  style={getNameTextStyle(entry.nameColor)}
                                >
                                  {shownName}
                                </span>
                                <ProfileBadgeIcon badge={entry.badge} className="h-3.5 w-3.5 shrink-0" />
                                {entry.role === 'admin' && (
                                  <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-500 ring-1 ring-amber-400/35">
                                    <Shield className="h-2.5 w-2.5" /> ADMIN
                                  </span>
                                )}
                                {entry.role === 'mod' && (
                                  <span className="inline-flex items-center gap-0.5 rounded-full bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-bold text-violet-400 ring-1 ring-violet-400/35">
                                    <Shield className="h-2.5 w-2.5" /> MOD
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] font-semibold text-slate-400">Lv.{entry.level}</p>
                            </div>
                          </div>

                          <span className="shrink-0 font-mono text-sm font-bold text-[#0D9488] dark:text-[#45E6C6]">
                            {entry.xp.toLocaleString()}{' '}
                            <span className="text-xs font-normal text-slate-400">XP</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              {/* Unified Your Position — ALWAYS matches the list */}
              {me && (
                <button
                  type="button"
                  onClick={() => onOpenProfile?.(me.id)}
                  className={`block w-full bg-gradient-to-r from-[#14C8A5]/12 via-transparent to-[#8B5CF6]/12 text-start transition-colors hover:from-[#14C8A5]/18 hover:to-[#8B5CF6]/18 ${
                    rest.length > 0 ? 'border-t border-[#14C8A5]/30' : ''
                  }`}
                >
                  <p className="py-1.5 text-center text-[10.5px] font-extrabold uppercase tracking-wider text-[#0D9488] dark:text-[#5CF2D6]">
                    {ar ? 'مركزك الحالي' : 'Your Position'}
                  </p>
                  <div className="flex items-center justify-between gap-2 border-t border-slate-200/70 px-4 py-3 dark:border-white/[0.08] sm:px-5 sm:py-3.5">
                    <div className="flex min-w-0 flex-1 items-center gap-3 sm:gap-4">
                      <span className="w-8 shrink-0 text-center font-mono text-sm font-extrabold text-[#0D9488] dark:text-[#45E6C6]">
                        #{me.rank}
                      </span>
                      <UserAvatar
                        name={me.displayName || me.username}
                        avatarUrl={me.avatarUrl}
                        avatarFrame={me.plan !== 'free' ? me.avatarFrame : undefined}
                        sizeClass="h-9 w-9 text-xs"
                        className="ring-2 ring-[#14C8A5]/45"
                      />
                      <div className="min-w-0">
                        <p className="flex items-center gap-1.5 truncate text-sm font-extrabold">
                          <span
                            className={`truncate ${getNameTextClass(me.nameColor)}`}
                            style={getNameTextStyle(me.nameColor)}
                          >
                            {me.displayName || me.username}
                          </span>
                          <span className="shrink-0 text-xs font-medium text-slate-400">
                            {ar ? '(أنت)' : '(you)'}
                          </span>
                        </p>
                        <p className="text-[11px] font-semibold text-slate-400">Lv.{me.level}</p>
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-sm font-extrabold text-[#0D9488] dark:text-[#45E6C6]">
                      <AnimatedNumber value={me.xp} />{' '}
                      <span className="text-xs font-normal text-slate-400">XP</span>
                    </span>
                  </div>
                </button>
              )}
            </div>
          </ScrollReveal>
        </>
      )}
    </div>
  );
}
