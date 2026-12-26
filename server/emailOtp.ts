import crypto from 'node:crypto';

const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const OTP_COOLDOWN_MS = 60 * 1000; // 60 seconds between resends
const OTP_WINDOW_MS = 30 * 60 * 1000; // 30 minute send quota window
const OTP_MAX_SENDS_PER_WINDOW = 5;
const OTP_MAX_ATTEMPTS = 5;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_RE = /^[A-Za-z0-9._-]{3,24}$/;
const SIX_DIGIT_RE = /^\d{6}$/;

interface OtpRecord {
  email: string;
  hash: string;
  salt: string;
  expiresAt: number;
  attempts: number;
  lastSentAt: number;
  sendCount: number;
  windowStart: number;
}

const otpStore = new Map<string, OtpRecord>();

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function hashOtpCode(code: string, email: string, salt: string): string {
  return crypto.scryptSync(`${email}:${code}`, salt, 32).toString('hex');
}

function pruneExpired(now: number) {
  for (const [key, rec] of otpStore.entries()) {
    if (now > rec.expiresAt && now - rec.windowStart > OTP_WINDOW_MS) {
      otpStore.delete(key);
    }
  }
}

export function getEmailProvider(): 'resend' | 'brevo' | null {
  const from = (process.env.EMAIL_FROM || '').trim();
  if (!from) return null;
  if ((process.env.RESEND_API_KEY || '').trim()) return 'resend';
  if ((process.env.BREVO_API_KEY || '').trim()) return 'brevo';
  return null;
}

export function isEmailOtpConfigured(): boolean {
  return getEmailProvider() !== null;
}

function buildEmailHtml(code: string, username: string, lang: 'ar' | 'en'): string {
  const safeUser = escapeHtml(username || (lang === 'ar' ? 'لاعبنا العزيز' : 'Player'));
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const title = lang === 'ar' ? 'كود تفعيل حسابك في Steam Family' : 'Your Steam Family Verification Code';
  const greeting = lang === 'ar' ? `مرحباً ${safeUser}،` : `Hi ${safeUser},`;
  const body =
    lang === 'ar'
      ? 'استخدم الكود التالي لتفعيل حسابك الجديد. تنتهي صلاحية الكود خلال 10 دقائق.'
      : 'Enter the code below to verify your new account. This code expires in 10 minutes.';
  const footer =
    lang === 'ar'
      ? 'إذا لم تطلب إنشاء هذا الحساب، يمكنك تجاهل هذه الرسالة بأمان.'
      : "If you didn't request this account, you can safely ignore this email.";

  const logoUrl = 'https://www.steamfamily.store/logo.png';

  return `<!doctype html>
<html lang="${lang}" dir="${dir}">
  <body style="margin:0;padding:24px;background:#080D16;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#E2E8F0;">
    <div style="max-width:460px;margin:0 auto;background:#0F1A2E;border:1px solid rgba(20,200,165,0.35);border-radius:18px;padding:28px;text-align:center;">
      <img src="${logoUrl}" alt="Steam Family" width="60" height="60" style="display:block;margin:0 auto 12px;width:60px;height:60px;border-radius:14px;background:#000;object-fit:cover;" />
      <p style="margin:0 0 8px;font-size:12px;font-weight:800;letter-spacing:1px;color:#14C8A5;text-transform:uppercase;">Steam Family</p>
      <h1 style="margin:0 0 14px;font-size:20px;font-weight:800;color:#FFFFFF;">${title}</h1>
      <p style="margin:0 0 8px;font-size:14px;color:#CBD5E1;">${greeting}</p>
      <p style="margin:0 0 22px;font-size:14px;line-height:1.6;color:#94A3B8;">${body}</p>
      <div style="display:inline-block;padding:14px 28px;border-radius:14px;background:#08101E;border:1px solid rgba(20,200,165,0.45);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:32px;font-weight:900;letter-spacing:8px;color:#14C8A5;">${code}</div>
      <p style="margin:22px 0 0;font-size:12px;color:#64748B;">${footer}</p>
    </div>
  </body>
</html>`;
}

async function dispatchEmail(params: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<boolean> {
  const provider = getEmailProvider();
  const from = (process.env.EMAIL_FROM || '').trim();
  if (!provider || !from) return false;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    if (provider === 'resend') {
      const apiKey = (process.env.RESEND_API_KEY || '').trim();
      const formattedFrom = from.includes('<') ? from : `Steam Family <${from}>`;
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: formattedFrom,
          to: [params.to],
          subject: params.subject,
          html: params.html,
          text: params.text,
        }),
        signal: ctrl.signal,
      });
      return res.ok;
    }

    const apiKey = (process.env.BREVO_API_KEY || '').trim();
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        sender: { email: from, name: 'Steam Family' },
        to: [{ email: params.to }],
        subject: params.subject,
        htmlContent: params.html,
        textContent: params.text,
      }),
      signal: ctrl.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function sendEmailOtp(
  rawEmail: string,
  rawUsername: string,
  rawLang: string
): Promise<
  | { ok: true; expiresInSec: number; cooldownSec: number }
  | { ok: false; status: number; code: string; error: string; retryAfterSec?: number }
> {
  if (!isEmailOtpConfigured()) {
    return {
      ok: false,
      status: 503,
      code: 'otp_not_configured',
      error: 'Email code delivery is not configured yet.',
    };
  }

  const email = rawEmail.trim().toLowerCase();
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
    return { ok: false, status: 400, code: 'invalid_email', error: 'Please enter a valid email address.' };
  }

  const username = rawUsername.trim();
  const safeUsername = USERNAME_RE.test(username) ? username : '';
  const lang: 'ar' | 'en' = rawLang === 'ar' ? 'ar' : 'en';

  const now = Date.now();
  pruneExpired(now);

  const existing = otpStore.get(email);
  if (existing) {
    const sinceLast = now - existing.lastSentAt;
    if (sinceLast < OTP_COOLDOWN_MS) {
      const waitSec = Math.max(1, Math.ceil((OTP_COOLDOWN_MS - sinceLast) / 1000));
      return {
        ok: false,
        status: 429,
        code: 'cooldown',
        error: `Please wait ${waitSec}s before requesting another code.`,
        retryAfterSec: waitSec,
      };
    }
    const withinWindow = now - existing.windowStart < OTP_WINDOW_MS;
    if (withinWindow && existing.sendCount >= OTP_MAX_SENDS_PER_WINDOW) {
      return {
        ok: false,
        status: 429,
        code: 'rate_limited',
        error: 'Too many verification code requests. Please try again later.',
      };
    }
  }

  const code = crypto.randomInt(100000, 1000000).toString();
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashOtpCode(code, email, salt);

  const subject =
    lang === 'ar' ? `${code} - كود تفعيل Steam Family` : `${code} - Your Steam Family Verification Code`;
  const text =
    lang === 'ar'
      ? `كود تفعيل حسابك في Steam Family هو: ${code}\nصالح لمدة 10 دقائق.`
      : `Your Steam Family verification code is: ${code}\nValid for 10 minutes.`;

  const sent = await dispatchEmail({
    to: email,
    subject,
    html: buildEmailHtml(code, safeUsername, lang),
    text,
  });
  if (!sent) {
    return {
      ok: false,
      status: 502,
      code: 'delivery_failed',
      error: 'Could not deliver the verification email right now. Please try again.',
    };
  }

  const withinWindow = existing ? now - existing.windowStart < OTP_WINDOW_MS : false;
  otpStore.set(email, {
    email,
    hash,
    salt,
    expiresAt: now + OTP_TTL_MS,
    attempts: 0,
    lastSentAt: now,
    sendCount: withinWindow && existing ? existing.sendCount + 1 : 1,
    windowStart: withinWindow && existing ? existing.windowStart : now,
  });

  return {
    ok: true,
    expiresInSec: Math.floor(OTP_TTL_MS / 1000),
    cooldownSec: Math.floor(OTP_COOLDOWN_MS / 1000),
  };
}

export function verifyEmailOtp(
  rawEmail: string,
  rawCode: string
): { ok: true } | { ok: false; status: number; code: string; error: string } {
  const email = rawEmail.trim().toLowerCase();
  const code = rawCode.trim();

  if (!email || !EMAIL_RE.test(email)) {
    return { ok: false, status: 400, code: 'invalid_email', error: 'Invalid email address.' };
  }
  if (!SIX_DIGIT_RE.test(code)) {
    return { ok: false, status: 400, code: 'invalid_code_format', error: 'Please enter the 6-digit code.' };
  }

  const rec = otpStore.get(email);
  const now = Date.now();
  if (!rec || now > rec.expiresAt) {
    if (rec && now > rec.expiresAt) otpStore.delete(email);
    return { ok: false, status: 400, code: 'expired', error: 'This code has expired. Please request a new code.' };
  }

  if (rec.attempts >= OTP_MAX_ATTEMPTS) {
    otpStore.delete(email);
    return {
      ok: false,
      status: 429,
      code: 'too_many_attempts',
      error: 'Too many wrong attempts. Please request a new verification code.',
    };
  }

  const candidateHex = hashOtpCode(code, email, rec.salt);
  const expectedBuf = Buffer.from(rec.hash, 'hex');
  const candidateBuf = Buffer.from(candidateHex, 'hex');
  const matches =
    expectedBuf.length === candidateBuf.length && crypto.timingSafeEqual(expectedBuf, candidateBuf);

  if (!matches) {
    rec.attempts += 1;
    if (rec.attempts >= OTP_MAX_ATTEMPTS) {
      otpStore.delete(email);
      return {
        ok: false,
        status: 429,
        code: 'too_many_attempts',
        error: 'Too many wrong attempts. Please request a new verification code.',
      };
    }
    return {
      ok: false,
      status: 400,
      code: 'wrong_code',
      error: 'Incorrect verification code. Please check your email and try again.',
    };
  }

  // Consume one-time code immediately.
  otpStore.delete(email);
  return { ok: true };
}
