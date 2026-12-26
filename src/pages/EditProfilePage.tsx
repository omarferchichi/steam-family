import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  Crown,
  Image as ImageIcon,
  Link2,
  Loader2,
  Lock,
  Palette,
  Shield,
  Sparkles,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword } from 'firebase/auth';
import { AuthUser, Lang } from '../types/steamdrop';
import { apiRequest } from '../lib/api';
import { auth, mapFirebaseAuthError, syncProfileFieldsToFirestore } from '../lib/firebase';
import {
  BADGE_OPTIONS,
  NAME_COLOR_SWATCHES,
  ProfileBadgeIcon,
  ProfileBanner,
  STATIC_BANNER_PRESETS,
  UserAvatar,
  VIP_ANIMATED_BANNER_PRESETS,
  VIP_AVATAR_FRAMES,
  findAvatarFramePreset,
  getNameTextClass,
  getNameTextStyle,
  isAnimatedBannerUrl,
  isSharePageMediaUrl,
} from '../lib/nameStyles';

interface EditProfilePageProps {
  lang: Lang;
  user: AuthUser;
  onBack: () => void;
  onUserUpdated: (user: AuthUser) => void;
  onOpenPremium: () => void;
}

export function EditProfilePage({
  lang,
  user,
  onBack,
  onUserUpdated,
  onOpenPremium,
}: EditProfilePageProps) {
  const [tab, setTab] = useState<'customization' | 'security'>('customization');
  const [displayName, setDisplayName] = useState(user.displayName || '');
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl || '');
  const [avatarFrame, setAvatarFrame] = useState(user.avatarFrame || '');
  const [bannerUrl, setBannerUrl] = useState(user.bannerUrl || '');
  const [bannerStyle, setBannerStyle] = useState(user.bannerStyle || '');
  const [nameColor, setNameColor] = useState(user.nameColor || '#E2E8F0');
  const [badge, setBadge] = useState(user.badge || '');

  const [savingName, setSavingName] = useState(false);
  const [savingPic, setSavingPic] = useState(false);
  const [resolvingPicUrl, setResolvingPicUrl] = useState(false);
  const [savingFrame, setSavingFrame] = useState(false);
  const [resolvingFrameUrl, setResolvingFrameUrl] = useState(false);
  const [savingBanner, setSavingBanner] = useState(false);
  const [resolvingBannerUrl, setResolvingBannerUrl] = useState(false);
  const [savingPremium, setSavingPremium] = useState(false);
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [showFrameUrlInput, setShowFrameUrlInput] = useState(false);
  const [showBannerUrlInput, setShowBannerUrlInput] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const frameFileInputRef = useRef<HTMLInputElement | null>(null);
  const bannerFileInputRef = useRef<HTMLInputElement | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPass, setSavingPass] = useState(false);

  const isPremium = user.plan !== 'free';
  const shownName = displayName.trim() || user.displayName || user.username;
  const isDataUrl = avatarUrl.startsWith('data:image/');
  const isFrameDataUrl = avatarFrame.startsWith('data:image/');
  const isBannerDataUrl = bannerUrl.startsWith('data:image/');
  const hasActiveVipFrame = isPremium && Boolean(avatarFrame.trim());
  const hasActiveVipBanner = isPremium && VIP_ANIMATED_BANNER_PRESETS.some((p) => p.id === bannerStyle);

  const saveProfilePatch = async (
    payload: Record<string, unknown>,
    successMsg: string,
    setBusy: (v: boolean) => void
  ) => {
    setNotice(null);
    setError(null);
    setBusy(true);
    try {
      let nextUser: AuthUser = {
        ...user,
        ...(typeof payload.username === 'string' ? { username: payload.username } : {}),
        ...(typeof payload.displayName === 'string' ? { displayName: payload.displayName } : {}),
        ...(typeof payload.avatarUrl === 'string' ? { avatarUrl: payload.avatarUrl } : {}),
        ...(typeof payload.avatarFrame === 'string' ? { avatarFrame: payload.avatarFrame } : {}),
        ...(typeof payload.bannerUrl === 'string' ? { bannerUrl: payload.bannerUrl } : {}),
        ...(typeof payload.bannerStyle === 'string' ? { bannerStyle: payload.bannerStyle } : {}),
        ...(typeof payload.bio === 'string' ? { bio: payload.bio } : {}),
        ...(typeof payload.nameColor === 'string' ? { nameColor: payload.nameColor } : {}),
        ...(typeof payload.badge === 'string' ? { badge: payload.badge } : {}),
      };
      let serverOk = false;
      try {
        const res = await apiRequest<{ user: AuthUser }>('/api/profile', {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        nextUser = res.user;
        serverOk = true;
      } catch {
        // Fall through to direct Firestore persistence
      }
      let cloudOk = false;
      if (auth.currentUser) {
        cloudOk = await syncProfileFieldsToFirestore(auth.currentUser.uid, {
          username: typeof payload.username === 'string' ? nextUser.username : undefined,
          previousUsername: typeof payload.username === 'string' ? user.username : undefined,
          displayName: typeof payload.displayName === 'string' ? nextUser.displayName : undefined,
          avatarUrl: typeof payload.avatarUrl === 'string' ? nextUser.avatarUrl : undefined,
          avatarFrame: typeof payload.avatarFrame === 'string' ? nextUser.avatarFrame : undefined,
          bannerUrl: typeof payload.bannerUrl === 'string' ? nextUser.bannerUrl : undefined,
          bannerStyle: typeof payload.bannerStyle === 'string' ? nextUser.bannerStyle : undefined,
          bio: typeof payload.bio === 'string' ? nextUser.bio : undefined,
          nameColor: typeof payload.nameColor === 'string' ? nextUser.nameColor : undefined,
          badge: typeof payload.badge === 'string' ? nextUser.badge : undefined,
        });
      }
      if (!serverOk && !cloudOk) {
        throw new Error(lang === 'ar' ? 'تعذّر حفظ التعديلات. حاول مرة أخرى.' : 'Could not save changes. Please retry.');
      }
      onUserUpdated(nextUser);
      setNotice(successMsg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveDisplayName = () => {
    saveProfilePatch(
      { displayName: displayName.trim() },
      lang === 'ar' ? 'تم حفظ اسم العرض بنجاح.' : 'Display name saved.',
      setSavingName
    );
  };

  const handleSavePicture = () => {
    saveProfilePatch(
      { avatarUrl: avatarUrl.trim() },
      lang === 'ar' ? 'تم حفظ صورة الملف الشخصي.' : 'Profile picture saved.',
      setSavingPic
    );
  };

  const handleRemovePicture = () => {
    setAvatarUrl('');
    saveProfilePatch(
      { avatarUrl: '' },
      lang === 'ar' ? 'تم حذف صورة الملف الشخصي.' : 'Profile picture removed.',
      setSavingPic
    );
  };

  // Auto-resolve Tenor / Giphy / Imgur share links into direct CDN image/GIF URLs for profile pictures
  useEffect(() => {
    const trimmed = avatarUrl.trim();
    if (!trimmed || trimmed.startsWith('data:') || !isSharePageMediaUrl(trimmed)) {
      return;
    }
    let active = true;
    const timer = window.setTimeout(async () => {
      setResolvingPicUrl(true);
      try {
        const res = await apiRequest<{ url: string; resolved: boolean }>('/api/resolve-media-url', {
          method: 'POST',
          body: JSON.stringify({ url: trimmed }),
        });
        if (active && res.url && res.url !== trimmed) {
          setError(null);
          setAvatarUrl(res.url);
        }
      } catch {
        // Defer error message until user clicks Save
      } finally {
        if (active) setResolvingPicUrl(false);
      }
    }, 450);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [avatarUrl]);

  const resizeImageToDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error(lang === 'ar' ? 'تعذّرت قراءة الصورة.' : 'Could not read image file.'));
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        if (file.type === 'image/gif') {
          if (file.size <= 490 * 1024 && result.startsWith('data:image/gif;base64,')) {
            resolve(result);
            return;
          }
          reject(
            new Error(
              lang === 'ar'
                ? 'ملف GIF أكبر من 490 كيلوبايت. استخدم ملفاً أصغر أو الصق رابط صورة متحركة خارجي.'
                : 'GIF is over 490 KB. Use a smaller file or paste an external GIF URL.'
            )
          );
          return;
        }
        const img = new Image();
        img.onerror = () =>
          reject(new Error(lang === 'ar' ? 'الملف المحدد ليس صورة صالحة.' : 'Selected file is not a valid image.'));
        img.onload = () => {
          const size = 256;
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error(lang === 'ar' ? 'تعذّرت معالجة الصورة.' : 'Could not process image.'));
            return;
          }
          // Center-crop any shape or aspect ratio to square (rendered as circle across profile UI)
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

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setNotice(null);
    setError(null);

    if (!file.type.startsWith('image/')) {
      setError(
        lang === 'ar'
          ? 'يرجى اختيار ملف صورة أو GIF صالح.'
          : 'Please choose a valid image or GIF file.'
      );
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setError(
        lang === 'ar'
          ? 'حجم الصورة كبير جداً (الحد الأقصى 12 ميجابايت قبل التصغير).'
          : 'Image is too large (max 12 MB before compression).'
      );
      return;
    }

    setSavingPic(true);
    try {
      const dataUrl = await resizeImageToDataUrl(file);
      let nextUser: AuthUser = { ...user, avatarUrl: dataUrl };
      let serverOk = false;
      try {
        const res = await apiRequest<{ user: AuthUser }>('/api/profile', {
          method: 'PATCH',
          body: JSON.stringify({ avatarUrl: dataUrl }),
        });
        nextUser = res.user;
        serverOk = true;
      } catch {
        // Fall through to direct Firestore persistence
      }
      const nextAvatar = nextUser.avatarUrl || dataUrl;
      let cloudOk = false;
      if (auth.currentUser) {
        cloudOk = await syncProfileFieldsToFirestore(auth.currentUser.uid, { avatarUrl: nextAvatar });
      }
      if (!serverOk && !cloudOk) {
        throw new Error(lang === 'ar' ? 'تعذّر حفظ الصورة. حاول مرة أخرى.' : 'Could not save picture. Please retry.');
      }
      setAvatarUrl(nextAvatar);
      onUserUpdated({ ...nextUser, avatarUrl: nextAvatar });
      setShowUrlInput(false);
      setNotice(
        lang === 'ar'
          ? 'تم رفع وحفظ صورة ملفك الشخصي بنجاح!'
          : 'Profile picture uploaded and saved!'
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : lang === 'ar'
          ? 'فشل رفع الصورة.'
          : 'Failed to upload picture.'
      );
    } finally {
      setSavingPic(false);
    }
  };

  // Auto-resolve Tenor / Giphy / Imgur share links into direct CDN image/GIF URLs for VIP Avatar Frames
  useEffect(() => {
    const trimmed = avatarFrame.trim();
    if (
      !isPremium ||
      !trimmed ||
      trimmed.startsWith('data:') ||
      findAvatarFramePreset(trimmed) ||
      !isSharePageMediaUrl(trimmed)
    ) {
      return;
    }
    let active = true;
    const timer = window.setTimeout(async () => {
      setResolvingFrameUrl(true);
      try {
        const res = await apiRequest<{ url: string; resolved: boolean }>('/api/resolve-media-url', {
          method: 'POST',
          body: JSON.stringify({ url: trimmed }),
        });
        if (active && res.url && res.url !== trimmed) {
          setError(null);
          setAvatarFrame(res.url);
        }
      } catch {
        // Defer error message until user clicks Save
      } finally {
        if (active) setResolvingFrameUrl(false);
      }
    }, 450);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [avatarFrame, isPremium]);

  // Preserve transparent PNG/WebP or animated GIF for VIP Avatar Frame uploads
  const encodeFrameImageToDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () =>
        reject(new Error(lang === 'ar' ? 'تعذّرت قراءة ملف الإطار.' : 'Could not read frame image.'));
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        if (file.type === 'image/gif') {
          if (file.size <= 460 * 1024 && result.startsWith('data:image/gif;base64,')) {
            resolve(result);
            return;
          }
          reject(
            new Error(
              lang === 'ar'
                ? 'ملف GIF أكبر من 460 كيلوبايت. استخدم ملفاً أصغر أو الصق رابط إطار GIF من خارج التطبيق.'
                : 'GIF is over 460 KB. Use a smaller file or paste an external GIF frame URL.'
            )
          );
          return;
        }
        const img = new Image();
        img.onerror = () =>
          reject(new Error(lang === 'ar' ? 'الملف المحدد ليس صورة صالحة.' : 'Selected file is not a valid image.'));
        img.onload = () => {
          const size = 256;
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error(lang === 'ar' ? 'تعذّرت معالجة الصورة.' : 'Could not process image.'));
            return;
          }
          ctx.clearRect(0, 0, size, size);
          // Cover-crop to square so any rectangular or custom-shaped image fills the 360° circular frame evenly
          const scale = Math.max(size / img.width, size / img.height);
          const dw = img.width * scale;
          const dh = img.height * scale;
          const dx = (size - dw) / 2;
          const dy = (size - dh) / 2;
          ctx.drawImage(img, dx, dy, dw, dh);
          // Prefer PNG to guarantee alpha transparency
          let encoded = canvas.toDataURL('image/png');
          if (encoded.length > 620000) {
            encoded = canvas.toDataURL('image/webp', 0.88);
          }
          resolve(encoded);
        };
        img.src = result;
      };
      reader.readAsDataURL(file);
    });

  const handleFrameFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setNotice(null);
    setError(null);

    if (!isPremium) {
      onOpenPremium();
      return;
    }
    if (!file.type.startsWith('image/')) {
      setError(
        lang === 'ar'
          ? 'يرجى اختيار صورة أو ملف GIF صالح للإطار.'
          : 'Please choose a valid image or GIF file for the frame.'
      );
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setError(
        lang === 'ar'
          ? 'حجم ملف الإطار كبير جداً (الحد الأقصى 12 ميجابايت قبل التصغير).'
          : 'Frame image is too large (max 12 MB before resize).'
      );
      return;
    }

    setSavingFrame(true);
    try {
      const dataUrl = await encodeFrameImageToDataUrl(file);
      let nextUser: AuthUser = { ...user, avatarFrame: dataUrl };
      let serverOk = false;
      try {
        const res = await apiRequest<{ user: AuthUser }>('/api/profile', {
          method: 'PATCH',
          body: JSON.stringify({ avatarFrame: dataUrl }),
        });
        nextUser = res.user;
        serverOk = true;
      } catch {
        // Fall through to Firestore
      }
      const nextFrame = nextUser.avatarFrame || dataUrl;
      let cloudOk = false;
      if (auth.currentUser) {
        cloudOk = await syncProfileFieldsToFirestore(auth.currentUser.uid, { avatarFrame: nextFrame });
      }
      if (!serverOk && !cloudOk) {
        throw new Error(lang === 'ar' ? 'تعذّر حفظ الإطار. حاول مرة أخرى.' : 'Could not save frame. Please retry.');
      }
      setAvatarFrame(nextFrame);
      onUserUpdated({ ...nextUser, avatarFrame: nextFrame });
      setShowFrameUrlInput(false);
      setNotice(lang === 'ar' ? 'تم رفع وحفظ إطار الأفاتار بنجاح!' : 'Avatar frame uploaded and saved!');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : lang === 'ar'
          ? 'فشل رفع إطار الأفاتار.'
          : 'Failed to upload avatar frame.'
      );
    } finally {
      setSavingFrame(false);
    }
  };

  const handleSaveExternalFrame = async () => {
    if (!isPremium) {
      onOpenPremium();
      return;
    }
    let trimmed = avatarFrame.trim();
    if (trimmed && isSharePageMediaUrl(trimmed)) {
      setNotice(null);
      setError(null);
      setSavingFrame(true);
      try {
        const res = await apiRequest<{ url: string; resolved: boolean }>('/api/resolve-media-url', {
          method: 'POST',
          body: JSON.stringify({ url: trimmed }),
        });
        trimmed = res.url;
        setAvatarFrame(trimmed);
      } catch (err) {
        setSavingFrame(false);
        setError(
          err instanceof Error
            ? err.message
            : lang === 'ar'
            ? 'تعذّر استخراج الرابط المباشر للإطار. جرّب نسخ رابط PNG/GIF المباشر.'
            : 'Could not resolve external frame URL. Try pasting the direct PNG/GIF link.'
        );
        return;
      }
    }
    await saveProfilePatch(
      { avatarFrame: trimmed },
      lang === 'ar' ? 'تم حفظ إطار الأفاتار بنجاح!' : 'Avatar frame saved!',
      setSavingFrame
    );
  };

  const resizeBannerToDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () =>
        reject(new Error(lang === 'ar' ? 'تعذّرت قراءة صورة البانر.' : 'Could not read banner file.'));
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        if (!isPremium) {
          reject(
            new Error(
              lang === 'ar'
                ? 'رفع صورة بانر خاصة حصري لأعضاء VIP و Pro.'
                : 'Custom banner uploads are exclusive to VIP and Pro members.'
            )
          );
          return;
        }
        if (file.type === 'image/gif') {
          if (file.size <= 480 * 1024 && result.startsWith('data:image/gif;base64,')) {
            resolve(result);
            return;
          }
          reject(
            new Error(
              lang === 'ar'
                ? 'ملف GIF أكبر من 480 كيلوبايت. استخدم ملفاً أصغر أو الصق رابط GIF مباشر.'
                : 'GIF is over 480 KB. Please choose a smaller GIF or paste a direct GIF URL.'
            )
          );
          return;
        }
        const img = new Image();
        img.onerror = () =>
          reject(
            new Error(
              lang === 'ar' ? 'الملف المحدد ليس صورة صالحة.' : 'Selected file is not a valid image.'
            )
          );
        img.onload = () => {
          const targetW = 960;
          const targetH = 300;
          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error(lang === 'ar' ? 'تعذّرت معالجة الصورة.' : 'Could not process image.'));
            return;
          }
          // Center-crop to 16:5 banner ratio
          const targetRatio = targetW / targetH;
          const imgRatio = img.width / img.height;
          let sx = 0;
          let sy = 0;
          let sw = img.width;
          let sh = img.height;
          if (imgRatio > targetRatio) {
            sw = img.height * targetRatio;
            sx = (img.width - sw) / 2;
          } else {
            sh = img.width / targetRatio;
            sy = (img.height - sh) / 2;
          }
          ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);
          let encoded = canvas.toDataURL('image/webp', 0.82);
          if (!encoded.startsWith('data:image/webp;base64,')) {
            encoded = canvas.toDataURL('image/jpeg', 0.84);
          }
          if (encoded.length > 680000) {
            encoded = canvas.toDataURL('image/jpeg', 0.7);
          }
          resolve(encoded);
        };
        img.src = result;
      };
      reader.readAsDataURL(file);
    });

  const handleBannerFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setNotice(null);
    setError(null);

    if (!isPremium) {
      setError(
        lang === 'ar'
          ? 'رفع بانر خارجي أو صورة مخصصة حصري لأعضاء VIP و Pro. قم بالترقية أو اختر أحد البانرات المجانية!'
          : 'Custom banner uploads and external banners are exclusive to VIP & Pro members. Upgrade or pick a free preset!'
      );
      return;
    }
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) {
      setError(
        lang === 'ar'
          ? 'يرجى اختيار صورة بصيغة JPG أو PNG أو WebP أو GIF.'
          : 'Please choose a JPG, PNG, WebP, or GIF image.'
      );
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setError(
        lang === 'ar'
          ? 'حجم الصورة كبير جداً (الحد الأقصى 12 ميجابايت قبل التصغير).'
          : 'Image is too large (max 12 MB before compression).'
      );
      return;
    }

    setSavingBanner(true);
    try {
      const dataUrl = await resizeBannerToDataUrl(file);
      let nextUser: AuthUser = { ...user, bannerUrl: dataUrl };
      let serverOk = false;
      try {
        const res = await apiRequest<{ user: AuthUser }>('/api/profile', {
          method: 'PATCH',
          body: JSON.stringify({ bannerUrl: dataUrl }),
        });
        nextUser = res.user;
        serverOk = true;
      } catch {
        // Fall through to direct Firestore persistence
      }
      const nextBanner = nextUser.bannerUrl || dataUrl;
      let cloudOk = false;
      if (auth.currentUser) {
        cloudOk = await syncProfileFieldsToFirestore(auth.currentUser.uid, {
          bannerUrl: nextBanner,
        });
      }
      if (!serverOk && !cloudOk) {
        throw new Error(
          lang === 'ar' ? 'تعذّر حفظ البانر. حاول مرة أخرى.' : 'Could not save banner. Please retry.'
        );
      }
      setBannerUrl(nextBanner);
      onUserUpdated({ ...nextUser, bannerUrl: nextBanner });
      setShowBannerUrlInput(false);
      setNotice(
        file.type === 'image/gif'
          ? lang === 'ar'
            ? 'تم رفع وحفظ البانر المتحرك (VIP) بنجاح!'
            : 'Animated VIP banner uploaded and saved!'
          : lang === 'ar'
          ? 'تم رفع وحفظ بانر الملف الشخصي بنجاح!'
          : 'Profile banner uploaded and saved!'
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : lang === 'ar'
          ? 'فشل رفع البانر.'
          : 'Failed to upload banner.'
      );
    } finally {
      setSavingBanner(false);
    }
  };

  // Auto-resolve Tenor / Giphy / Imgur share links into direct CDN image/GIF URLs for live preview
  useEffect(() => {
    const trimmed = bannerUrl.trim();
    if (!isPremium || !trimmed || trimmed.startsWith('data:') || !isSharePageMediaUrl(trimmed)) {
      return;
    }
    let active = true;
    const timer = window.setTimeout(async () => {
      setResolvingBannerUrl(true);
      try {
        const res = await apiRequest<{ url: string; resolved: boolean }>('/api/resolve-media-url', {
          method: 'POST',
          body: JSON.stringify({ url: trimmed }),
        });
        if (active && res.url && res.url !== trimmed) {
          if (!isPremium && isAnimatedBannerUrl(res.url)) {
            setError(
              lang === 'ar'
                ? 'روابط البانر المتحرك (GIF) حصرية لأعضاء VIP و Pro.'
                : 'Animated GIF banner URLs are exclusive to VIP & Pro members.'
            );
            return;
          }
          setError(null);
          setBannerUrl(res.url);
        }
      } catch {
        // Defer error message until the user clicks Save
      } finally {
        if (active) setResolvingBannerUrl(false);
      }
    }, 450);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [bannerUrl, isPremium, lang]);

  const handleSaveBanner = async () => {
    let trimmedUrl = bannerUrl.trim();
    if (!isPremium) {
      const isVipPreset = VIP_ANIMATED_BANNER_PRESETS.some((p) => p.id === bannerStyle);
      const nextStaticStyle = isVipPreset ? '' : bannerStyle;
      setBannerUrl('');
      setBannerStyle(nextStaticStyle);
      await saveProfilePatch(
        { bannerUrl: '', bannerStyle: nextStaticStyle },
        lang === 'ar' ? 'تم حفظ البانر المجاني بنجاح.' : 'Free banner preset saved.',
        setSavingBanner
      );
      return;
    }

    if (trimmedUrl && isSharePageMediaUrl(trimmedUrl)) {
      setNotice(null);
      setError(null);
      setSavingBanner(true);
      try {
        const res = await apiRequest<{ url: string; resolved: boolean }>('/api/resolve-media-url', {
          method: 'POST',
          body: JSON.stringify({ url: trimmedUrl }),
        });
        trimmedUrl = res.url;
        setBannerUrl(trimmedUrl);
      } catch (err) {
        setSavingBanner(false);
        setError(
          err instanceof Error
            ? err.message
            : lang === 'ar'
            ? 'تعذّر استخراج الرابط المباشر للـ GIF. جرّب نسخ رابط الصورة المباشر.'
            : 'Could not extract a direct GIF URL. Try copying the direct image link.'
        );
        return;
      }
    }

    await saveProfilePatch(
      { bannerUrl: trimmedUrl, bannerStyle },
      lang === 'ar' ? 'تم حفظ البانر بنجاح.' : 'Profile banner saved.',
      setSavingBanner
    );
  };

  const handleRemoveBanner = async () => {
    setBannerUrl('');
    setBannerStyle('');
    await saveProfilePatch(
      { bannerUrl: '', bannerStyle: '' },
      lang === 'ar' ? 'تم حذف البانر والعودة للشكل الافتراضي.' : 'Banner reset to default.',
      setSavingBanner
    );
  };

  const handleSavePremium = async () => {
    if (!isPremium) {
      onOpenPremium();
      return;
    }
    const isVipPreset = VIP_ANIMATED_BANNER_PRESETS.some((p) => p.id === bannerStyle);
    let nextFrame = avatarFrame.trim();
    if (nextFrame && !findAvatarFramePreset(nextFrame) && isSharePageMediaUrl(nextFrame)) {
      setNotice(null);
      setError(null);
      setSavingPremium(true);
      try {
        const res = await apiRequest<{ url: string; resolved: boolean }>('/api/resolve-media-url', {
          method: 'POST',
          body: JSON.stringify({ url: nextFrame }),
        });
        nextFrame = res.url;
        setAvatarFrame(nextFrame);
      } catch (err) {
        setSavingPremium(false);
        setError(
          err instanceof Error
            ? err.message
            : lang === 'ar'
            ? 'تعذّر استخراج الرابط المباشر لإطار الأفاتار.'
            : 'Could not resolve external avatar frame URL.'
        );
        return;
      }
    }
    const payload: Record<string, unknown> = {
      nameColor,
      badge,
      avatarFrame: nextFrame,
      ...(isVipPreset ? { bannerStyle, bannerUrl: bannerUrl.trim() } : { bannerStyle }),
    };
    await saveProfilePatch(
      payload,
      lang === 'ar' ? 'تم حفظ تخصيصات البريميوم.' : 'Premium customizations saved.',
      setSavingPremium
    );
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setError(null);
    if (newPassword.length < 6) {
      setError(lang === 'ar' ? 'كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل.' : 'New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(lang === 'ar' ? 'كلمتا المرور غير متطابقتين.' : 'New passwords do not match.');
      return;
    }
    setSavingPass(true);
    try {
      const fbUser = auth.currentUser;
      if (fbUser && fbUser.email) {
        const cred = EmailAuthProvider.credential(fbUser.email, currentPassword);
        await reauthenticateWithCredential(fbUser, cred);
        await updatePassword(fbUser, newPassword);
      } else {
        await apiRequest('/api/profile/password', {
          method: 'POST',
          body: JSON.stringify({ currentPassword, newPassword }),
        });
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setNotice(lang === 'ar' ? 'تم تحديث كلمة المرور بنجاح.' : 'Password updated successfully.');
    } catch (err) {
      setError(mapFirebaseAuthError(err, lang));
    } finally {
      setSavingPass(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl space-y-4 px-3 py-4 sm:space-y-5 sm:px-4 sm:py-6">
      <button
        type="button"
        onClick={onBack}
        className="sd-press inline-flex items-center gap-1.5 text-sm font-semibold text-slate-400 hover:text-[#14C8A5]"
      >
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
        {lang === 'ar' ? 'رجوع' : 'Back'}
      </button>

      <h1 className="font-display text-2xl font-extrabold text-slate-900 dark:text-white sm:text-3xl">
        {lang === 'ar' ? 'تعديل الملف الشخصي' : 'Edit Profile'}
      </h1>

      {/* Segmented pill tabs matching screenshot */}
      <div className="grid grid-cols-2 rounded-2xl border border-slate-200 bg-slate-100 p-1.5 dark:border-slate-700/70 dark:bg-[#192231]">
        <button
          type="button"
          onClick={() => {
            setTab('customization');
            setNotice(null);
            setError(null);
          }}
          className={`sd-press inline-flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-extrabold transition-colors ${
            tab === 'customization'
              ? 'bg-[#14C8A5] text-white dark:text-[#0B1120]'
              : 'text-slate-500 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
          }`}
        >
          <User className="h-4 w-4" />
          {lang === 'ar' ? 'التخصيص' : 'Customization'}
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('security');
            setNotice(null);
            setError(null);
          }}
          className={`sd-press inline-flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-extrabold transition-colors ${
            tab === 'security'
              ? 'bg-[#14C8A5] text-white dark:text-[#0B1120]'
              : 'text-slate-500 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
          }`}
        >
          <Shield className="h-4 w-4" />
          {lang === 'ar' ? 'الأمان' : 'Security'}
        </button>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs font-bold text-emerald-400">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs font-bold text-red-400">
          {error}
        </div>
      )}

      {tab === 'customization' ? (
        <div className="space-y-5">
          {/* Outer CUSTOMIZATION container matching screenshot */}
          <div className="space-y-4 rounded-[22px] border border-slate-200 bg-white p-4 dark:border-slate-700/70 dark:bg-[#192231] sm:p-5">
            <p className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-400">
              <User className="h-4 w-4" />
              {lang === 'ar' ? 'التخصيص' : 'CUSTOMIZATION'}
            </p>

            {/* DISPLAY NAME card */}
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700/70 dark:bg-[#141D2B]">
              <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-300">
                <User className="h-3.5 w-3.5 text-slate-400" />
                {lang === 'ar' ? 'اسم العرض' : 'DISPLAY NAME'}
              </p>
              <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {lang === 'ar' ? (
                  <>
                    هذا هو الاسم الذي يراه الآخرون في ملفك الشخصي. اسم الدخول الخاص بك (
                    <span className="font-bold text-slate-900 dark:text-white">{user.username}</span>) يبقى كما هو.
                  </>
                ) : (
                  <>
                    This is the name others see on your profile. Your login username (
                    <span className="font-bold text-slate-900 dark:text-white">{user.username}</span>) stays the same.
                  </>
                )}
              </p>
              <input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={32}
                placeholder={lang === 'ar' ? 'أدخل اسم عرض...' : 'Enter a display name...'}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#14C8A5] dark:border-slate-700 dark:bg-[#0F172A]"
              />
              <button
                type="button"
                disabled={savingName}
                onClick={handleSaveDisplayName}
                className="sd-press w-full rounded-xl bg-[#0EA587] py-2.5 text-sm font-extrabold text-white hover:bg-[#14C8A5] hover:text-[#0B1120] disabled:opacity-60"
              >
                {lang === 'ar' ? 'حفظ اسم العرض' : 'Save Display Name'}
              </button>
            </div>

            {/* PROFILE PICTURE card (available to all users) */}
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700/70 dark:bg-[#141D2B]">
              <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                <Camera className="h-3.5 w-3.5 text-[#14C8A5]" />
                {lang === 'ar' ? 'صورة الملف الشخصي' : 'PROFILE PICTURE'}
              </p>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileSelected}
                className="hidden"
              />

              <div className="flex justify-center py-2">
                <button
                  type="button"
                  disabled={savingPic}
                  onClick={() => fileInputRef.current?.click()}
                  title={lang === 'ar' ? 'اختر صورة من جهازك' : 'Choose a photo from your device'}
                  className="sd-press group relative rounded-full focus:outline-none focus:ring-2 focus:ring-[#14C8A5]"
                >
                  <UserAvatar
                    name={shownName}
                    avatarUrl={avatarUrl.trim() || undefined}
                    avatarFrame={isPremium ? avatarFrame.trim() || undefined : undefined}
                    sizeClass="h-24 w-24 text-2xl"
                    className="border-2 border-slate-500/60 transition-opacity group-hover:opacity-85"
                  />
                  <span className="absolute bottom-0 end-0 z-30 flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#141D2B] bg-[#14C8A5] text-[#0B1120] shadow-md">
                    {savingPic ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
                  </span>
                </button>
              </div>

              <p className="text-center text-xs text-slate-500 dark:text-slate-400">
                {lang === 'ar'
                  ? 'اضغط لرفع صورة أو GIF متحرك — أي شكل أو مربع يتحول تلقائياً لدائرة تلائم البروفايل.'
                  : 'Click to upload any photo or animated GIF — any square or shape automatically fits as a circle.'}
              </p>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={savingPic}
                  onClick={() => fileInputRef.current?.click()}
                  className="sd-press inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#0EA587] px-3 py-2.5 text-sm font-extrabold text-white hover:bg-[#14C8A5] hover:text-[#0B1120] disabled:opacity-60"
                >
                  {savingPic ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Upload className="h-4 w-4" />
                  )}
                  {savingPic
                    ? lang === 'ar'
                      ? 'جاري الرفع...'
                      : 'Uploading...'
                    : lang === 'ar'
                    ? 'رفع صورة'
                    : 'Upload Photo'}
                </button>
                {avatarUrl.trim() && (
                  <button
                    type="button"
                    disabled={savingPic}
                    onClick={handleRemovePicture}
                    aria-label={lang === 'ar' ? 'حذف الصورة' : 'Remove picture'}
                    className="sd-press inline-flex items-center justify-center gap-1 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2.5 text-xs font-bold text-red-400 hover:bg-red-500/20 disabled:opacity-60"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowUrlInput((v) => !v)}
                className="inline-flex w-full items-center justify-center gap-1.5 pt-0.5 text-[11px] font-semibold text-slate-400 transition-colors hover:text-[#14C8A5]"
              >
                <Link2 className="h-3 w-3" />
                {showUrlInput
                  ? lang === 'ar'
                    ? 'إخفاء رابط الصورة'
                    : 'Hide image URL option'
                  : lang === 'ar'
                  ? 'أو الصق رابط صورة'
                  : 'Or paste an image URL'}
              </button>

              {showUrlInput && (
                <div className="space-y-2.5 pt-1">
                  <input
                    value={isDataUrl ? '' : avatarUrl}
                    onChange={(e) => setAvatarUrl(e.target.value)}
                    placeholder="https://example.com/avatar.png أو GIF"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#14C8A5] dark:border-slate-700 dark:bg-[#0F172A]"
                  />
                  {resolvingPicUrl && (
                    <p className="flex items-center gap-1.5 text-[11px] font-semibold text-[#14C8A5]">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      {lang === 'ar'
                        ? 'جاري استخراج الرابط المباشر للصورة المتحركة...'
                        : 'Extracting direct image / GIF link...'}
                    </p>
                  )}
                  <button
                    type="button"
                    disabled={savingPic || resolvingPicUrl}
                    onClick={handleSavePicture}
                    className="sd-press w-full rounded-xl border border-[#14C8A5]/45 bg-[#14C8A5]/10 py-2 text-xs font-extrabold text-[#14C8A5] hover:bg-[#14C8A5]/20 disabled:opacity-60"
                  >
                    {lang === 'ar' ? 'حفظ الرابط' : 'Save Picture URL'}
                  </button>
                </div>
              )}
            </div>

            {/* PROFILE BANNER card (normal static presets for all users; VIP presets + upload + external URL for VIP) */}
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700/70 dark:bg-[#141D2B]">
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  <ImageIcon className="h-3.5 w-3.5 text-[#14C8A5]" />
                  {lang === 'ar' ? 'بانر الملف الشخصي' : 'PROFILE BANNER'}
                </p>
                {hasActiveVipBanner || (isPremium && isAnimatedBannerUrl(bannerUrl)) ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#F5B731]/45 bg-[#F5B731]/15 px-2 py-0.5 text-[10px] font-extrabold text-amber-600 dark:text-[#FFD166]">
                    <Crown className="h-3 w-3" />
                    {lang === 'ar' ? 'متحرك VIP' : 'Animated VIP'}
                  </span>
                ) : null}
              </div>

              {isPremium && (
                <input
                  ref={bannerFileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={handleBannerFileSelected}
                  className="hidden"
                />
              )}

              {/* Live Banner Preview */}
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-700/70 dark:bg-[#0F172A]">
                <ProfileBanner
                  bannerUrl={bannerUrl.trim() || undefined}
                  bannerStyle={bannerStyle}
                  isVip={isPremium}
                  className="h-24 sm:h-28"
                >
                  {isPremium && (
                    <span className="absolute end-2.5 top-2.5 inline-flex items-center gap-1 rounded-full border border-[#F5B731]/55 bg-black/40 px-2 py-0.5 text-[10px] font-extrabold text-[#FFD166] backdrop-blur-sm">
                      <Crown className="h-3 w-3" />
                      {user.plan === 'pro' ? 'PRO' : 'VIP'}
                    </span>
                  )}
                </ProfileBanner>
                <div className="flex items-center gap-2.5 px-3 pb-2.5">
                  <div className="-mt-7 shrink-0 rounded-full bg-white p-0.5 shadow dark:bg-[#0F172A]">
                    <UserAvatar
                      name={shownName}
                      avatarUrl={avatarUrl.trim() || undefined}
                      avatarFrame={isPremium ? avatarFrame.trim() || undefined : undefined}
                      sizeClass="h-12 w-12 text-base"
                    />
                  </div>
                  <div className="min-w-0 pt-1">
                    <p className="flex items-center gap-1 truncate text-sm font-extrabold text-slate-900 dark:text-white">
                      <span
                        className={`truncate ${getNameTextClass(nameColor)}`}
                        style={getNameTextStyle(nameColor)}
                      >
                        {shownName}
                      </span>
                      <ProfileBadgeIcon badge={badge} className="h-3.5 w-3.5 shrink-0" />
                    </p>
                    <p className="text-[11px] font-semibold text-slate-400">@{user.username}</p>
                  </div>
                </div>
              </div>

              <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {isPremium
                  ? lang === 'ar'
                    ? 'ارفع صورة أو GIF متحرك (حتى 480 KB)، أو الصق رابط بانر خارجي، أو اختر من البانرات الجاهزة.'
                    : 'Upload an image or animated GIF (up to 480 KB), paste an external banner URL, or choose a preset below.'
                  : lang === 'ar'
                  ? 'اختر أحد البانرات المجانية الموجودة أدناه. وضع بانر من خارج الموقع أو رفع صورة خاصة حصري لأعضاء VIP.'
                  : 'Choose from the free preset banners below. Custom uploads and external banner URLs are exclusive to VIP members.'}
              </p>

              {/* Static Banner Presets (Available to ALL users) */}
              <div className="space-y-2">
                <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                  {lang === 'ar' ? 'البانرات المجانية (ثابتة)' : 'Free Preset Banners'}
                </p>
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
                  {STATIC_BANNER_PRESETS.map((preset) => {
                    const active = !bannerUrl.trim() && bannerStyle === preset.id;
                    return (
                      <button
                        key={preset.id || 'default'}
                        type="button"
                        onClick={() => {
                          setBannerUrl('');
                          setBannerStyle(preset.id);
                        }}
                        title={lang === 'ar' ? preset.labelAr : preset.labelEn}
                        style={preset.style}
                        className={`sd-press relative h-9 rounded-lg border-2 transition-transform ${
                          active
                            ? 'scale-105 border-white ring-2 ring-[#14C8A5]'
                            : 'border-slate-300/40 hover:scale-105 dark:border-white/10'
                        }`}
                      >
                        {active && (
                          <Check className="mx-auto h-4 w-4 text-white drop-shadow" strokeWidth={3} />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {isPremium && (
                  <button
                    type="button"
                    disabled={savingBanner}
                    onClick={() => bannerFileInputRef.current?.click()}
                    className="sd-press inline-flex min-w-[140px] flex-1 items-center justify-center gap-2 rounded-xl border border-[#F5B731]/50 bg-[#F5B731]/12 px-3 py-2.5 text-xs font-extrabold text-amber-600 hover:bg-[#F5B731]/20 disabled:opacity-60 dark:text-[#FFD166]"
                  >
                    {savingBanner ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Upload className="h-4 w-4" />
                    )}
                    <span>{lang === 'ar' ? 'رفع صورة / GIF' : 'Upload Image / GIF'}</span>
                    <span className="inline-flex items-center gap-0.5 rounded bg-[#F5B731]/20 px-1.5 py-0.5 text-[9px] font-extrabold tracking-wide text-amber-700 dark:text-[#FFD166]">
                      <Crown className="h-2.5 w-2.5" />
                      VIP
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={savingBanner}
                  onClick={handleSaveBanner}
                  className="sd-press inline-flex min-w-[120px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#0EA587] px-3 py-2.5 text-xs font-extrabold text-white hover:bg-[#14C8A5] hover:text-[#0B1120] disabled:opacity-60"
                >
                  {lang === 'ar' ? 'حفظ البانر' : 'Save Banner'}
                </button>

                {(bannerUrl.trim() || bannerStyle) && (
                  <button
                    type="button"
                    disabled={savingBanner}
                    onClick={handleRemoveBanner}
                    aria-label={lang === 'ar' ? 'حذف البانر' : 'Reset banner'}
                    className="sd-press inline-flex items-center justify-center gap-1 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2.5 text-xs font-bold text-red-400 hover:bg-red-500/20 disabled:opacity-60"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {isPremium ? (
                <>
                  <button
                    type="button"
                    onClick={() => setShowBannerUrlInput((v) => !v)}
                    className="inline-flex w-full items-center justify-center gap-1.5 pt-0.5 text-[11px] font-bold text-amber-600/90 transition-colors hover:text-amber-500 dark:text-[#F5B731]/90 dark:hover:text-[#FFD166]"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    <span>
                      {showBannerUrlInput
                        ? lang === 'ar'
                          ? 'إخفاء رابط البانر'
                          : 'Hide banner URL option'
                        : lang === 'ar'
                        ? 'أو الصق رابط صورة / GIF من خارج الموقع'
                        : 'Or paste an external image / GIF URL'}
                    </span>
                    <span className="inline-flex items-center gap-0.5 rounded bg-[#F5B731]/15 px-1.5 py-0.5 text-[9px] font-extrabold text-amber-700 dark:text-[#FFD166]">
                      <Crown className="h-2.5 w-2.5" />
                      VIP
                    </span>
                  </button>

                  {showBannerUrlInput && (
                    <div className="space-y-2.5 pt-1">
                      <input
                        value={isBannerDataUrl ? '' : bannerUrl}
                        onChange={(e) => setBannerUrl(e.target.value)}
                        placeholder="https://tenor.com/... أو https://media.tenor.com/...gif"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#14C8A5] dark:border-slate-700 dark:bg-[#0F172A]"
                      />
                      {resolvingBannerUrl && (
                        <p className="flex items-center gap-1.5 text-[11px] font-semibold text-[#14C8A5]">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          {lang === 'ar'
                            ? 'جاري استخراج الرابط المباشر للصورة المتحركة...'
                            : 'Extracting direct GIF link...'}
                        </p>
                      )}
                      <button
                        type="button"
                        disabled={savingBanner || resolvingBannerUrl}
                        onClick={handleSaveBanner}
                        className="sd-press w-full rounded-xl border border-[#14C8A5]/45 bg-[#14C8A5]/10 py-2 text-xs font-extrabold text-[#14C8A5] hover:bg-[#14C8A5]/20 disabled:opacity-60"
                      >
                        {lang === 'ar' ? 'حفظ رابط البانر' : 'Save Banner URL'}
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  onClick={onOpenPremium}
                  className="sd-press flex w-full items-center justify-center gap-2 rounded-xl border border-[#F5B942]/40 bg-[#F5B942]/10 px-3 py-2.5 text-xs font-extrabold text-amber-600 transition-colors hover:bg-[#F5B942]/20 dark:text-[#F5B942]"
                >
                  <Crown className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {lang === 'ar'
                      ? 'رفع صورة أو وضع بانر من خارج الموقع (حصري VIP)'
                      : 'Upload image or use external banner URL (VIP only)'}
                  </span>
                  <Lock className="h-3 w-3 shrink-0 opacity-80" />
                </button>
              )}
            </div>
          </div>

          {/* PREMIUM CUSTOMIZATION gold-accented card matching screenshot */}
          <div className="space-y-4 rounded-[22px] border border-[#F5B942]/35 bg-[#1B1F27] p-4 text-white shadow-lg sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Crown className="h-5 w-5 shrink-0 text-[#F5B942]" />
                <h2 className="font-display text-base font-extrabold uppercase tracking-wide text-[#F5B942]">
                  {lang === 'ar' ? 'تخصيص البريميوم' : 'PREMIUM CUSTOMIZATION'}
                </h2>
              </div>
              {!isPremium && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#F5B942]/45 bg-[#F5B942]/10 px-2.5 py-1 text-[11px] font-bold text-[#F5B942]">
                  <Lock className="h-3 w-3" />
                  {lang === 'ar' ? 'مغلق' : 'Locked'}
                </span>
              )}
            </div>

            <p className="text-xs text-slate-400">
              {isPremium
                ? lang === 'ar'
                  ? 'اختر لون اسمك والشارة لتظهر في المتصدرين والحسابات والملف الشخصي.'
                  : 'Choose your name color and badge displayed across the leaderboard, listings, and profile.'
                : lang === 'ar'
                ? 'قم بالترقية إلى Premium أو Pro لفتح هذه التخصيصات.'
                : 'Upgrade to Premium or Pro to unlock these customizations.'}
            </p>

            {/* Live preview */}
            <div className="flex items-center gap-2 rounded-xl border border-slate-700/70 bg-[#111827] px-3.5 py-2.5 text-sm">
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'معاينة:' : 'Preview:'}</span>
              <span
                key={nameColor}
                className={`text-base font-extrabold ${getNameTextClass(nameColor)}`}
                style={getNameTextStyle(nameColor)}
              >
                {shownName}
              </span>
              <ProfileBadgeIcon badge={badge} className="h-4 w-4 shrink-0" />
            </div>

            {/* Name Color Swatches */}
            <div className="space-y-2.5">
              <p className="flex items-center gap-1.5 text-xs font-bold text-slate-300">
                <Palette className="h-3.5 w-3.5 text-slate-400" />
                {lang === 'ar' ? 'لون الاسم' : 'Name Color'}
              </p>
              <div className="flex flex-wrap gap-2.5 sm:grid sm:grid-cols-7">
                {NAME_COLOR_SWATCHES.map((swatch) => (
                  <button
                    key={swatch.id}
                    type="button"
                    title={swatch.label}
                    disabled={!isPremium}
                    onClick={() => setNameColor(swatch.id)}
                    style={swatch.style}
                    className={`h-9 w-9 rounded-full border-2 transition-transform ${
                      swatch.animated ? 'sd-swatch-animated' : ''
                    } ${
                      nameColor === swatch.id
                        ? 'scale-105 border-white ring-2 ring-[#F5B942]'
                        : 'border-transparent hover:scale-105'
                    } ${!isPremium ? 'cursor-not-allowed opacity-70' : ''}`}
                  />
                ))}
              </div>
            </div>

            {/* Badge Grid matching screenshot */}
            <div className="space-y-2.5">
              <p className="text-xs font-bold text-slate-300">
                {lang === 'ar' ? 'الشارة' : 'Badge'}
              </p>
              <div className="flex flex-wrap gap-2">
                {BADGE_OPTIONS.map((b) => {
                  const Icon = b.Icon;
                  const active = badge === b.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      disabled={!isPremium}
                      onClick={() => setBadge(active ? '' : b.id)}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                        active
                          ? 'border-[#F5B942] bg-[#F5B942]/15 text-[#F5B942]'
                          : 'border-slate-700 bg-[#141D2B] text-slate-300 hover:border-slate-500'
                      } ${!isPremium ? 'cursor-not-allowed opacity-65' : ''}`}
                    >
                      <Icon className={`h-3.5 w-3.5 ${b.color}`} />
                      {b.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Animated VIP Banners */}
            <div className="space-y-2.5 border-t border-white/10 pt-3.5">
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-xs font-bold text-[#F5B942]">
                  <Sparkles className="h-3.5 w-3.5" />
                  {lang === 'ar' ? 'بانر متحرك (حصري VIP)' : 'Animated VIP Banner'}
                </p>
                {!isPremium && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-400">
                    <Lock className="h-3 w-3" />
                    VIP / Pro
                  </span>
                )}
              </div>
              <p className="text-[11px] leading-relaxed text-slate-400">
                {lang === 'ar'
                  ? 'اختر بانراً متحركاً مميزاً لملفك الشخصي أو ارفع صورة / GIF أو ضع رابطاً خارجياً من بطاقة البانر بالأعلى.'
                  : 'Pick an animated profile banner below, or upload an image / GIF or paste an external URL in the banner card above.'}
              </p>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {VIP_ANIMATED_BANNER_PRESETS.map((preset) => {
                  const active = isPremium && !bannerUrl.trim() && bannerStyle === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        if (!isPremium) {
                          onOpenPremium();
                          return;
                        }
                        setBannerUrl('');
                        setBannerStyle(preset.id);
                      }}
                      className={`sd-press group relative h-16 overflow-hidden rounded-xl border-2 text-start transition-transform ${
                        preset.className || ''
                      } ${
                        active
                          ? 'scale-[1.02] border-[#F5B942] ring-2 ring-[#F5B942]/50'
                          : 'border-white/15 hover:border-[#F5B942]/60'
                      }`}
                    >
                      <div className="relative z-10 flex h-full flex-col justify-between bg-gradient-to-t from-black/65 via-black/15 to-transparent p-2">
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-0.5 rounded bg-black/55 px-1.5 py-0.5 text-[9px] font-extrabold text-[#FFD166]">
                            <Crown className="h-2.5 w-2.5" />
                            VIP
                          </span>
                          {active ? (
                            <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#F5B942] text-[#0B1120]">
                              <Check className="h-3 w-3" strokeWidth={3} />
                            </span>
                          ) : !isPremium ? (
                            <Lock className="h-3.5 w-3.5 text-white/80 drop-shadow" />
                          ) : null}
                        </div>
                        <span className="truncate text-[11px] font-extrabold text-white drop-shadow">
                          {lang === 'ar' ? preset.labelAr : preset.labelEn}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* VIP Avatar Frame (Colors, Shapes, Designs + External PNG/GIF overlay around profile photo edges) */}
            <div className="space-y-3 border-t border-white/10 pt-3.5">
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-xs font-bold text-[#F5B942]">
                  <Crown className="h-3.5 w-3.5" />
                  {lang === 'ar' ? 'إطار الأفاتار فوق صورة البروفيل (حصري VIP)' : 'Avatar Frame Overlay (VIP Only)'}
                </p>
                {hasActiveVipFrame ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#F5B731]/45 bg-[#F5B731]/15 px-2 py-0.5 text-[10px] font-extrabold text-[#FFD166]">
                    <Sparkles className="h-2.5 w-2.5" />
                    {lang === 'ar' ? 'مفعّل' : 'Active'}
                  </span>
                ) : !isPremium ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-400">
                    <Lock className="h-3 w-3" />
                    VIP / Pro
                  </span>
                ) : null}
              </div>

              <p className="text-[11px] leading-relaxed text-slate-400">
                {lang === 'ar'
                  ? 'اختر إطار ألوان أو شكل أو تصميم، أو ارفع أي صورة / GIF من جهازك أو رابط خارجي — حتى لو كانت مربعة ستتحول تلقائياً إلى دائرة حول حواف البروفايل.'
                  : 'Choose a color, shape, or design frame, or upload / paste any image or GIF — even square images automatically turn into a circular ring around your profile.'}
              </p>

              {isPremium && (
                <input
                  ref={frameFileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFrameFileSelected}
                  className="hidden"
                />
              )}

              {/* Live Frame-on-Avatar Preview */}
              <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#141D2B] px-3.5 py-3">
                <div className="flex items-center gap-3.5">
                  <div className="p-1.5">
                    <UserAvatar
                      name={shownName}
                      avatarUrl={avatarUrl.trim() || undefined}
                      avatarFrame={isPremium ? avatarFrame.trim() || undefined : undefined}
                      sizeClass="h-14 w-14 text-base"
                      className="ring-1 ring-white/15"
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-white">
                      {lang === 'ar' ? 'معاينة الإطار على صورتك' : 'Frame Preview'}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      {!isPremium
                        ? lang === 'ar'
                          ? 'مقفل — متاح لأعضاء VIP و Pro'
                          : 'Locked — Available with VIP / Pro'
                        : findAvatarFramePreset(avatarFrame)
                        ? lang === 'ar'
                          ? findAvatarFramePreset(avatarFrame)!.labelAr
                          : findAvatarFramePreset(avatarFrame)!.labelEn
                        : avatarFrame.trim()
                        ? lang === 'ar'
                          ? 'إطار مخصص / خارجي'
                          : 'Custom / External Frame'
                        : lang === 'ar'
                        ? 'بدون إطار حالياً'
                        : 'No frame selected'}
                    </p>
                  </div>
                </div>

                {isPremium && avatarFrame.trim() && (
                  <button
                    type="button"
                    disabled={savingFrame || savingPremium}
                    onClick={() => {
                      setAvatarFrame('');
                      void saveProfilePatch(
                        { avatarFrame: '' },
                        lang === 'ar' ? 'تمت إزالة إطار الأفاتار.' : 'Avatar frame removed.',
                        setSavingFrame
                      );
                    }}
                    className="sd-press inline-flex shrink-0 items-center gap-1 rounded-lg border border-red-500/40 bg-red-500/10 px-2.5 py-1.5 text-[11px] font-bold text-red-400 hover:bg-red-500/20 disabled:opacity-60"
                  >
                    <Trash2 className="h-3 w-3" />
                    {lang === 'ar' ? 'إزالة' : 'Remove'}
                  </button>
                )}
              </div>

              {/* Preset Color / Shape / Design Frames */}
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                {VIP_AVATAR_FRAMES.map((preset) => {
                  const active = isPremium && avatarFrame.trim() === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        if (!isPremium) {
                          onOpenPremium();
                          return;
                        }
                        setAvatarFrame(active ? '' : preset.id);
                      }}
                      title={lang === 'ar' ? preset.labelAr : preset.labelEn}
                      className={`sd-press group relative flex flex-col items-center gap-2 rounded-xl border p-2.5 transition-colors ${
                        active
                          ? 'border-[#F5B942] bg-[#F5B942]/12 ring-1 ring-[#F5B942]/50'
                          : 'border-white/10 bg-[#141D2B] hover:border-[#F5B942]/55'
                      }`}
                    >
                      <div className="relative flex items-center justify-center p-1">
                        <UserAvatar
                          name={shownName}
                          avatarUrl={avatarUrl.trim() || undefined}
                          avatarFrame={preset.id}
                          sizeClass="h-11 w-11 text-xs"
                          className="ring-1 ring-white/15"
                        />
                        {!isPremium && (
                          <span className="absolute inset-0 z-30 flex items-center justify-center rounded-full bg-black/45">
                            <Lock className="h-3.5 w-3.5 text-white/90" />
                          </span>
                        )}
                      </div>
                      <span className="max-w-full truncate text-[10px] font-bold text-slate-200">
                        {lang === 'ar' ? preset.labelAr : preset.labelEn}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* External Frame Upload / URL from outside the app */}
              {isPremium ? (
                <div className="space-y-2 pt-1">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={savingFrame}
                      onClick={() => frameFileInputRef.current?.click()}
                      className="sd-press inline-flex min-w-[140px] flex-1 items-center justify-center gap-2 rounded-xl border border-[#F5B731]/50 bg-[#F5B731]/12 px-3 py-2 text-xs font-extrabold text-[#FFD166] hover:bg-[#F5B731]/20 disabled:opacity-60"
                    >
                      {savingFrame ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Upload className="h-3.5 w-3.5" />
                      )}
                      <span>{lang === 'ar' ? 'رفع إطار PNG / GIF' : 'Upload Frame PNG / GIF'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowFrameUrlInput((v) => !v)}
                      className="sd-press inline-flex min-w-[140px] flex-1 items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#141D2B] px-3 py-2 text-xs font-bold text-slate-200 hover:border-[#F5B731]/50 hover:text-[#FFD166]"
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      <span>
                        {showFrameUrlInput
                          ? lang === 'ar'
                            ? 'إخفاء رابط الإطار'
                            : 'Hide Frame URL'
                          : lang === 'ar'
                          ? 'رابط إطار من خارج التطبيق'
                          : 'External Frame URL'}
                      </span>
                    </button>
                  </div>

                  {showFrameUrlInput && (
                    <div className="space-y-2 rounded-xl border border-white/10 bg-[#141D2B] p-3">
                      <input
                        value={
                          isFrameDataUrl || findAvatarFramePreset(avatarFrame) ? '' : avatarFrame
                        }
                        onChange={(e) => setAvatarFrame(e.target.value)}
                        placeholder="https://cdn.example.com/frame.png أو .gif"
                        className="w-full rounded-xl border border-slate-700 bg-[#0F172A] px-3.5 py-2 text-sm text-white outline-none focus:border-[#F5B942]"
                      />
                      {resolvingFrameUrl && (
                        <p className="flex items-center gap-1.5 text-[11px] font-semibold text-[#14C8A5]">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          {lang === 'ar'
                            ? 'جاري استخراج الرابط المباشر للإطار...'
                            : 'Extracting direct frame link...'}
                        </p>
                      )}
                      <button
                        type="button"
                        disabled={savingFrame || resolvingFrameUrl}
                        onClick={handleSaveExternalFrame}
                        className="sd-press w-full rounded-xl border border-[#F5B942]/45 bg-[#F5B942]/15 py-2 text-xs font-extrabold text-[#FFD166] hover:bg-[#F5B942]/25 disabled:opacity-60"
                      >
                        {lang === 'ar' ? 'تطبيق وحفظ رابط الإطار' : 'Apply & Save Frame URL'}
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={onOpenPremium}
                  className="sd-press flex w-full items-center justify-center gap-2 rounded-xl border border-[#F5B942]/40 bg-[#F5B942]/10 px-3 py-2 text-xs font-extrabold text-[#F5B942] transition-colors hover:bg-[#F5B942]/20"
                >
                  <Crown className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {lang === 'ar'
                      ? 'رفع إطار أو وضع إطار من خارج التطبيق (حصري VIP)'
                      : 'Upload or use external avatar frame (VIP only)'}
                  </span>
                  <Lock className="h-3 w-3 shrink-0 opacity-80" />
                </button>
              )}
            </div>

            <button
              type="button"
              disabled={savingPremium}
              onClick={handleSavePremium}
              className="sd-press inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#F5B942]/50 bg-[#141D2B] py-3 text-sm font-extrabold text-[#F5B942] hover:bg-[#F5B942]/15"
            >
              <Crown className="h-4 w-4" />
              {isPremium
                ? lang === 'ar'
                  ? 'حفظ تخصيصات البريميوم'
                  : 'Save Premium Customizations'
                : lang === 'ar'
                ? 'افتح تخصيصات البريميوم'
                : 'Unlock premium customizations'}
            </button>
          </div>
        </div>
      ) : (
        <form
          onSubmit={handlePasswordChange}
          className="space-y-4 rounded-[22px] border border-slate-200 bg-white p-5 dark:border-slate-700/70 dark:bg-[#192231]"
        >
          <div>
            <p className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-400">
              <Shield className="h-4 w-4" />
              {lang === 'ar' ? 'الأمان وكلمة المرور' : 'SECURITY'}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {lang === 'ar' ? `البريد الإلكتروني: ${user.email}` : `Account email: ${user.email}`}
            </p>
          </div>

          <label className="block">
            <span className="mb-1 block text-xs font-bold text-slate-400">
              {lang === 'ar' ? 'كلمة المرور الحالية' : 'Current Password'}
            </span>
            <input
              required
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-[#14C8A5] dark:border-slate-700 dark:bg-[#0F172A]"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-bold text-slate-400">
              {lang === 'ar' ? 'كلمة المرور الجديدة' : 'New Password'}
            </span>
            <input
              required
              type="password"
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-[#14C8A5] dark:border-slate-700 dark:bg-[#0F172A]"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-bold text-slate-400">
              {lang === 'ar' ? 'تأكيد كلمة المرور الجديدة' : 'Confirm New Password'}
            </span>
            <input
              required
              type="password"
              minLength={6}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-[#14C8A5] dark:border-slate-700 dark:bg-[#0F172A]"
            />
          </label>

          <button
            type="submit"
            disabled={savingPass}
            className="sd-press w-full rounded-xl bg-[#14C8A5] py-3 text-sm font-extrabold text-[#0B1120] hover:bg-[#0EA587] disabled:opacity-60"
          >
            {lang === 'ar' ? 'تغيير كلمة المرور' : 'Update Password'}
          </button>
        </form>
      )}
    </div>
  );
}
