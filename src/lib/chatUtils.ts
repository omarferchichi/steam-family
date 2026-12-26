import type { Lang } from '../types/steamdrop';

export interface ChatSticker {
  id: string;
  emoji: string;
  labelEn: string;
  labelAr: string;
  bg: string;
  accent: string;
}

export const CHAT_STICKERS: ChatSticker[] = [
  { id: 'gg', emoji: '🎮', labelEn: 'GG!', labelAr: 'كفو!', bg: 'from-[#14C8A5]/25 to-[#0EA5E9]/20', accent: 'text-[#14C8A5]' },
  { id: 'fire', emoji: '🔥', labelEn: 'FIRE', labelAr: 'نار!', bg: 'from-orange-500/25 to-rose-500/20', accent: 'text-orange-400' },
  { id: 'crown', emoji: '👑', labelEn: 'VIP', labelAr: 'أسطورة', bg: 'from-[#F5B731]/30 to-amber-600/20', accent: 'text-[#F5B731]' },
  { id: 'rocket', emoji: '🚀', labelEn: 'GO GO', labelAr: 'انطلاق', bg: 'from-[#8B5CF6]/30 to-fuchsia-500/20', accent: 'text-[#A78BFA]' },
  { id: 'trophy', emoji: '🏆', labelEn: 'WIN', labelAr: 'فوز!', bg: 'from-amber-400/25 to-yellow-500/20', accent: 'text-amber-300' },
  { id: 'clap', emoji: '👏', labelEn: 'NICE', labelAr: 'ممتاز', bg: 'from-emerald-500/25 to-teal-500/20', accent: 'text-emerald-300' },
  { id: 'heart', emoji: '💜', labelEn: 'LOVE', labelAr: 'حب', bg: 'from-violet-500/25 to-pink-500/20', accent: 'text-pink-300' },
  { id: 'laugh', emoji: '😂', labelEn: 'LOL', labelAr: 'هههه', bg: 'from-sky-500/25 to-cyan-500/20', accent: 'text-sky-300' },
  { id: 'salute', emoji: '🫡', labelEn: 'RESPECT', labelAr: 'تحية', bg: 'from-cyan-500/25 to-blue-500/20', accent: 'text-cyan-300' },
  { id: 'eyes', emoji: '👀', labelEn: 'DROP?', labelAr: 'جديد؟', bg: 'from-indigo-500/25 to-violet-500/20', accent: 'text-indigo-300' },
  { id: 'skull', emoji: '💀', labelEn: 'RIP', labelAr: 'وداعاً', bg: 'from-slate-500/30 to-zinc-600/25', accent: 'text-slate-200' },
  { id: 'spark', emoji: '✨', labelEn: 'THANKS', labelAr: 'شكراً', bg: 'from-teal-400/25 to-purple-500/25', accent: 'text-teal-200' },
];

export function getStickerById(id?: string): ChatSticker | null {
  if (!id) return null;
  return CHAT_STICKERS.find((s) => s.id === id) || null;
}

// ---------------- Suspicious Link Filter ----------------
const SUSPICIOUS_DOMAINS = [
  'bit.ly',
  'tinyurl.com',
  'shorturl.at',
  't.co',
  'rb.gy',
  'is.gd',
  'cutt.ly',
  'grabify.link',
  'iplogger.org',
  '2no.co',
  'steamcommunlty.com',
  'stearncornmunity.com',
  'steampowered-gift.com',
  'steamgift-free.com',
  'free-nitro',
  'discord-nitro',
  'nitro-gift',
  'gift-steam',
  'steamcommunity-login',
];

const DANGEROUS_EXT_RE = /\.(exe|bat|cmd|scr|msi|apk|vbs|ps1|zip|rar)(\?|#|$)/i;
const URL_RE = /(https?:\/\/[^\s<>"']+|(?:www\.)[^\s<>"']+)/gi;
const IPV4_URL_RE = /^https?:\/\/(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?(?:\/|$)/i;

export function extractUrls(text: string): string[] {
  const matches = text.match(URL_RE);
  if (!matches) return [];
  return matches.map((m) => (m.startsWith('http') ? m : `https://${m}`));
}

export function isSuspiciousUrl(rawUrl: string): boolean {
  const lower = rawUrl.trim().toLowerCase();
  if (!lower) return false;
  if (IPV4_URL_RE.test(lower)) return true;
  if (DANGEROUS_EXT_RE.test(lower)) return true;
  if (lower.startsWith('javascript:') || lower.startsWith('data:')) return true;
  for (const d of SUSPICIOUS_DOMAINS) {
    if (lower.includes(d)) return true;
  }
  try {
    const parsed = new URL(lower.startsWith('http') ? lower : `https://${lower}`);
    const host = parsed.hostname.replace(/^www\./, '');
    // Lookalike Steam / Discord phishing heuristics
    if (
      (host.includes('steam') && !host.endsWith('steampowered.com') && !host.endsWith('steamcommunity.com') && !host.endsWith('steamfamily.store') && !host.endsWith('steamstatic.com')) ||
      (host.includes('disc0rd') || host.includes('dlscord') || host.includes('discrod'))
    ) {
      return true;
    }
  } catch {
    return true;
  }
  return false;
}

export function findSuspiciousLinks(text: string): string[] {
  return extractUrls(text).filter(isSuspiciousUrl);
}

// ---------------- Image Compression (Canvas -> compact WebP/JPEG data URL) ----------------
const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|avif|jfif)$/i;

export async function compressImageForChat(file: File, maxDim = 1080, maxChars = 420000): Promise<string> {
  const looksLikeImage = file.type.startsWith('image/') || (!file.type && IMAGE_EXT_RE.test(file.name || ''));
  if (!looksLikeImage) {
    throw new Error('Please choose a valid image file (PNG, JPG, WebP, or GIF).');
  }
  // Keep small animated GIFs intact
  if ((file.type === 'image/gif' || /\.gif$/i.test(file.name || '')) && file.size <= 280 * 1024) {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read GIF.'));
      reader.readAsDataURL(file);
    });
    if (dataUrl.length <= maxChars) return dataUrl;
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image. Try PNG or JPG.'));
      el.src = objectUrl;
    });

    if (!img.width || !img.height) {
      throw new Error('Invalid image dimensions.');
    }

    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    let w = Math.max(1, Math.round(img.width * scale));
    let h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable.');

    const qualities = [0.82, 0.68, 0.54, 0.4];
    for (let pass = 0; pass < 4; pass++) {
      canvas.width = w;
      canvas.height = h;
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      for (const q of qualities) {
        let out = canvas.toDataURL('image/webp', q);
        if (!out.startsWith('data:image/webp')) {
          out = canvas.toDataURL('image/jpeg', q);
        }
        if (out.length <= maxChars) return out;
      }
      w = Math.max(200, Math.round(w * 0.72));
      h = Math.max(200, Math.round(h * 0.72));
    }
    throw new Error('Image is too large even after compression.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function dataUrlToObjectUrl(dataUrl: string): { url: string; revoke: boolean } {
  if (!dataUrl.startsWith('data:')) {
    return { url: dataUrl, revoke: false };
  }
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return { url: dataUrl, revoke: false };
    const header = dataUrl.slice(5, commaIdx);
    const base64 = dataUrl.slice(commaIdx + 1);
    const mime = header.split(';')[0] || 'audio/webm';
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: mime });
    return { url: URL.createObjectURL(blob), revoke: true };
  } catch {
    return { url: dataUrl, revoke: false };
  }
}

// ---------------- Audio Duration Formatter ----------------
export function formatDuration(seconds?: number): string {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

// ---------------- Message Time & Date Separators ----------------
export function formatChatTime(iso: string, lang: Lang): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString(lang === 'ar' ? 'ar-EG' : 'en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function getDateDayKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'today';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function formatDateSeparator(iso: string, lang: Lang): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return lang === 'ar' ? 'اليوم' : 'Today';
  const now = new Date();
  const todayKey = getDateDayKey(now.toISOString());
  const yest = new Date(now);
  yest.setDate(now.getDate() - 1);
  const yestKey = getDateDayKey(yest.toISOString());
  const key = getDateDayKey(iso);
  if (key === todayKey) return lang === 'ar' ? 'اليوم' : 'Today';
  if (key === yestKey) return lang === 'ar' ? 'أمس' : 'Yesterday';
  return d.toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-US', {
    month: 'short',
    day: 'numeric',
    year: d.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });
}

export function formatCompactListTime(iso: string, lang: Lang): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const todayKey = getDateDayKey(new Date().toISOString());
  if (getDateDayKey(iso) === todayKey) return formatChatTime(iso, lang);
  const yest = new Date();
  yest.setDate(yest.getDate() - 1);
  if (getDateDayKey(iso) === getDateDayKey(yest.toISOString())) return lang === 'ar' ? 'أمس' : 'Yesterday';
  return d.toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-US', { month: 'short', day: 'numeric' });
}

export function getMsgPreview(
  text: string,
  msgType: string | undefined,
  lang: Lang
): string {
  const cleaned = text.trim();
  if (msgType === 'image') return cleaned ? `📷 ${cleaned}` : lang === 'ar' ? '📷 صورة' : '📷 Photo';
  if (msgType === 'voice') return lang === 'ar' ? '🎤 رسالة صوتية' : '🎤 Voice message';
  if (msgType === 'sticker') return cleaned || (lang === 'ar' ? '✨ ملصق' : '✨ Sticker');
  return cleaned;
}

// ---------------- Local Last-Read Tracker for Group Unread Badge ----------------
const GROUP_READ_KEY = 'sf_group_chat_last_read_ms';

export function getGroupLastReadMs(): number {
  try {
    const v = Number(localStorage.getItem(GROUP_READ_KEY) || 0);
    return Number.isFinite(v) ? v : 0;
  } catch {
    return 0;
  }
}

export function setGroupLastReadMs(ms = Date.now()): void {
  try {
    localStorage.setItem(GROUP_READ_KEY, String(Math.max(ms, getGroupLastReadMs())));
  } catch {
    // ignore storage errors
  }
}
