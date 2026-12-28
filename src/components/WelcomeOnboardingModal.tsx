import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  Loader2,
  Sparkles,
  Trash2,
  Upload,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import type { AuthUser, Lang } from '../types/steamdrop';
import { apiRequest } from '../lib/api';
import {
  auth,
  isUsernameTakenInFirestore,
  recordReferralInFirestore,
  recordReferralNotificationInFirestore,
  syncProfileFieldsToFirestore,
  syncUserStatsToFirestore,
} from '../lib/firebase';
import { UserAvatar } from '../lib/nameStyles';

const USERNAME_REGEX = /^[A-Za-z0-9._-]{3,24}$/;

interface WelcomeOnboardingModalProps {
  lang: Lang;
  user: AuthUser;
  onComplete: (updatedUser: AuthUser, notice?: string) => void;
}

function compressAvatarFile(file: File, ar: boolean): Promise<string> {
  return new Promise((resolve, reject) => {
    if (file.size > 5 * 1024 * 1024) {
      reject(new Error(ar ? 'حجم الصورة كبير جداً (الحد الأقصى 5MB).' : 'Image is too large (max 5MB).'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () =>
      reject(new Error(ar ? 'تعذّرت قراءة الصورة.' : 'Could not read image file.'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (file.type === 'image/gif') {
        if (file.size <= 490 * 1024 && result.startsWith('data:image/gif;base64,')) {
          resolve(result);
          return;
        }
        reject(
          new Error(
            ar
              ? 'ملف GIF أكبر من 490 كيلوبايت. اختر صورة أصغر.'
              : 'GIF is over 490 KB. Please choose a smaller file.'
          )
        );
        return;
      }
      const img = new Image();
      img.onerror = () =>
        reject(new Error(ar ? 'الملف المحدد ليس صورة صالحة.' : 'Selected file is not a valid image.'));
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error(ar ? 'تعذّرت معالجة الصورة.' : 'Could not process image.'));
          return;
        }
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        let encoded = canvas.toDataURL('image/webp', 0.85);
        if (!encoded.startsWith('data:image/webp;base64,')) {
          encoded = canvas.toDataURL('image/jpeg', 0.86);
        }
        resolve(encoded);
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
}

export function WelcomeOnboardingModal({ lang, user, onComplete }: WelcomeOnboardingModalProps) {
  const ar = lang === 'ar';
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [username, setUsername] = useState(user.username || '');
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl || '');
  const [friendCode, setFriendCode] = useState(() => {
    if (user.referredBy) return '';
    try {
      return (window.localStorage.getItem('sd_ref_code') || '').trim().toUpperCase();
    } catch {
      return '';
    }
  });
  const [usernameStatus, setUsernameStatus] = useState<'idle' | 'checking' | 'ok' | 'taken' | 'invalid'>('idle');
  const [processingImg, setProcessingImg] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cleanedUsername = username.trim();
  const isUnchangedUsername = cleanedUsername.toLowerCase() === (user.username || '').toLowerCase();

  // Live username availability check
  useEffect(() => {
    if (!cleanedUsername || isUnchangedUsername) {
      setUsernameStatus('idle');
      return;
    }
    if (!USERNAME_REGEX.test(cleanedUsername)) {
      setUsernameStatus('invalid');
      return;
    }
    let active = true;
    setUsernameStatus('checking');
    const timer = window.setTimeout(async () => {
      try {
        const taken = await isUsernameTakenInFirestore(cleanedUsername);
        if (active) setUsernameStatus(taken ? 'taken' : 'ok');
      } catch {
        if (active) setUsernameStatus('idle');
      }
    }, 350);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [cleanedUsername, isUnchangedUsername]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError(ar ? 'اختر ملف صورة صالحاً (JPG / PNG / WebP / GIF).' : 'Please select a valid image file.');
      return;
    }
    setError(null);
    setProcessingImg(true);
    try {
      const dataUrl = await compressAvatarFile(file, ar);
      setAvatarUrl(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : ar ? 'تعذّرت معالجة الصورة.' : 'Could not process image.');
    } finally {
      setProcessingImg(false);
    }
  };

  const handleSkip = () => {
    onComplete(user);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!USERNAME_REGEX.test(cleanedUsername)) {
      setError(
        ar
          ? 'اسم المستخدم يجب أن يكون من 3 إلى 24 حرفاً إنجليزياً أو أرقام أو (. _ -).'
          : 'Username must be 3–24 characters (letters, numbers, . _ -).'
      );
      return;
    }
    if (usernameStatus === 'taken') {
      setError(ar ? 'اسم المستخدم مستخدم بالفعل، اختر اسماً آخر.' : 'That username is already taken.');
      return;
    }

    setSaving(true);
    try {
      // Double-check username availability right before saving
      if (!isUnchangedUsername) {
        const takenNow = await isUsernameTakenInFirestore(cleanedUsername).catch(() => false);
        if (takenNow) {
          setUsernameStatus('taken');
          setError(ar ? 'اسم المستخدم مستخدم بالفعل، اختر اسماً آخر.' : 'That username is already taken.');
          setSaving(false);
          return;
        }
      }

      const profilePayload: Record<string, string> = {
        avatarUrl: avatarUrl.trim(),
      };
      if (!isUnchangedUsername) {
        profilePayload.username = cleanedUsername;
        profilePayload.displayName = cleanedUsername;
      }

      let nextUser: AuthUser = {
        ...user,
        ...(!isUnchangedUsername ? { username: cleanedUsername, displayName: cleanedUsername } : {}),
        avatarUrl: avatarUrl.trim(),
      };

      let serverOk = false;
      try {
        const res = await apiRequest<{ user: AuthUser }>('/api/profile', {
          method: 'PATCH',
          body: JSON.stringify(profilePayload),
        });
        nextUser = res.user;
        serverOk = true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.toLowerCase().includes('taken')) {
          setUsernameStatus('taken');
          setError(ar ? 'اسم المستخدم مستخدم بالفعل، اختر اسماً آخر.' : 'That username is already taken.');
          setSaving(false);
          return;
        }
      }

      let cloudOk = false;
      if (auth.currentUser) {
        cloudOk = await syncProfileFieldsToFirestore(auth.currentUser.uid, {
          username: !isUnchangedUsername ? cleanedUsername : undefined,
          previousUsername: !isUnchangedUsername ? user.username : undefined,
          displayName: !isUnchangedUsername ? cleanedUsername : undefined,
          avatarUrl: avatarUrl.trim(),
        });
      }

      if (!serverOk && !cloudOk) {
        throw new Error(ar ? 'تعذّر حفظ بياناتك. حاول مرة أخرى.' : 'Could not save your profile. Please retry.');
      }

      // Apply optional friend / invite code
      let notice: string | undefined;
      const trimmedCode = friendCode.trim().toUpperCase();
      if (trimmedCode && !nextUser.referredBy) {
        if (trimmedCode.length < 3) {
          setError(ar ? 'كود الصداقة قصير جداً.' : 'Friend code is too short.');
          setSaving(false);
          return;
        }
        try {
          const claimRes = await apiRequest<{
            inviterUid: string;
            inviterName: string;
            referralCode: string;
            status?: 'pending_return' | 'rejected';
            signupDayUtc?: string;
            emailHash?: string;
            deviceHash?: string;
            rejectReason?: string | null;
            ptsEarned: number;
            xpEarned: number;
            user: AuthUser;
          }>('/api/referrals/claim', {
            method: 'POST',
            body: JSON.stringify({ code: trimmedCode }),
          });
          if (claimRes.user) {
            nextUser = {
              ...nextUser,
              points: claimRes.user.points,
              xp: claimRes.user.xp,
              level: claimRes.user.level,
              referredBy: claimRes.user.referredBy,
            };
          }
          try {
            window.localStorage.removeItem('sd_ref_code');
          } catch {
            // ignore storage errors
          }
          await recordReferralInFirestore({
            inviterUid: claimRes.inviterUid,
            inviteeUid: nextUser.id,
            referralCode: claimRes.referralCode,
            inviteeName: nextUser.displayName || nextUser.username,
            status: claimRes.status,
            signupDayUtc: claimRes.signupDayUtc,
            emailHash: claimRes.emailHash,
            deviceHash: claimRes.deviceHash,
            rejectReason: claimRes.rejectReason,
          }).catch(() => {});

          if (claimRes.status !== 'rejected' && claimRes.ptsEarned > 0) {
            await recordReferralNotificationInFirestore({
              inviterUid: claimRes.inviterUid,
              inviterName: claimRes.inviterName,
              inviteeUid: nextUser.id,
              inviteeName: nextUser.displayName || nextUser.username,
              inviterPts: 15,
              inviteePts: claimRes.ptsEarned,
            }).catch(() => {});
            await syncUserStatsToFirestore(nextUser.id, {
              xp: nextUser.xp,
              level: nextUser.level,
              points: nextUser.points,
            }).catch(() => {});
            notice = ar
              ? `تم إعداد حسابك وربط كود ${claimRes.inviterName}! ربحت +${claimRes.ptsEarned} نقطة.`
              : `Profile ready! Linked ${claimRes.inviterName}'s code (+${claimRes.ptsEarned} pts).`;
          }
        } catch (err) {
          // Keep profile saved, let user fix or clear the invalid code
          setError(
            err instanceof Error
              ? err.message
              : ar
                ? 'كود الصداقة غير صالح.'
                : 'Invalid friend code.'
          );
          setSaving(false);
          return;
        }
      }

      onComplete(
        nextUser,
        notice || (ar ? 'أهلاً بك في Steam Family! تم حفظ حسابك بنجاح.' : 'Welcome to Steam Family! Your profile is set.')
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : ar ? 'حدث خطأ أثناء الحفظ.' : 'Could not save profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={ar ? 'إعداد حسابك الجديد' : 'Complete your new profile'}
      className="sd-backdrop-in fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#040811]/85 p-3 backdrop-blur-md sm:p-5"
    >
      <div className="sd-pop-in relative w-full max-w-md overflow-hidden rounded-3xl border border-[#14C8A5]/30 bg-gradient-to-b from-[#111A2C] to-[#0A111F] text-white shadow-[0_28px_70px_-20px_rgba(0,0,0,0.92)]">
        {/* Top glowing accent line */}
        <div
          aria-hidden="true"
          className="h-[2.5px] w-full bg-gradient-to-r from-[#14C8A5] via-[#38BDF8] to-[#F5B731]"
        />

        <button
          type="button"
          onClick={handleSkip}
          aria-label={ar ? 'تخطي' : 'Skip'}
          className="absolute end-3.5 top-4 inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-white/[0.05] text-slate-300 transition hover:border-white/30 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>

        <form onSubmit={handleSave} className="space-y-5 p-5 sm:p-6">
          {/* Header */}
          <div className="space-y-1.5 pe-8">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#14C8A5]/35 bg-[#14C8A5]/12 px-2.5 py-0.5 text-[11px] font-bold text-[#5CF2D6]">
              <Sparkles className="h-3 w-3" />
              <span>{ar ? 'خطوة سريعة بعد التسجيل' : 'Quick Profile Setup'}</span>
            </div>
            <h2 className="font-display text-xl font-extrabold tracking-tight text-white sm:text-2xl">
              {ar ? 'أهلاً بك! جهّز حسابك' : 'Welcome! Set up your profile'}
            </h2>
            <p className="text-xs leading-relaxed text-slate-300/90">
              {ar
                ? 'اختر اسم المستخدم، أضف صورة (أو تخطَّها)، وأدخل كود الصداقة إذا كان لديك.'
                : 'Choose a username, optionally add a photo, and enter a friend code if you have one.'}
            </p>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/12 px-3.5 py-2.5 text-xs font-bold text-rose-200">
              {error}
            </div>
          )}

          {/* Profile Photo (Optional) */}
          <div className="flex items-center gap-3.5 rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
            <div className="relative shrink-0">
              <UserAvatar
                name={cleanedUsername || user.username}
                avatarUrl={avatarUrl.trim() || undefined}
                sizeClass="h-14 w-14 text-lg"
              />
              {processingImg && (
                <div className="absolute inset-0 flex items-center justify-center rounded-full bg-black/60">
                  <Loader2 className="h-5 w-5 animate-spin text-[#14C8A5]" />
                </div>
              )}
            </div>

            <div className="min-w-0 flex-1 space-y-2">
              <p className="text-xs font-bold text-white">
                {ar ? 'صورة الحساب' : 'Profile Photo'}{' '}
                <span className="font-normal text-slate-400">
                  ({ar ? 'اختياري' : 'optional'})
                </span>
              </p>
              <div className="flex flex-wrap gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={processingImg}
                  onClick={() => fileInputRef.current?.click()}
                  className="sd-press inline-flex h-8 items-center gap-1.5 rounded-xl bg-[#14C8A5]/15 px-3 text-[11px] font-bold text-[#5CF2D6] ring-1 ring-[#14C8A5]/35 transition hover:bg-[#14C8A5]/25"
                >
                  {avatarUrl ? <Camera className="h-3.5 w-3.5" /> : <Upload className="h-3.5 w-3.5" />}
                  <span>{avatarUrl ? (ar ? 'تغيير الصورة' : 'Change') : ar ? 'رفع صورة' : 'Upload Photo'}</span>
                </button>
                {avatarUrl && (
                  <button
                    type="button"
                    onClick={() => setAvatarUrl('')}
                    className="inline-flex h-8 items-center gap-1 rounded-xl border border-white/15 bg-white/[0.04] px-2.5 text-[11px] font-semibold text-slate-300 transition hover:border-rose-400/40 hover:text-rose-300"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>{ar ? 'بدون صورة' : 'No Photo'}</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Username Input */}
          <label className="block space-y-1.5">
            <span className="flex items-center justify-between text-xs font-bold text-slate-200">
              <span className="inline-flex items-center gap-1.5">
                <User className="h-3.5 w-3.5 text-[#14C8A5]" />
                {ar ? 'اسم المستخدم (اليوزر)' : 'Username'}
              </span>
              {usernameStatus === 'checking' && (
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  {ar ? 'فحص...' : 'Checking...'}
                </span>
              )}
              {usernameStatus === 'ok' && (
                <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400">
                  <Check className="h-3 w-3" />
                  {ar ? 'متاح' : 'Available'}
                </span>
              )}
              {usernameStatus === 'taken' && (
                <span className="text-[11px] text-rose-400">
                  {ar ? 'مستخدم' : 'Taken'}
                </span>
              )}
              {usernameStatus === 'invalid' && (
                <span className="text-[11px] text-amber-400">
                  {ar ? 'حروف إنجليزية/أرقام (3-24)' : '3-24 chars (A-Z, 0-9, ._-)'}
                </span>
              )}
            </span>
            <input
              value={username}
              maxLength={24}
              dir="ltr"
              onChange={(e) => setUsername(e.target.value.replace(/\s+/g, ''))}
              placeholder={ar ? 'مثال: Omar_Pro' : 'e.g. Omar_Pro'}
              className="w-full rounded-xl border border-white/15 bg-[#070C17] px-3.5 py-2.5 text-sm font-semibold text-white placeholder:text-slate-500 outline-none transition focus:border-[#14C8A5]"
            />
          </label>

          {/* Friend / Invite Code Input */}
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-200">
              <UserPlus className="h-3.5 w-3.5 text-[#F5B731]" />
              {ar ? 'كود الصداقة / الدعوة' : 'Friend / Invite Code'}
              <span className="font-normal text-slate-400">
                ({ar ? 'اختياري' : 'optional'})
              </span>
            </span>

            {user.referredBy ? (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-bold text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>
                  {ar ? 'تم تطبيق كود الصديق بنجاح!' : 'Friend invite code applied!'}
                </span>
              </div>
            ) : (
              <>
                <input
                  value={friendCode}
                  maxLength={32}
                  dir="ltr"
                  onChange={(e) => setFriendCode(e.target.value.toUpperCase().replace(/[^A-Z0-9._-]/g, ''))}
                  placeholder={ar ? 'مثال: SD-AB12CD' : 'e.g. SD-AB12CD'}
                  className="w-full rounded-xl border border-white/15 bg-[#070C17] px-3.5 py-2.5 font-mono text-sm font-semibold uppercase tracking-wide text-white placeholder:font-sans placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-500 outline-none transition focus:border-[#F5B731]"
                />
                <p className="text-[11px] text-slate-400">
                  {ar
                    ? 'إذا دعاك صديق، اكتب كوده لتحصل على +10 نقاط و +15 XP فوراً.'
                    : 'Enter a friend’s code to claim +10 pts & +15 XP bonus.'}
                </p>
              </>
            )}
          </div>

          {/* Actions */}
          <div className="flex flex-col gap-2 pt-1 sm:flex-row">
            <button
              type="submit"
              disabled={saving || processingImg || usernameStatus === 'taken' || usernameStatus === 'invalid'}
              className="sd-btn-primary sd-press inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl px-5 text-sm font-extrabold disabled:opacity-50"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{ar ? 'حفظ والمتابعة' : 'Save & Continue'}</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSkip}
              className="inline-flex h-11 items-center justify-center rounded-xl border border-white/15 bg-white/[0.04] px-5 text-xs font-bold text-slate-300 transition hover:bg-white/[0.08] hover:text-white sm:text-sm"
            >
              {ar ? 'تخطي الآن' : 'Skip for now'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
