// server.ts
import "dotenv/config";
import express from "express";
import crypto4 from "node:crypto";
import path3 from "node:path";
import fs3 from "node:fs";

// server/store.ts
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
var REFERRAL_INVITER_REWARD_PTS = 15;
var REFERRAL_INVITER_REWARD_XP = 25;
var REFERRAL_INVITEE_REWARD_PTS = 10;
var REFERRAL_INVITEE_REWARD_XP = 15;
var REFERRALS_PER_PAYOUT = 1e3;
var REFERRAL_PAYOUT_USD = 5;
var REFERRAL_MIN_RETURN_DELAY_MS = 12 * 3600 * 1e3;
function getUtcDayKey(tsMs = Date.now()) {
  return new Date(tsMs).toISOString().slice(0, 10);
}
function canonicalizeEmail(email) {
  const clean = String(email || "").trim().toLowerCase();
  const at = clean.indexOf("@");
  if (at === -1) return clean;
  let local = clean.slice(0, at);
  const domain = clean.slice(at + 1);
  if (domain === "gmail.com" || domain === "googlemail.com") {
    const plus2 = local.indexOf("+");
    if (plus2 !== -1) local = local.slice(0, plus2);
    local = local.replace(/\./g, "");
    return `${local}@gmail.com`;
  }
  const plus = local.indexOf("+");
  if (plus !== -1) local = local.slice(0, plus);
  return `${local}@${domain}`;
}
function hashReferralValue(value) {
  return crypto.createHash("sha256").update(`steamfamily-ref-fp:${String(value || "").trim().toLowerCase()}`).digest("hex");
}
function generateReferralCode(uid) {
  const hash = crypto.createHash("sha256").update(`steamdrop-ref:${uid}`).digest("hex").slice(0, 8).toUpperCase();
  return `SD${hash}`;
}
var IS_SERVERLESS = Boolean(
  process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NETLIFY
);
var DATA_DIR = IS_SERVERLESS ? path.join("/tmp", "steamdrop-data") : path.resolve(process.cwd(), ".data");
var DB_PATH = path.join(DATA_DIR, "steamdrop.json");
var SECRETS_PATH = path.join(DATA_DIR, ".secrets.json");
function ensureDataDir() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true, mode: 448 });
    }
  } catch {
  }
}
function loadOrCreateSecrets() {
  ensureDataDir();
  try {
    if (fs.existsSync(SECRETS_PATH)) {
      const raw = fs.readFileSync(SECRETS_PATH, "utf8");
      return JSON.parse(raw);
    }
  } catch {
  }
  const generated = {
    sessionSecret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex"),
    encryptionKeyHex: process.env.CRED_ENCRYPTION_KEY || crypto.randomBytes(32).toString("hex")
  };
  try {
    fs.writeFileSync(SECRETS_PATH, JSON.stringify(generated, null, 2), { mode: 384 });
  } catch {
  }
  return generated;
}
var SECRETS = loadOrCreateSecrets();
function hashPassword(password, existingSalt) {
  const salt = existingSalt || crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return { hash: derived, salt };
}
function verifyPassword(password, expectedHash, salt) {
  const derived = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHash, "hex");
  if (derived.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derived, expectedBuf);
}
function encryptCredential(plaintext) {
  const key = Buffer.from(SECRETS.encryptionKeyHex, "hex");
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("base64")}:${tag.toString("base64")}:${encrypted.toString("base64")}`;
}
function decryptCredential(envelope) {
  if (!envelope) return "";
  const parts = envelope.split(":");
  if (parts.length !== 4 || parts[0] !== "v1") return "";
  const key = Buffer.from(SECRETS.encryptionKeyHex, "hex");
  const iv = Buffer.from(parts[1], "base64");
  const tag = Buffer.from(parts[2], "base64");
  const data = Buffer.from(parts[3], "base64");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}
function signSessionToken(uid) {
  const payload = Buffer.from(JSON.stringify({ uid, exp: Date.now() + 1e3 * 60 * 60 * 24 * 14 })).toString("base64url");
  const sig = crypto.createHmac("sha256", SECRETS.sessionSecret).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}
function verifySessionToken(token) {
  if (!token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = crypto.createHmac("sha256", SECRETS.sessionSecret).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!parsed.uid || Date.now() > parsed.exp) return null;
    return parsed.uid;
  } catch {
    return null;
  }
}
function signAdSessionToken(data) {
  const payload = Buffer.from(JSON.stringify(data)).toString("base64url");
  const sig = crypto.createHmac("sha256", SECRETS.sessionSecret).update(`ad:${payload}`).digest("base64url");
  return `${payload}.${sig}`;
}
function verifyAdSessionToken(token) {
  if (!token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = crypto.createHmac("sha256", SECRETS.sessionSecret).update(`ad:${payload}`).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!parsed.id || !parsed.uid || parsed.purpose !== "store" && parsed.purpose !== "wheel" || typeof parsed.startedAt !== "number") {
      return null;
    }
    return {
      id: parsed.id,
      uid: parsed.uid,
      purpose: parsed.purpose,
      startedAt: parsed.startedAt
    };
  } catch {
    return null;
  }
}
function levelFromXp(xp) {
  return Math.max(1, Math.floor(xp / 100) + 1);
}
function sanitizeUser(u) {
  return {
    id: u.id,
    email: u.email,
    username: u.username,
    displayName: u.displayName || "",
    avatarUrl: u.avatarUrl || "",
    avatarFrame: u.avatarFrame || "",
    bannerUrl: u.bannerUrl || "",
    bannerStyle: u.bannerStyle || "",
    xp: u.xp,
    level: levelFromXp(u.xp),
    points: u.points,
    plan: u.plan,
    planUntil: u.planUntil,
    role: u.role,
    nameColor: u.nameColor,
    badge: u.badge,
    bio: u.bio,
    createdAt: u.createdAt,
    unlocksToday: u.unlocksToday,
    spinsToday: u.spinsDate === (/* @__PURE__ */ new Date()).toISOString().slice(0, 10) ? u.spinsToday ?? 0 : 0,
    storeAdsToday: u.storeAdsDate === (/* @__PURE__ */ new Date()).toISOString().slice(0, 10) ? u.storeAdsToday ?? 0 : 0,
    referralCode: u.referralCode || generateReferralCode(u.id),
    referredBy: u.referredBy || null,
    referralsCount: u.referralsCount ?? 0,
    referralPointsEarned: u.referralPointsEarned ?? 0
  };
}
function createInitialState() {
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const makeLeader = (id, username, xp, role, nameColor, badge, plan) => {
    const randomPass = crypto.randomBytes(24).toString("hex");
    const { hash, salt } = hashPassword(randomPass);
    return {
      id,
      email: `${id}@community.steamdrop.local`,
      username,
      passwordHash: hash,
      salt,
      xp,
      points: 120,
      plan,
      planUntil: null,
      role,
      nameColor,
      badge,
      bio: "Verified Steam Family community contributor.",
      createdAt: "2025-03-10T12:00:00.000Z",
      disabled: false,
      unlocksToday: 0,
      unlocksDate: now.slice(0, 10),
      isSeededLeader: true
    };
  };
  const leaders = [
    makeLeader("owner-omar", "Omar", 71189, "admin", "#F5B942", "crown", "pro"),
    makeLeader("lead-aryose", "ARYOSE", 38716, "user", "#38BDF8", "medal", "pro"),
    makeLeader("lead-khaled", "KHALED", 30841, "user", "#F8FAFC", "star", "premium"),
    makeLeader("lead-sinjo", "SINJO", 27286, "user", "#E2E8F0", "", "free"),
    makeLeader("lead-chifou", "Chifou", 19244, "user", "#F5B942", "diamond", "pro"),
    makeLeader("lead-pitfall", "Pitfall", 16624, "user", "#E2E8F0", "", "free"),
    makeLeader("lead-oned", "ONED", 10811, "user", "#E2E8F0", "", "free"),
    makeLeader("lead-hirmano", "Hirmano", 9555, "mod", "#4ADE80", "bolt", "pro"),
    makeLeader("lead-limited", "Limited", 8097, "user", "#E2E8F0", "", "free"),
    makeLeader("lead-zwyyyyx", "zwyyyyx", 6521, "user", "#E2E8F0", "", "free")
  ];
  const giveaways = [
    {
      id: "gw-tg-drop",
      title: "Steam Family Pro Membership Giveaway",
      description: "Join our Telegram channel @omarr_rr1, message or check the pinned post for the entry code, and enter for a full year of Pro.",
      prize: "1-Year Pro VIP",
      status: "active",
      maxEntries: 500,
      entries: ["lead-aryose", "lead-khaled"],
      endsAt: "Jan 30, 2027",
      taskLabel: "Join Telegram @omarr_rr1 & enter the code",
      taskUrl: "https://t.me/omarr_rr1",
      secretCodeHash: null,
      requiresCode: false,
      winner: null
    },
    {
      id: "gw-re-requiem",
      title: "Resident Evil Requiem Offline",
      description: "Resident Evil Requiem Offline Activation giveaway. Winner receives verified Steam offline access details via Telegram.",
      prize: "Offline Activation",
      status: "ended",
      maxEntries: 1e4,
      entries: Array.from({ length: 30 }, (_, i) => `u-${i}`),
      endsAt: "Aug 20, 2026",
      taskLabel: "Join Telegram Channel And Write The Code Below",
      taskUrl: "https://t.me/omarr_rr1",
      secretCodeHash: null,
      requiresCode: true,
      winner: "belkxcem"
    },
    {
      id: "gw-ac-shadows",
      title: "Assassin's Creed Shadows",
      description: "Assassin's Creed Shadows Offline Activation giveaway. Delivered privately to the selected winner.",
      prize: "Assassin's Creed...",
      status: "ended",
      maxEntries: 1e3,
      entries: Array.from({ length: 19 }, (_, i) => `u-${i}`),
      endsAt: "Jul 7, 2026",
      taskLabel: "Open the link and copy the code",
      taskUrl: "https://t.me/omarr_rr1",
      secretCodeHash: null,
      requiresCode: true,
      winner: "Gandraft"
    }
  ];
  const products = [];
  return {
    users: [],
    drops: [],
    comments: [],
    giveaways,
    products,
    messages: [],
    notifications: [],
    redeemCodes: [
      {
        code: "WELCOME-XP",
        rewardPlan: "points",
        pointsBonus: 25,
        durationDays: 0,
        maxUses: 1e3,
        usedBy: []
      },
      ...getSeededSubscriptionCodes()
    ],
    adSessions: [],
    planGrants: getSeededPlanGrants(),
    referrals: [],
    referralPayouts: [],
    config: {
      telegramUrl: "https://t.me/omarr_rr1",
      telegramHandle: "@omarr_rr1",
      dailyFreeUnlockLimit: 5,
      autoDisableReportThreshold: 5,
      memberCountOffset: 0,
      announcement: "",
      maintenanceMode: false
    }
  };
}
function getSeededPlanGrants() {
  return [
    {
      email: "mouhebmouheb121@gmail.com",
      plan: "pro",
      pointsBonus: 1e3,
      durationDays: 365,
      appliedAt: null
    }
  ];
}
var OWNER_EMAIL = (process.env.OWNER_EMAIL || "omar56417943@gmail.com").trim().toLowerCase();
var ADMIN_EMAILS = Array.from(/* @__PURE__ */ new Set([OWNER_EMAIL, "mouhebmouheb121@gmail.com"]));
function isOwnerUser(user) {
  if (!user || user.isSeededLeader) return false;
  return ADMIN_EMAILS.includes(user.email.toLowerCase());
}
function hashRedeemCode(raw) {
  const normalized = raw.trim().toUpperCase().replace(/\s+/g, "");
  return crypto.createHash("sha256").update(normalized).digest("hex");
}
function maskRedeemCode(code) {
  const parts = code.split("-");
  if (parts.length >= 4) {
    return `${parts[0]}-${parts[1]}-\u2022\u2022\u2022\u2022-${parts[parts.length - 1]}`;
  }
  return `\u2022\u2022\u2022\u2022-${code.slice(-4)}`;
}
var CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function randomCodeGroup(len = 4) {
  const bytes = crypto.randomBytes(len);
  let out = "";
  for (let i = 0; i < len; i++) {
    out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return out;
}
function generateRedeemCodeString(plan) {
  const prefix = plan === "pro" ? "PRO" : plan === "premium" ? "PRM" : "PTS";
  return `SD-${prefix}-${randomCodeGroup(4)}-${randomCodeGroup(4)}-${randomCodeGroup(4)}`;
}
function getSeededSubscriptionCodes() {
  const proHashes = [
    "a540184b68b1b74c5584948a3f9353d46e94054e68e3d67ba6124138cf29c227",
    "1327cc27fcc126458ae76d9c82d5f15f54c1ede5d0e665b65b3f148d6049a31d",
    "13ba02d09f59d07a9d9e68a38404f30ee61096b1b190b3b31d0e281c5478069c",
    "890f8b1d84786c6716a6e172dbd95dbedf1daa7d46851120981650a9ea94f967",
    "85f20b88d96b750134fc2bbc9d00d0c6404f707c1175ded60cefe9134c574a0d",
    "17b35a0eeac1cb9e33b992c13e12805bba49e4e8c9cb4be242322570291e060a",
    "e15433b21c7d3adc33528bdfeccfd3162dabf5d642ac0c1d15d052896ae5c9ee",
    "745514e47b01e9c910e3ee6d1f525dd02a2566351254b570c0e2163bef0a28a1",
    "125f9ed18b7bc9d0136c0258e431533d26208ccbbb7ec6db95d94ddc1f0336d4",
    "bdf1cfba9665d26436222522af32f643a197797670d390da83712cc8e703e2c4"
  ];
  const premiumHashes = [
    "81f9f99a09494d85e558590a31fe264567c071f22a4247e99f5bb86dcef21008",
    "c750645905d814815bd29578ab6b9d17906fce6c5e5e8a57dfd4dec4e1dcadb9",
    "da38383dcaf98356d3b740cb482424ca6b4787dcbb6d32993495a4f4e7c291a5",
    "22f75e299fc165d532713ba0b70bf3a856f20ab287fda4a3578ae6775fc54c1d",
    "2d296a53700a6171256face0e818b9cad527ce11059cc881eba6c51a72bba71b"
  ];
  return [
    ...proHashes.map((codeHash, i) => ({
      id: `rc-pro-${i + 1}`,
      codeHash,
      preview: `SD-PRO-\u2022\u2022\u2022\u2022-SEED${i + 1}`,
      label: "Initial Pro Pack",
      createdAt: "2026-12-19T10:37:00.000Z",
      rewardPlan: "pro",
      pointsBonus: 1e3,
      durationDays: 365,
      maxUses: 1,
      usedBy: []
    })),
    ...premiumHashes.map((codeHash, i) => ({
      id: `rc-prm-${i + 1}`,
      codeHash,
      preview: `SD-PRM-\u2022\u2022\u2022\u2022-SEED${i + 1}`,
      label: "Initial Premium Pack",
      createdAt: "2026-12-19T10:37:00.000Z",
      rewardPlan: "premium",
      pointsBonus: 0,
      durationDays: 30,
      maxUses: 1,
      usedBy: []
    }))
  ];
}
function ensureSeededRedeemCodes(db) {
  if (!Array.isArray(db.redeemCodes)) {
    db.redeemCodes = createInitialState().redeemCodes;
    return true;
  }
  let changed = false;
  for (const seeded of getSeededSubscriptionCodes()) {
    const existing = db.redeemCodes.find((c) => c.codeHash === seeded.codeHash);
    if (!existing) {
      db.redeemCodes.push({ ...seeded, usedBy: [] });
      changed = true;
    } else if (!existing.id || !existing.preview) {
      existing.id = existing.id || seeded.id;
      existing.preview = existing.preview || seeded.preview;
      existing.label = existing.label || seeded.label;
      existing.createdAt = existing.createdAt || seeded.createdAt;
      changed = true;
    }
  }
  return changed;
}
function applyPendingPlanGrants(db, targetUser) {
  if (!Array.isArray(db.planGrants) || db.planGrants.length === 0) return false;
  let changed = false;
  const candidates = targetUser ? [targetUser] : db.users;
  for (const grant of db.planGrants) {
    if (grant.appliedAt) continue;
    const match = candidates.find(
      (u) => !u.disabled && !u.isSeededLeader && u.email.toLowerCase() === grant.email.toLowerCase()
    );
    if (!match) continue;
    match.plan = grant.plan;
    match.planUntil = new Date(Date.now() + grant.durationDays * 864e5).toISOString();
    match.points += grant.pointsBonus;
    grant.appliedAt = (/* @__PURE__ */ new Date()).toISOString();
    db.notifications.unshift({
      id: newId("n"),
      uid: match.id,
      title: `${grant.plan.toUpperCase()} VIP Plan Activated!`,
      body: `Your ${grant.plan.toUpperCase()} membership ($2.99/month) is now active for ${grant.durationDays} days with +${grant.pointsBonus} points.`,
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      read: false
    });
    changed = true;
  }
  return changed;
}
function ensureSeededPlanGrants(db) {
  if (!Array.isArray(db.planGrants)) {
    db.planGrants = getSeededPlanGrants();
    return true;
  }
  let changed = false;
  for (const seeded of getSeededPlanGrants()) {
    if (!db.planGrants.some((g) => g.email.toLowerCase() === seeded.email.toLowerCase())) {
      db.planGrants.push({ ...seeded });
      changed = true;
    }
  }
  return changed;
}
var cachedDb = null;
var cachedDbMtimeMs = 0;
function getDb() {
  ensureDataDir();
  if (fs.existsSync(DB_PATH)) {
    try {
      const stat = fs.statSync(DB_PATH);
      if (cachedDb && stat.mtimeMs === cachedDbMtimeMs) {
        return cachedDb;
      }
      const parsed = JSON.parse(fs.readFileSync(DB_PATH, "utf8"));
      const rawUsers = Array.isArray(parsed.users) ? parsed.users : [];
      const realUsers = rawUsers.filter((u) => !u.isSeededLeader);
      const missingPlanGrantsField = !Array.isArray(parsed.planGrants);
      cachedDb = {
        ...createInitialState(),
        ...parsed,
        users: realUsers,
        adSessions: Array.isArray(parsed.adSessions) ? parsed.adSessions : [],
        planGrants: missingPlanGrantsField ? getSeededPlanGrants() : parsed.planGrants,
        referrals: Array.isArray(parsed.referrals) ? parsed.referrals : [],
        referralPayouts: Array.isArray(parsed.referralPayouts) ? parsed.referralPayouts : [],
        config: {
          ...createInitialState().config,
          ...parsed.config || {},
          memberCountOffset: 0
        }
      };
      let normalizedExisting = false;
      for (const u of cachedDb.users) {
        if (!u.referralCode) {
          u.referralCode = generateReferralCode(u.id);
          normalizedExisting = true;
        }
      }
      cachedDbMtimeMs = stat.mtimeMs;
      const seededAdded = ensureSeededPlanGrants(cachedDb);
      const codesAdded = ensureSeededRedeemCodes(cachedDb);
      const grantsApplied = applyPendingPlanGrants(cachedDb);
      if (realUsers.length !== rawUsers.length || missingPlanGrantsField || seededAdded || codesAdded || grantsApplied || normalizedExisting) {
        saveDb(cachedDb);
      }
      return cachedDb;
    } catch {
    }
  }
  cachedDb = createInitialState();
  saveDb(cachedDb);
  return cachedDb;
}
function saveDb(db) {
  ensureDataDir();
  const tmp = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2), { mode: 384 });
  fs.renameSync(tmp, DB_PATH);
  cachedDb = db;
  try {
    cachedDbMtimeMs = fs.statSync(DB_PATH).mtimeMs;
  } catch {
    cachedDbMtimeMs = Date.now();
  }
}
function newId(prefix) {
  return `${prefix}-${crypto.randomBytes(6).toString("hex")}`;
}

// server/steamVerifier.ts
function cleanInput(raw) {
  return raw.replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, "").trim();
}
function extractTag(xml, tag) {
  const re = new RegExp(`<${tag}><!\\[CDATA\\[([\\s\\S]*?)\\]\\]><\\/${tag}>|<${tag}>([^<]*)<\\/${tag}>`, "i");
  const m = xml.match(re);
  if (!m) return "";
  return (m[1] ?? m[2] ?? "").trim();
}
function normalizeTarget(raw) {
  const input = cleanInput(raw);
  if (!input || input.length > 200) return null;
  const profileUrlMatch = input.match(/steamcommunity\.com\/profiles\/(\d{17})/i);
  if (profileUrlMatch) {
    const id = profileUrlMatch[1];
    return { kind: "profiles", value: id, url: `https://steamcommunity.com/profiles/${id}` };
  }
  const vanityUrlMatch = input.match(/steamcommunity\.com\/id\/([A-Za-z0-9._-]{2,64})/i);
  if (vanityUrlMatch) {
    const slug = vanityUrlMatch[1];
    return { kind: "id", value: slug, url: `https://steamcommunity.com/id/${encodeURIComponent(slug)}` };
  }
  if (/^\d{17}$/.test(input)) {
    return { kind: "profiles", value: input, url: `https://steamcommunity.com/profiles/${input}` };
  }
  if (/^[A-Za-z0-9._-]{2,64}$/.test(input)) {
    return { kind: "id", value: input, url: `https://steamcommunity.com/id/${encodeURIComponent(input)}` };
  }
  return null;
}
async function verifySteamProfileOnSteam(rawInput) {
  const cleaned = cleanInput(rawInput || "");
  if (!cleaned) {
    return { ok: false, code: "EMPTY", error: "Please enter a Steam username, profile URL, or SteamID64." };
  }
  const target = normalizeTarget(cleaned);
  if (!target) {
    return {
      ok: false,
      code: "INVALID_FORMAT",
      error: "Invalid Steam handle or URL format. Use letters, numbers, _, -, ., a SteamID64 (17 digits), or a steamcommunity.com URL."
    };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9e3);
  try {
    const xmlUrl = `${target.url}/?xml=1`;
    const res = await fetch(xmlUrl, {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "User-Agent": "SteamDrop-Verifier/1.0",
        Accept: "application/xml,text/xml;q=0.9,*/*;q=0.8"
      }
    });
    if (!res.ok) {
      if (res.status === 404) {
        return {
          ok: false,
          code: "NOT_FOUND",
          kind: target.kind,
          error: target.kind === "id" ? "No public Steam profile exists at /id/" + target.value + ". Steam keeps login names private \u2014 paste your public Steam Profile URL or 17-digit SteamID64 to verify." : "This Steam account does not exist on Steam. Publishing is blocked."
        };
      }
      return {
        ok: false,
        code: "NETWORK_ERROR",
        error: `Steam returned HTTP ${res.status}. Please try again shortly.`
      };
    }
    const xml = await res.text();
    const errText = extractTag(xml, "error");
    const steamId64 = extractTag(xml, "steamID64");
    if (errText || !steamId64 || !/^\d{17}$/.test(steamId64)) {
      return {
        ok: false,
        code: "NOT_FOUND",
        kind: target.kind,
        error: target.kind === "id" ? `No public Steam profile exists at /id/${target.value}. Steam keeps login names private \u2014 verify using the account's public Steam Profile URL or 17-digit SteamID64.` : errText || "The specified Steam profile could not be found on Steam."
      };
    }
    const personaName = extractTag(xml, "steamID") || target.value;
    const avatarUrl = extractTag(xml, "avatarFull") || extractTag(xml, "avatarMedium") || "";
    const privacyState = extractTag(xml, "privacyState") || "unknown";
    const onlineState = extractTag(xml, "onlineState") || "offline";
    const vacBanned = extractTag(xml, "vacBanned") === "1";
    const tradeBanState = extractTag(xml, "tradeBanState") || "None";
    const isLimitedAccount = extractTag(xml, "isLimitedAccount") === "1";
    return {
      ok: true,
      profile: {
        exists: true,
        steamId64,
        personaName,
        profileUrl: `https://steamcommunity.com/profiles/${steamId64}`,
        avatarUrl,
        privacyState,
        onlineState,
        vacBanned,
        tradeBanState,
        isLimitedAccount,
        queryNormalized: target.value
      }
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return {
      ok: false,
      code: "NETWORK_ERROR",
      error: isAbort ? "Steam verification timed out. Please retry." : "Unable to reach Steam Community to verify this account right now."
    };
  } finally {
    clearTimeout(timer);
  }
}

// server/firebaseToken.ts
import crypto2 from "node:crypto";
import fs2 from "node:fs";
import path2 from "node:path";
var cachedProjectId = null;
var cachedKeys = [];
var cachedKeysExpiresAt = 0;
function getFirebaseProjectId() {
  if (cachedProjectId) return cachedProjectId;
  if (process.env.FIREBASE_PROJECT_ID) {
    cachedProjectId = process.env.FIREBASE_PROJECT_ID;
    return cachedProjectId;
  }
  try {
    const configPath = path2.resolve(process.cwd(), "firebase-applet-config.json");
    if (fs2.existsSync(configPath)) {
      const parsed = JSON.parse(fs2.readFileSync(configPath, "utf8"));
      if (parsed.projectId) {
        cachedProjectId = parsed.projectId;
        return cachedProjectId;
      }
    }
  } catch {
  }
  return null;
}
async function fetchPublicKeys() {
  if (cachedKeys.length > 0 && Date.now() < cachedKeysExpiresAt) {
    return cachedKeys;
  }
  const res = await fetch(
    "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"
  );
  if (!res.ok) {
    throw new Error(`Failed to fetch Firebase JWKS (${res.status})`);
  }
  const cacheControl = res.headers.get("cache-control") || "";
  const match = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeMs = match ? Math.max(60, Number(match[1])) * 1e3 : 36e5;
  const body = await res.json();
  cachedKeys = Array.isArray(body.keys) ? body.keys : [];
  cachedKeysExpiresAt = Date.now() + maxAgeMs;
  return cachedKeys;
}
function decodeBase64UrlJson(segment) {
  try {
    return JSON.parse(Buffer.from(segment, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}
async function verifyFirebaseIdToken(idToken) {
  const projectId = getFirebaseProjectId();
  if (!projectId || !idToken) return null;
  const parts = idToken.split(".");
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  const header = decodeBase64UrlJson(headerB64);
  const payload = decodeBase64UrlJson(payloadB64);
  if (!header || !payload) return null;
  if (header.alg !== "RS256" || !header.kid) return null;
  const nowSec = Math.floor(Date.now() / 1e3);
  if (payload.aud !== projectId) return null;
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) return null;
  if (typeof payload.sub !== "string" || payload.sub.length === 0 || payload.sub.length > 128) return null;
  if (typeof payload.exp !== "number" || payload.exp <= nowSec) return null;
  if (typeof payload.iat !== "number" || payload.iat > nowSec + 300) return null;
  try {
    const keys = await fetchPublicKeys();
    const jwk = keys.find((k) => k.kid === header.kid);
    if (!jwk) return null;
    const publicKey = crypto2.createPublicKey({ key: jwk, format: "jwk" });
    const verifier = crypto2.createVerify("RSA-SHA256");
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const ok = verifier.verify(publicKey, Buffer.from(sigB64, "base64url"));
    if (!ok) return null;
    const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
    if (!email) return null;
    return {
      uid: payload.sub,
      email,
      emailVerified: payload.email_verified === true
    };
  } catch {
    return null;
  }
}

// server/emailOtp.ts
import crypto3 from "node:crypto";
var OTP_TTL_MS = 10 * 60 * 1e3;
var OTP_COOLDOWN_MS = 60 * 1e3;
var OTP_WINDOW_MS = 30 * 60 * 1e3;
var OTP_MAX_SENDS_PER_WINDOW = 5;
var OTP_MAX_ATTEMPTS = 5;
var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
var USERNAME_RE = /^[A-Za-z0-9._-]{3,24}$/;
var SIX_DIGIT_RE = /^\d{6}$/;
var otpStore = /* @__PURE__ */ new Map();
function escapeHtml(raw) {
  return raw.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function hashOtpCode(code, email, salt) {
  return crypto3.scryptSync(`${email}:${code}`, salt, 32).toString("hex");
}
function pruneExpired(now) {
  for (const [key, rec] of otpStore.entries()) {
    if (now > rec.expiresAt && now - rec.windowStart > OTP_WINDOW_MS) {
      otpStore.delete(key);
    }
  }
}
function getEmailProvider() {
  const from = (process.env.EMAIL_FROM || "").trim();
  if (!from) return null;
  if ((process.env.RESEND_API_KEY || "").trim()) return "resend";
  if ((process.env.BREVO_API_KEY || "").trim()) return "brevo";
  return null;
}
function isEmailOtpConfigured() {
  return getEmailProvider() !== null;
}
function buildEmailHtml(code, username, lang) {
  const safeUser = escapeHtml(username || (lang === "ar" ? "\u0644\u0627\u0639\u0628\u0646\u0627 \u0627\u0644\u0639\u0632\u064A\u0632" : "Player"));
  const dir = lang === "ar" ? "rtl" : "ltr";
  const title = lang === "ar" ? "\u0643\u0648\u062F \u062A\u0641\u0639\u064A\u0644 \u062D\u0633\u0627\u0628\u0643 \u0641\u064A Steam Family" : "Your Steam Family Verification Code";
  const greeting = lang === "ar" ? `\u0645\u0631\u062D\u0628\u0627\u064B ${safeUser}\u060C` : `Hi ${safeUser},`;
  const body = lang === "ar" ? "\u0627\u0633\u062A\u062E\u062F\u0645 \u0627\u0644\u0643\u0648\u062F \u0627\u0644\u062A\u0627\u0644\u064A \u0644\u062A\u0641\u0639\u064A\u0644 \u062D\u0633\u0627\u0628\u0643 \u0627\u0644\u062C\u062F\u064A\u062F. \u062A\u0646\u062A\u0647\u064A \u0635\u0644\u0627\u062D\u064A\u0629 \u0627\u0644\u0643\u0648\u062F \u062E\u0644\u0627\u0644 10 \u062F\u0642\u0627\u0626\u0642." : "Enter the code below to verify your new account. This code expires in 10 minutes.";
  const footer = lang === "ar" ? "\u0625\u0630\u0627 \u0644\u0645 \u062A\u0637\u0644\u0628 \u0625\u0646\u0634\u0627\u0621 \u0647\u0630\u0627 \u0627\u0644\u062D\u0633\u0627\u0628\u060C \u064A\u0645\u0643\u0646\u0643 \u062A\u062C\u0627\u0647\u0644 \u0647\u0630\u0647 \u0627\u0644\u0631\u0633\u0627\u0644\u0629 \u0628\u0623\u0645\u0627\u0646." : "If you didn't request this account, you can safely ignore this email.";
  const logoUrl = "https://www.steamfamily.store/logo.png";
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
async function dispatchEmail(params) {
  const provider = getEmailProvider();
  const from = (process.env.EMAIL_FROM || "").trim();
  if (!provider || !from) return false;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 1e4);
  try {
    if (provider === "resend") {
      const apiKey2 = (process.env.RESEND_API_KEY || "").trim();
      const formattedFrom = from.includes("<") ? from : `Steam Family <${from}>`;
      const res2 = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey2}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          from: formattedFrom,
          to: [params.to],
          subject: params.subject,
          html: params.html,
          text: params.text
        }),
        signal: ctrl.signal
      });
      return res2.ok;
    }
    const apiKey = (process.env.BREVO_API_KEY || "").trim();
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": apiKey,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        sender: { email: from, name: "Steam Family" },
        to: [{ email: params.to }],
        subject: params.subject,
        htmlContent: params.html,
        textContent: params.text
      }),
      signal: ctrl.signal
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
async function sendEmailOtp(rawEmail, rawUsername, rawLang) {
  if (!isEmailOtpConfigured()) {
    return {
      ok: false,
      status: 503,
      code: "otp_not_configured",
      error: "Email code delivery is not configured yet."
    };
  }
  const email = rawEmail.trim().toLowerCase();
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
    return { ok: false, status: 400, code: "invalid_email", error: "Please enter a valid email address." };
  }
  const username = rawUsername.trim();
  const safeUsername = USERNAME_RE.test(username) ? username : "";
  const lang = rawLang === "ar" ? "ar" : "en";
  const now = Date.now();
  pruneExpired(now);
  const existing = otpStore.get(email);
  if (existing) {
    const sinceLast = now - existing.lastSentAt;
    if (sinceLast < OTP_COOLDOWN_MS) {
      const waitSec = Math.max(1, Math.ceil((OTP_COOLDOWN_MS - sinceLast) / 1e3));
      return {
        ok: false,
        status: 429,
        code: "cooldown",
        error: `Please wait ${waitSec}s before requesting another code.`,
        retryAfterSec: waitSec
      };
    }
    const withinWindow2 = now - existing.windowStart < OTP_WINDOW_MS;
    if (withinWindow2 && existing.sendCount >= OTP_MAX_SENDS_PER_WINDOW) {
      return {
        ok: false,
        status: 429,
        code: "rate_limited",
        error: "Too many verification code requests. Please try again later."
      };
    }
  }
  const code = crypto3.randomInt(1e5, 1e6).toString();
  const salt = crypto3.randomBytes(16).toString("hex");
  const hash = hashOtpCode(code, email, salt);
  const subject = lang === "ar" ? `${code} - \u0643\u0648\u062F \u062A\u0641\u0639\u064A\u0644 Steam Family` : `${code} - Your Steam Family Verification Code`;
  const text = lang === "ar" ? `\u0643\u0648\u062F \u062A\u0641\u0639\u064A\u0644 \u062D\u0633\u0627\u0628\u0643 \u0641\u064A Steam Family \u0647\u0648: ${code}
\u0635\u0627\u0644\u062D \u0644\u0645\u062F\u0629 10 \u062F\u0642\u0627\u0626\u0642.` : `Your Steam Family verification code is: ${code}
Valid for 10 minutes.`;
  const sent = await dispatchEmail({
    to: email,
    subject,
    html: buildEmailHtml(code, safeUsername, lang),
    text
  });
  if (!sent) {
    return {
      ok: false,
      status: 502,
      code: "delivery_failed",
      error: "Could not deliver the verification email right now. Please try again."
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
    windowStart: withinWindow && existing ? existing.windowStart : now
  });
  return {
    ok: true,
    expiresInSec: Math.floor(OTP_TTL_MS / 1e3),
    cooldownSec: Math.floor(OTP_COOLDOWN_MS / 1e3)
  };
}
function verifyEmailOtp(rawEmail, rawCode) {
  const email = rawEmail.trim().toLowerCase();
  const code = rawCode.trim();
  if (!email || !EMAIL_RE.test(email)) {
    return { ok: false, status: 400, code: "invalid_email", error: "Invalid email address." };
  }
  if (!SIX_DIGIT_RE.test(code)) {
    return { ok: false, status: 400, code: "invalid_code_format", error: "Please enter the 6-digit code." };
  }
  const rec = otpStore.get(email);
  const now = Date.now();
  if (!rec || now > rec.expiresAt) {
    if (rec && now > rec.expiresAt) otpStore.delete(email);
    return { ok: false, status: 400, code: "expired", error: "This code has expired. Please request a new code." };
  }
  if (rec.attempts >= OTP_MAX_ATTEMPTS) {
    otpStore.delete(email);
    return {
      ok: false,
      status: 429,
      code: "too_many_attempts",
      error: "Too many wrong attempts. Please request a new verification code."
    };
  }
  const candidateHex = hashOtpCode(code, email, rec.salt);
  const expectedBuf = Buffer.from(rec.hash, "hex");
  const candidateBuf = Buffer.from(candidateHex, "hex");
  const matches = expectedBuf.length === candidateBuf.length && crypto3.timingSafeEqual(expectedBuf, candidateBuf);
  if (!matches) {
    rec.attempts += 1;
    if (rec.attempts >= OTP_MAX_ATTEMPTS) {
      otpStore.delete(email);
      return {
        ok: false,
        status: 429,
        code: "too_many_attempts",
        error: "Too many wrong attempts. Please request a new verification code."
      };
    }
    return {
      ok: false,
      status: 400,
      code: "wrong_code",
      error: "Incorrect verification code. Please check your email and try again."
    };
  }
  otpStore.delete(email);
  return { ok: true };
}

// server.ts
var COOKIE_NAME = "sd_session";
var PORT = Number(process.env.PORT || 3e3);
function parseCookies(req) {
  const header = req.headers.cookie || "";
  const out = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    out[key] = val;
  }
  return out;
}
function setSessionCookie(req, res, token) {
  const isHttps = req.secure || String(req.headers["x-forwarded-proto"] || "").includes("https") || process.env.NODE_ENV === "production";
  const attrs = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    `SameSite=${isHttps ? "None" : "Lax"}`,
    isHttps ? "Secure" : "",
    isHttps ? "Partitioned" : "",
    `Max-Age=${60 * 60 * 24 * 14}`
  ].filter(Boolean);
  res.setHeader("Set-Cookie", attrs.join("; "));
}
function clearSessionCookie(req, res) {
  const isHttps = req.secure || String(req.headers["x-forwarded-proto"] || "").includes("https") || process.env.NODE_ENV === "production";
  const attrs = [
    `${COOKIE_NAME}=`,
    "Path=/",
    "HttpOnly",
    "Max-Age=0",
    `SameSite=${isHttps ? "None" : "Lax"}`,
    isHttps ? "Secure" : "",
    isHttps ? "Partitioned" : ""
  ].filter(Boolean);
  res.setHeader("Set-Cookie", attrs.join("; "));
}
function extractBearerToken(req) {
  const header = req.headers.authorization;
  if (typeof header !== "string") return void 0;
  const match = header.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim();
  return token || void 0;
}
function getAuthContext(req) {
  const db = getDb();
  const bearer = extractBearerToken(req);
  if (bearer) {
    const uid = verifySessionToken(bearer);
    if (uid) {
      const user = db.users.find((u) => u.id === uid && !u.disabled);
      if (user) return { user, via: "bearer" };
    }
  }
  const cookies = parseCookies(req);
  const cookieToken = cookies[COOKIE_NAME];
  if (cookieToken) {
    const uid = verifySessionToken(cookieToken);
    if (uid) {
      const user = db.users.find((u) => u.id === uid && !u.disabled);
      if (user) return { user, via: "cookie" };
    }
  }
  return null;
}
function getAuthUser(req) {
  return getAuthContext(req)?.user ?? null;
}
function isSameOriginMutation(req) {
  if (req.headers["x-requested-with"]) return true;
  const origin = req.headers.origin;
  if (typeof origin !== "string" || !origin) return false;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const expectedHost = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim().toLowerCase();
    return Boolean(expectedHost && originHost === expectedHost);
  } catch {
    return false;
  }
}
async function requireAuth(req, res, next) {
  const ctx = getAuthContext(req);
  if (ctx) {
    const isMutation = ["POST", "PUT", "PATCH", "DELETE"].includes(req.method.toUpperCase());
    if (ctx.via === "cookie" && isMutation && !isSameOriginMutation(req)) {
      res.status(403).json({ error: "Request origin could not be verified." });
      return;
    }
    req.authUser = ctx.user;
    next();
    return;
  }
  const fbToken = extractFirebaseHeaderToken(req);
  if (fbToken) {
    try {
      const verified = await verifyFirebaseIdToken(fbToken);
      if (verified) {
        const db = getDb();
        let user = db.users.find(
          (u) => !u.isSeededLeader && (u.id === verified.uid || u.email.toLowerCase() === verified.email)
        );
        if (!user) {
          const cloudProfile = await fetchVerifiedFirestoreUser(verified.uid, fbToken);
          const emailPrefix = verified.email.split("@")[0].replace(/[^A-Za-z0-9._-]/g, "").slice(0, 18) || "user";
          const { hash, salt } = hashPassword(crypto4.randomBytes(24).toString("hex"));
          let username = cloudProfile?.username && /^[A-Za-z0-9._-]{3,24}$/.test(cloudProfile.username) ? cloudProfile.username : emailPrefix.length >= 3 ? emailPrefix : `${emailPrefix}_sd`;
          if (db.users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
            username = `${username.slice(0, 19)}_${crypto4.randomBytes(2).toString("hex")}`;
          }
          user = {
            id: verified.uid,
            email: verified.email,
            username,
            displayName: cloudProfile?.displayName || "",
            avatarUrl: cloudProfile?.avatarUrl || "",
            avatarFrame: cloudProfile?.avatarFrame || "",
            bannerUrl: cloudProfile?.bannerUrl || "",
            bannerStyle: cloudProfile?.bannerStyle || "",
            passwordHash: hash,
            salt,
            xp: cloudProfile?.xp ?? 1,
            points: cloudProfile?.points ?? 0,
            plan: cloudProfile?.plan ?? "free",
            planUntil: cloudProfile?.planUntil ?? null,
            role: isOwnerUser({ email: verified.email }) ? "admin" : "user",
            nameColor: cloudProfile?.nameColor || "#E2E8F0",
            badge: cloudProfile?.badge || "",
            bio: cloudProfile?.bio || "",
            createdAt: (/* @__PURE__ */ new Date()).toISOString(),
            disabled: false,
            unlocksToday: 0,
            unlocksDate: (/* @__PURE__ */ new Date()).toISOString().slice(0, 10)
          };
          db.users.push(user);
          saveDb(db);
        }
        if (user.disabled) {
          res.status(403).json({ error: "This account has been disabled." });
          return;
        }
        req.authUser = user;
        next();
        return;
      }
    } catch {
    }
  }
  res.status(401).json({ error: "Authentication required. Please sign in." });
}
function requireOwner(req, res, next) {
  requireAuth(req, res, () => {
    const authUser = req.authUser;
    if (!isOwnerUser(authUser)) {
      res.status(403).json({ error: "Owner access required." });
      return;
    }
    next();
  });
}
function formatDropForPublic(drop, viewer, commentCount) {
  const db = getDb();
  const pub = db.users.find((u) => u.id === drop.publisherId) || db.users.find((u) => u.username.toLowerCase() === String(drop.publisherName || "").toLowerCase());
  const resolvedPublisherId = pub?.id || drop.publisherId;
  const isPublisher = viewer?.id === resolvedPublisherId;
  const isUnlocked = Boolean(viewer && (drop.unlockedBy.includes(viewer.id) || isPublisher || isOwnerUser(viewer)));
  const pubDrops = db.drops.filter((d) => d.publisherId === resolvedPublisherId && d.status === "active");
  const pubUploadsCount = pubDrops.length;
  const pubTotalLikes = pubDrops.reduce((sum, d) => sum + (Array.isArray(d.likes) ? d.likes.length : 0), 0);
  return {
    id: drop.id,
    title: drop.title,
    description: drop.description,
    games: drop.games,
    gamesCount: drop.games.length,
    pointsCost: drop.pointsCost,
    unlockRequirement: drop.unlockRequirement,
    access: drop.access,
    status: drop.status,
    pinned: drop.pinned,
    publisherId: resolvedPublisherId,
    publisherName: pub?.username || drop.publisherName,
    publisherDisplayName: pub?.displayName || "",
    publisherAvatarUrl: pub?.avatarUrl || "",
    publisherAvatarFrame: pub && pub.plan !== "free" ? pub.avatarFrame || "" : "",
    publisherLevel: pub ? levelFromXp(pub.xp) : drop.publisherLevel,
    publisherRole: pub?.role || drop.publisherRole,
    publisherColor: pub?.nameColor || drop.publisherColor,
    publisherBadge: pub ? pub.badge : drop.publisherBadge,
    publisherJoinedAt: pub?.createdAt || drop.publisherJoinedAt,
    publisherUploadsCount: pubUploadsCount,
    publisherTotalLikes: pubTotalLikes,
    views: drop.views,
    likesCount: drop.likes.length,
    likedByMe: Boolean(viewer && drop.likes.includes(viewer.id)),
    commentsCount: commentCount,
    reportsCount: drop.reports.length,
    salesCount: drop.unlockedBy.filter((uid) => uid !== drop.publisherId).length,
    unlockedByMe: isUnlocked,
    steamVerified: drop.steamVerified,
    steamId64: drop.steamId64,
    steamPersonaName: drop.steamPersonaName,
    steamProfileUrl: drop.steamProfileUrl,
    steamAvatarUrl: drop.steamAvatarUrl,
    steamPrivacy: drop.steamPrivacy,
    vacBanned: drop.vacBanned,
    instructions: drop.instructions,
    credentialsAvailable: Boolean(drop.steamUsername && drop.encryptedPassword),
    createdAt: drop.createdAt
  };
}
var VIP_AVATAR_FRAME_IDS = [
  "frame:gold-royal",
  "frame:cyber-hud",
  "frame:rainbow-prism",
  "frame:inferno",
  "frame:plasma-volt",
  "frame:nebula-crown",
  "frame:emerald-dragon",
  "frame:crimson-rose",
  "frame:diamond-frost",
  "frame:shadow-eclipse"
];
function sanitizeImageUrl(raw) {
  const s = typeof raw === "string" ? raw.trim() : "";
  if (!s) return "";
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(s) && s.length <= 7e5) {
    return s;
  }
  if ((s.startsWith("https://") || s.startsWith("http://")) && s.length <= 1e3) {
    return s;
  }
  return "";
}
function sanitizeAvatarFrame(raw, plan) {
  if (plan !== "premium" && plan !== "pro") return "";
  const s = typeof raw === "string" ? raw.trim() : "";
  if (!s) return "";
  if (VIP_AVATAR_FRAME_IDS.includes(s)) return s;
  return sanitizeImageUrl(s);
}
var cachedFirebaseConfig = null;
function getFirebaseAppletConfig() {
  if (cachedFirebaseConfig) return cachedFirebaseConfig;
  const candidates = [
    path3.resolve(process.cwd(), "firebase-applet-config.json"),
    path3.resolve(process.cwd(), "..", "firebase-applet-config.json"),
    path3.resolve(path3.dirname(new URL(import.meta.url).pathname), "..", "firebase-applet-config.json")
  ];
  for (const candidate of candidates) {
    try {
      const raw = fs3.readFileSync(candidate, "utf8");
      const parsed = JSON.parse(raw);
      if (parsed.projectId) {
        cachedFirebaseConfig = parsed;
        return cachedFirebaseConfig;
      }
    } catch {
    }
  }
  cachedFirebaseConfig = {
    projectId: process.env.FIREBASE_PROJECT_ID || "fifth-aquifer-7k4jk",
    firestoreDatabaseId: process.env.FIREBASE_DATABASE_ID || "ai-studio-steamdrop-86d6af9b-3553-41eb-8e33-79591201471a"
  };
  return cachedFirebaseConfig;
}
function fsStr(fields, key) {
  return typeof fields[key]?.stringValue === "string" ? fields[key].stringValue : "";
}
function fsNum(fields, key) {
  const v = fields[key];
  if (!v) return null;
  if (typeof v.doubleValue === "number" && Number.isFinite(v.doubleValue)) return v.doubleValue;
  if (typeof v.integerValue === "string" && v.integerValue !== "") {
    const n = Number(v.integerValue);
    if (Number.isFinite(n)) return n;
  }
  return null;
}
function fsTimeMs(fields, fallbackIso) {
  const raw = typeof fields.updatedAt?.timestampValue === "string" ? fields.updatedAt.timestampValue : fallbackIso;
  if (!raw) return 0;
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : 0;
}
async function fetchFirestoreDoc(collection, docId, idToken) {
  const cfg = getFirebaseAppletConfig();
  if (!cfg.projectId || !idToken || !/^[a-zA-Z0-9_-]{1,128}$/.test(docId)) return null;
  const dbId = cfg.firestoreDatabaseId || "(default)";
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(dbId)}/documents/${collection}/${encodeURIComponent(docId)}`;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${idToken}` },
        signal: AbortSignal.timeout(8e3)
      });
      if (res.status === 404) return null;
      if (!res.ok) {
        console.warn(`Firestore REST ${collection}/${docId} returned HTTP ${res.status} (attempt ${attempt + 1})`);
        if (res.status >= 500 && attempt === 0) continue;
        return null;
      }
      const body = await res.json();
      if (!body.fields) return null;
      return {
        fields: body.fields,
        updateTimeMs: fsTimeMs(body.fields, body.updateTime)
      };
    } catch (err) {
      if (attempt === 0) continue;
      console.warn(`Firestore REST ${collection}/${docId} fetch failed:`, err instanceof Error ? err.message : "error");
      return null;
    }
  }
  return null;
}
async function fetchVerifiedFirestoreUser(uid, idToken) {
  const [userDoc, pubDoc] = await Promise.all([
    fetchFirestoreDoc("users", uid, idToken),
    fetchFirestoreDoc("publicProfiles", uid, idToken)
  ]);
  if (!userDoc && !pubDoc) return null;
  const userFields = userDoc?.fields ?? null;
  const pubFields = pubDoc?.fields ?? null;
  const userTime = userDoc?.updateTimeMs ?? 0;
  const pubTime = pubDoc?.updateTimeMs ?? 0;
  const primary = userFields && (!pubFields || userTime >= pubTime) ? userFields : pubFields;
  const secondary = primary === userFields ? pubFields : userFields;
  const updatedAtMs = Math.max(userTime, pubTime);
  const parsePlan = (f) => {
    const raw = f ? fsStr(f, "plan") : "";
    return raw === "pro" ? "pro" : raw === "premium" ? "premium" : "free";
  };
  const plan = primary ? parsePlan(primary) : secondary ? parsePlan(secondary) : "free";
  const primaryXp = primary ? fsNum(primary, "xp") : null;
  const secondaryXp = secondary ? fsNum(secondary, "xp") : null;
  const rawXp = primaryXp !== null ? Math.floor(primaryXp) : secondaryXp !== null ? Math.floor(secondaryXp) : 1;
  const primaryLevel = primary ? fsNum(primary, "level") : null;
  const secondaryLevel = secondary ? fsNum(secondary, "level") : null;
  const rawLevel = Math.max(
    1,
    primaryLevel !== null ? Math.floor(primaryLevel) : secondaryLevel !== null ? Math.floor(secondaryLevel) : 1
  );
  const resolvedXp = Math.max(1, rawXp, rawLevel > 1 ? (rawLevel - 1) * 100 : 1);
  const primaryPoints = primary ? fsNum(primary, "points") : null;
  const secondaryPoints = secondary ? fsNum(secondary, "points") : null;
  const hasPoints = primaryPoints !== null || secondaryPoints !== null;
  const resolvedPoints = Math.max(
    0,
    primaryPoints !== null ? Math.floor(primaryPoints) : secondaryPoints !== null ? Math.floor(secondaryPoints) : 0
  );
  const pickStr = (key) => {
    const pv = primary ? fsStr(primary, key) : "";
    if (pv) return pv;
    return secondary ? fsStr(secondary, key) : "";
  };
  return {
    username: pickStr("username") || void 0,
    displayName: pickStr("displayName"),
    avatarUrl: pickStr("avatarUrl"),
    avatarFrame: pickStr("avatarFrame"),
    bannerUrl: pickStr("bannerUrl"),
    bannerStyle: pickStr("bannerStyle"),
    bio: pickStr("bio"),
    nameColor: pickStr("nameColor"),
    badge: pickStr("badge"),
    plan,
    planUntil: (userFields ? fsStr(userFields, "planUntil") : "") || null,
    xp: resolvedXp,
    points: hasPoints ? resolvedPoints : void 0,
    updatedAtMs
  };
}
function applyVerifiedCloudProfile(user, cloudProfile, force = false) {
  let changed = false;
  const localTs = typeof user.statsUpdatedAt === "number" && Number.isFinite(user.statsUpdatedAt) ? user.statsUpdatedAt : 0;
  const cloudIsAuthoritative = force || cloudProfile.updatedAtMs >= localTs || user.xp <= 1 && user.points === 0;
  if (cloudIsAuthoritative) {
    if (typeof cloudProfile.xp === "number" && cloudProfile.xp > 0 && cloudProfile.xp !== user.xp) {
      user.xp = cloudProfile.xp;
      changed = true;
    }
    if (typeof cloudProfile.points === "number" && cloudProfile.points >= 0 && cloudProfile.points !== user.points) {
      user.points = cloudProfile.points;
      changed = true;
    }
    if (cloudProfile.plan && cloudProfile.plan !== user.plan) {
      user.plan = cloudProfile.plan;
      user.planUntil = cloudProfile.planUntil ?? (cloudProfile.plan === "free" ? null : user.planUntil);
      changed = true;
    } else if (cloudProfile.planUntil !== void 0 && cloudProfile.planUntil !== user.planUntil) {
      user.planUntil = cloudProfile.planUntil;
      changed = true;
    }
    if (cloudProfile.updatedAtMs > localTs) {
      user.statsUpdatedAt = cloudProfile.updatedAtMs;
      changed = true;
    }
  }
  return changed;
}
function extractFirebaseHeaderToken(req) {
  const raw = req.headers["x-firebase-token"];
  if (typeof raw === "string" && raw.trim()) return raw.trim();
  return "";
}
async function syncUserFromFirestoreIfPossible(user, req) {
  const fbToken = extractFirebaseHeaderToken(req);
  if (!fbToken) return false;
  try {
    const verified = await verifyFirebaseIdToken(fbToken);
    if (!verified || verified.uid !== user.id) return false;
    const cloudProfile = await fetchVerifiedFirestoreUser(verified.uid, fbToken);
    if (!cloudProfile) return false;
    return applyVerifiedCloudProfile(user, cloudProfile, false);
  } catch {
    return false;
  }
}
function buildApp() {
  const app2 = express();
  app2.set("trust proxy", 1);
  app2.use(express.json({ limit: "3mb" }));
  const getPublicOrigin = (req) => {
    const envUrl = (process.env.APP_URL || "").trim().replace(/\/+$/, "");
    if (envUrl) return envUrl;
    const proto = String(req.headers["x-forwarded-proto"] || req.protocol || "https").split(",")[0].trim();
    const host = String(req.headers["x-forwarded-host"] || req.headers.host || `localhost:${PORT}`).split(",")[0].trim();
    return `${proto}://${host}`;
  };
  app2.get("/robots.txt", (req, res) => {
    const origin = getPublicOrigin(req);
    res.type("text/plain").send(
      `User-agent: Googlebot-Image
Allow: /

User-agent: *
Allow: /
Disallow: /api/

Sitemap: ${origin}/sitemap.xml
`
    );
  });
  app2.get("/sitemap.xml", (req, res) => {
    const origin = getPublicOrigin(req);
    const today = (/* @__PURE__ */ new Date()).toISOString().split("T")[0];
    const urls = [
      { loc: `${origin}/`, priority: "1.0", changefreq: "daily" },
      { loc: `${origin}/?page=browse`, priority: "0.9", changefreq: "hourly" },
      { loc: `${origin}/?page=store`, priority: "0.8", changefreq: "daily" },
      { loc: `${origin}/?page=wheel`, priority: "0.8", changefreq: "daily" },
      { loc: `${origin}/?page=giveaways`, priority: "0.8", changefreq: "daily" },
      { loc: `${origin}/?page=leaderboard`, priority: "0.7", changefreq: "daily" }
    ];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(
      (u) => `  <url>
    <loc>${u.loc.replace(/&/g, "&amp;")}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`
    ).join("\n")}
</urlset>`;
    res.type("application/xml").send(xml);
  });
  app2.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });
  app2.get("/api/config", (_req, res) => {
    const db = getDb();
    const realMembers = db.users.filter((u) => !u.isSeededLeader).length;
    res.json({
      ...db.config,
      totalMembers: realMembers
    });
  });
  app2.get("/api/auth/me", (req, res) => {
    const user = getAuthUser(req);
    if (!user) {
      res.json({ user: null });
      return;
    }
    const db = getDb();
    let changed = applyPendingPlanGrants(db, user);
    if (isOwnerUser(user) && user.role !== "admin") {
      user.role = "admin";
      changed = true;
    }
    if (changed) {
      saveDb(db);
    }
    const token = signSessionToken(user.id);
    setSessionCookie(req, res, token);
    const unreadNotifs = db.notifications.filter((n) => n.uid === user.id && !n.read).length;
    const unreadMsgs = db.messages.filter((m) => m.toUid === user.id && !m.read).length;
    res.json({
      user: sanitizeUser(user),
      token,
      unreadNotifs,
      unreadMsgs
    });
  });
  app2.post("/api/auth/firebase-sync", async (req, res) => {
    const idToken = extractBearerToken(req) || String(req.body?.idToken || "").trim();
    const verified = await verifyFirebaseIdToken(idToken);
    if (!verified) {
      res.status(401).json({ error: "Invalid or expired Firebase authentication token." });
      return;
    }
    const db = getDb();
    let user = db.users.find(
      (u) => !u.isSeededLeader && (u.id === verified.uid || u.email.toLowerCase() === verified.email)
    );
    const cloudProfile = await fetchVerifiedFirestoreUser(verified.uid, idToken);
    const requestedUsername = String(cloudProfile?.username || req.body?.username || "").trim();
    const requestedDisplayName = String(cloudProfile?.displayName || req.body?.displayName || "").trim().slice(0, 32);
    const requestedAvatarUrl = String(cloudProfile?.avatarUrl || req.body?.avatarUrl || "").trim();
    const requestedAvatarFrame = String(cloudProfile?.avatarFrame || req.body?.avatarFrame || "").trim();
    const requestedBannerUrl = String(cloudProfile?.bannerUrl || req.body?.bannerUrl || "").trim();
    const requestedBannerStyle = String(cloudProfile?.bannerStyle || req.body?.bannerStyle || "").trim().slice(0, 32);
    const requestedBio = String(cloudProfile?.bio || req.body?.bio || "").trim().slice(0, 240);
    const requestedNameColor = String(cloudProfile?.nameColor || req.body?.nameColor || "").trim();
    const requestedBadge = String(cloudProfile?.badge || req.body?.badge || "").trim();
    const staticBannerIds = ["", "teal-slate", "midnight-violet", "obsidian", "ocean-depth", "royal-indigo", "ember-dusk"];
    const vipBannerIds = ["vip-aurora", "vip-cyber", "vip-gold", "vip-nebula", "vip-plasma", "vip-inferno"];
    const isSafeCloudImage = (val, allowGif) => {
      if (!val || val.length > 7e5) return false;
      const lower = val.toLowerCase();
      if (lower.startsWith("data:image/gif;base64,")) return allowGif;
      if (lower.startsWith("data:image/jpeg;base64,") || lower.startsWith("data:image/png;base64,") || lower.startsWith("data:image/webp;base64,")) {
        return true;
      }
      try {
        const parsed = new URL(val);
        if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
        if (!allowGif && parsed.pathname.toLowerCase().endsWith(".gif")) return false;
        return true;
      } catch {
        return false;
      }
    };
    const isAllowedCloudFrame = (val, allowVip) => {
      if (!allowVip || !val) return false;
      if (VIP_AVATAR_FRAME_IDS.includes(val)) return true;
      return isSafeCloudImage(val, true);
    };
    let changed = false;
    if (!user) {
      const emailPrefix = verified.email.split("@")[0].replace(/[^A-Za-z0-9._-]/g, "").slice(0, 18) || "user";
      let username = /^[A-Za-z0-9._-]{3,24}$/.test(requestedUsername) ? requestedUsername : emailPrefix;
      if (username.length < 3) username = `${username}_sd`;
      if (db.users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
        username = `${username.slice(0, 19)}_${crypto4.randomBytes(2).toString("hex")}`;
      }
      const initialPlan = cloudProfile?.plan ?? "free";
      const allowAnimated = initialPlan !== "free";
      const { hash, salt } = hashPassword(crypto4.randomBytes(24).toString("hex"));
      user = {
        id: verified.uid,
        email: verified.email,
        username,
        displayName: requestedDisplayName,
        avatarUrl: isSafeCloudImage(requestedAvatarUrl, true) ? requestedAvatarUrl : "",
        avatarFrame: isAllowedCloudFrame(requestedAvatarFrame, allowAnimated) ? requestedAvatarFrame : "",
        bannerUrl: allowAnimated && isSafeCloudImage(requestedBannerUrl, true) ? requestedBannerUrl : "",
        bannerStyle: staticBannerIds.includes(requestedBannerStyle) || allowAnimated && vipBannerIds.includes(requestedBannerStyle) ? requestedBannerStyle : "",
        passwordHash: hash,
        salt,
        xp: cloudProfile?.xp ?? 1,
        points: cloudProfile?.points ?? 0,
        plan: initialPlan,
        planUntil: cloudProfile?.planUntil ?? null,
        role: isOwnerUser({ email: verified.email }) ? "admin" : "user",
        nameColor: requestedNameColor || "#E2E8F0",
        badge: requestedBadge || "",
        bio: requestedBio,
        createdAt: (/* @__PURE__ */ new Date()).toISOString(),
        disabled: false,
        unlocksToday: 0,
        unlocksDate: (/* @__PURE__ */ new Date()).toISOString().slice(0, 10)
      };
      db.users.push(user);
      db.notifications.unshift({
        id: newId("n"),
        uid: user.id,
        title: "Welcome to Steam Family!",
        body: "Verify and share a real Steam account via + to earn +50 XP.",
        createdAt: (/* @__PURE__ */ new Date()).toISOString(),
        read: false
      });
      changed = true;
    } else if (user.disabled) {
      res.status(403).json({ error: "This account has been disabled." });
      return;
    } else {
      if (user.email.endsWith("@public.steamdrop.local") && verified.email) {
        user.email = verified.email;
        changed = true;
      }
      if (cloudProfile && applyVerifiedCloudProfile(user, cloudProfile, false)) {
        changed = true;
      }
      if (!user.displayName && requestedDisplayName) {
        user.displayName = requestedDisplayName;
        changed = true;
      }
      if (!user.avatarUrl && isSafeCloudImage(requestedAvatarUrl, true)) {
        user.avatarUrl = requestedAvatarUrl;
        changed = true;
      }
      if (user.plan !== "free" && !user.avatarFrame && isAllowedCloudFrame(requestedAvatarFrame, true)) {
        user.avatarFrame = requestedAvatarFrame;
        changed = true;
      }
      if (user.plan !== "free" && !user.bannerUrl && isSafeCloudImage(requestedBannerUrl, true)) {
        user.bannerUrl = requestedBannerUrl;
        changed = true;
      }
      if (!user.bannerStyle && requestedBannerStyle && (staticBannerIds.includes(requestedBannerStyle) || user.plan !== "free" && vipBannerIds.includes(requestedBannerStyle))) {
        user.bannerStyle = requestedBannerStyle;
        changed = true;
      }
      if (!user.bio && requestedBio) {
        user.bio = requestedBio;
        changed = true;
      }
      if (user.plan !== "free" && user.nameColor === "#E2E8F0" && requestedNameColor && requestedNameColor.length <= 32) {
        user.nameColor = requestedNameColor;
        changed = true;
      }
      if (user.plan !== "free" && !user.badge && requestedBadge && requestedBadge.length <= 24) {
        user.badge = requestedBadge;
        changed = true;
      }
    }
    if (isOwnerUser(user) && user.role !== "admin") {
      user.role = "admin";
      changed = true;
    }
    if (!user.referralCode) {
      user.referralCode = generateReferralCode(user.id);
      changed = true;
    }
    let referralReward = null;
    const rawRefCode = typeof req.body?.referralCode === "string" ? req.body.referralCode.trim() : "";
    const isFreshAccount = Date.now() - new Date(user.createdAt).getTime() <= 7 * 864e5;
    if (rawRefCode && !user.referredBy && isFreshAccount) {
      const refRes = applyReferralIfEligible(db, user, rawRefCode, getClientFingerprintHash(req));
      if (refRes.applied) {
        referralReward = {
          inviterUid: refRes.inviterUid,
          inviterName: refRes.inviterName,
          referralCode: refRes.referralCode,
          status: refRes.status,
          signupDayUtc: refRes.signupDayUtc,
          emailHash: refRes.emailHash,
          deviceHash: refRes.deviceHash,
          rejectReason: refRes.rejectReason,
          ptsEarned: refRes.status === "rejected" ? 0 : REFERRAL_INVITEE_REWARD_PTS,
          xpEarned: refRes.status === "rejected" ? 0 : REFERRAL_INVITEE_REWARD_XP
        };
        changed = true;
      }
    }
    if (applyPendingPlanGrants(db, user)) {
      changed = true;
    }
    if (changed) {
      saveDb(db);
    }
    const token = signSessionToken(user.id);
    setSessionCookie(req, res, token);
    const unreadNotifs = db.notifications.filter((n) => n.uid === user.id && !n.read).length;
    const unreadMsgs = db.messages.filter((m) => m.toUid === user.id && !m.read).length;
    res.json({
      user: sanitizeUser(user),
      token,
      unreadNotifs,
      unreadMsgs,
      ...referralReward ? { referralReward } : {}
    });
  });
  app2.post("/api/auth/sync-stats", requireAuth, async (req, res) => {
    const authUser = req.authUser;
    const idToken = extractFirebaseHeaderToken(req) || String(req.body?.idToken || "").trim();
    if (!idToken) {
      res.status(400).json({ error: "Firebase token required." });
      return;
    }
    const verified = await verifyFirebaseIdToken(idToken);
    if (!verified || verified.uid !== authUser.id) {
      res.status(401).json({ error: "Invalid Firebase authentication token." });
      return;
    }
    const db = getDb();
    const user = db.users.find((u) => u.id === verified.uid);
    if (!user) {
      res.status(404).json({ error: "User not found." });
      return;
    }
    const cloudProfile = await fetchVerifiedFirestoreUser(verified.uid, idToken);
    if (cloudProfile && applyVerifiedCloudProfile(user, cloudProfile, false)) {
      const nextLevel = levelFromXp(user.xp);
      db.drops.forEach((d) => {
        if (d.publisherId === user.id) d.publisherLevel = nextLevel;
      });
      saveDb(db);
    }
    res.json({ user: sanitizeUser(user) });
  });
  app2.get("/api/auth/email-otp/status", (_req, res) => {
    res.json({ available: isEmailOtpConfigured() });
  });
  app2.post("/api/auth/email-otp/send", async (req, res) => {
    const email = typeof req.body?.email === "string" ? req.body.email : "";
    const username = typeof req.body?.username === "string" ? req.body.username : "";
    const lang = req.body?.lang === "ar" ? "ar" : "en";
    const result = await sendEmailOtp(email, username, lang);
    if (!result.ok) {
      res.status(result.status).json({
        error: result.error,
        code: result.code,
        ...result.retryAfterSec ? { retryAfterSec: result.retryAfterSec } : {}
      });
      return;
    }
    res.json(result);
  });
  app2.post("/api/auth/email-otp/verify", (req, res) => {
    const email = typeof req.body?.email === "string" ? req.body.email : "";
    const code = typeof req.body?.code === "string" ? req.body.code : "";
    const result = verifyEmailOtp(email, code);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error, code: result.code });
      return;
    }
    res.json({ ok: true });
  });
  app2.post("/api/auth/register", (req, res) => {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const username = String(req.body?.username || "").trim();
    const password = String(req.body?.password || "");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: "Please enter a valid email address." });
      return;
    }
    if (!/^[A-Za-z0-9._-]{3,24}$/.test(username)) {
      res.status(400).json({ error: "Username must be 3-24 characters (letters, numbers, _, ., -)." });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: "Password must be at least 6 characters." });
      return;
    }
    const db = getDb();
    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      res.status(409).json({ error: "An account with this email already exists." });
      return;
    }
    if (db.users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
      res.status(409).json({ error: "This username is already taken." });
      return;
    }
    const { hash, salt } = hashPassword(password);
    const user = {
      id: newId("u"),
      email,
      username,
      passwordHash: hash,
      salt,
      xp: 1,
      points: 0,
      plan: "free",
      planUntil: null,
      role: isOwnerUser({ email }) ? "admin" : "user",
      nameColor: "#E2E8F0",
      badge: "",
      bio: "",
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      disabled: false,
      unlocksToday: 0,
      unlocksDate: (/* @__PURE__ */ new Date()).toISOString().slice(0, 10)
    };
    db.users.push(user);
    db.notifications.unshift({
      id: newId("n"),
      uid: user.id,
      title: "Welcome to Steam Family!",
      body: "Verify and share a real Steam account via + to earn +50 XP.",
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      read: false
    });
    applyPendingPlanGrants(db, user);
    saveDb(db);
    const token = signSessionToken(user.id);
    setSessionCookie(req, res, token);
    res.status(201).json({ user: sanitizeUser(user), token });
  });
  app2.post("/api/auth/login", (req, res) => {
    const identifier = String(req.body?.identifier || req.body?.email || "").trim().toLowerCase();
    const password = String(req.body?.password || "");
    if (!identifier || !password) {
      res.status(400).json({ error: "Email/username and password are required." });
      return;
    }
    const db = getDb();
    const user = db.users.find(
      (u) => !u.isSeededLeader && (u.email.toLowerCase() === identifier || u.username.toLowerCase() === identifier)
    );
    if (!user || user.disabled || !verifyPassword(password, user.passwordHash, user.salt)) {
      res.status(401).json({ error: "Invalid credentials. Please check your email/username and password." });
      return;
    }
    let loginChanged = applyPendingPlanGrants(db, user);
    if (isOwnerUser(user) && user.role !== "admin") {
      user.role = "admin";
      loginChanged = true;
    }
    if (loginChanged) {
      saveDb(db);
    }
    const token = signSessionToken(user.id);
    setSessionCookie(req, res, token);
    res.json({ user: sanitizeUser(user), token });
  });
  app2.post("/api/auth/logout", (req, res) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });
  const MEDIA_PAGE_HOSTS = /* @__PURE__ */ new Set([
    "tenor.com",
    "www.tenor.com",
    "giphy.com",
    "www.giphy.com",
    "imgur.com",
    "www.imgur.com"
  ]);
  const MEDIA_CDN_HOSTS = /* @__PURE__ */ new Set([
    "media.tenor.com",
    "media1.tenor.com",
    "c.tenor.com",
    "media.tenor.co",
    "media1.tenor.co",
    "i.giphy.com",
    "media.giphy.com",
    "media0.giphy.com",
    "media1.giphy.com",
    "media2.giphy.com",
    "media3.giphy.com",
    "media4.giphy.com",
    "i.imgur.com"
  ]);
  const isDirectImagePathname = (pathname) => /\.(gif|webp|png|jpe?g)$/i.test(pathname);
  const decodeHtmlAttr = (s) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
  const validateCdnImageUrl = (raw) => {
    try {
      const parsed = new URL(decodeHtmlAttr(raw));
      if (parsed.protocol !== "https:") return null;
      const host = parsed.hostname.toLowerCase();
      if (!MEDIA_CDN_HOSTS.has(host)) return null;
      if (!isDirectImagePathname(parsed.pathname)) return null;
      return parsed.toString().slice(0, 400);
    } catch {
      return null;
    }
  };
  const resolveExternalMediaUrl = async (rawUrl) => {
    let parsed;
    try {
      parsed = new URL(rawUrl.trim());
    } catch {
      return { ok: false, error: "Please enter a valid https:// URL." };
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return { ok: false, error: "URL must start with https:// or http://." };
    }
    const initialHost = parsed.hostname.toLowerCase();
    if (MEDIA_CDN_HOSTS.has(initialHost)) {
      return { ok: true, url: parsed.toString().slice(0, 400), resolved: false };
    }
    if (!MEDIA_PAGE_HOSTS.has(initialHost)) {
      return { ok: true, url: parsed.toString().slice(0, 400), resolved: false };
    }
    if (initialHost.endsWith("giphy.com")) {
      const giphyMatch = parsed.pathname.match(/\/(?:gifs|clips|stickers)\/(?:[^/]+-)?([A-Za-z0-9]{6,})\/?$/i) || parsed.pathname.match(/\/media\/([A-Za-z0-9]{6,})(?:\/|$)/i);
      if (giphyMatch?.[1]) {
        return {
          ok: true,
          url: `https://i.giphy.com/media/${giphyMatch[1]}/giphy.gif`,
          resolved: true
        };
      }
    }
    parsed.protocol = "https:";
    let currentUrl = parsed.toString();
    for (let hop = 0; hop < 3; hop += 1) {
      let curParsed;
      try {
        curParsed = new URL(currentUrl);
      } catch {
        return { ok: false, error: "Could not resolve this media link." };
      }
      const curHost = curParsed.hostname.toLowerCase();
      if (curParsed.protocol !== "https:") {
        return { ok: false, error: "Could not resolve this media link." };
      }
      if (MEDIA_CDN_HOSTS.has(curHost)) {
        const direct = validateCdnImageUrl(currentUrl);
        return direct ? { ok: true, url: direct, resolved: true } : { ok: false, error: "Redirected URL is not a supported image." };
      }
      if (!MEDIA_PAGE_HOSTS.has(curHost)) {
        return { ok: false, error: "Redirected host is not supported." };
      }
      let resp;
      try {
        resp = await fetch(currentUrl, {
          method: "GET",
          redirect: "manual",
          signal: AbortSignal.timeout(6e3),
          headers: {
            "User-Agent": "Mozilla/5.0 (compatible; SteamFamilyBot/1.0)",
            Accept: "text/html,application/xhtml+xml,image/*;q=0.9"
          }
        });
      } catch {
        return {
          ok: false,
          error: "Could not fetch this GIF link. Try copying the direct image link instead."
        };
      }
      if (resp.status >= 300 && resp.status < 400) {
        const loc = resp.headers.get("location");
        if (!loc) return { ok: false, error: "Could not resolve this media link." };
        try {
          currentUrl = new URL(loc, currentUrl).toString();
        } catch {
          return { ok: false, error: "Could not resolve this media link." };
        }
        continue;
      }
      const contentType = (resp.headers.get("content-type") || "").toLowerCase();
      if (contentType.startsWith("image/")) {
        return { ok: true, url: currentUrl.slice(0, 400), resolved: true };
      }
      if (!resp.ok || !resp.body) {
        return {
          ok: false,
          error: "Could not read this GIF page. Try copying the direct image URL."
        };
      }
      const reader = resp.body.getReader();
      const chunks = [];
      let total = 0;
      const MAX_HTML = 320 * 1024;
      try {
        while (total < MAX_HTML) {
          const { done, value } = await reader.read();
          if (done || !value) break;
          chunks.push(value);
          total += value.byteLength;
        }
      } finally {
        reader.cancel().catch(() => {
        });
      }
      const html = Buffer.concat(chunks.map((c) => Buffer.from(c))).toString("utf8");
      const candidates = [];
      const metaTagRegex = /<meta\b[^>]*>/gi;
      let tagMatch;
      const twitterCandidates = [];
      const ogCandidates = [];
      while ((tagMatch = metaTagRegex.exec(html)) !== null) {
        const tag = tagMatch[0];
        const keyMatch = tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i);
        const contentMatch = tag.match(/\bcontent\s*=\s*["']([^"']+)["']/i);
        if (!keyMatch || !contentMatch) continue;
        const key = keyMatch[1].toLowerCase();
        if (key === "twitter:image") twitterCandidates.push(contentMatch[1]);
        else if (key === "og:image" || key === "og:image:secure_url") ogCandidates.push(contentMatch[1]);
      }
      candidates.push(...twitterCandidates, ...ogCandidates);
      const tenorFullMatches = html.match(
        /https:\/\/media1?\.tenor\.com\/m\/[A-Za-z0-9_-]+\/[A-Za-z0-9%._-]+\.gif/gi
      );
      if (tenorFullMatches) candidates.push(...tenorFullMatches);
      for (const rawCandidate of candidates) {
        const valid = validateCdnImageUrl(rawCandidate);
        if (valid) {
          return { ok: true, url: valid, resolved: true };
        }
      }
      return {
        ok: false,
        error: "No direct GIF/image found at that link. Try copying the direct image URL."
      };
    }
    return { ok: false, error: "Too many redirects while resolving this GIF link." };
  };
  app2.post("/api/resolve-media-url", requireAuth, async (req, res) => {
    const rawUrl = typeof req.body?.url === "string" ? req.body.url.trim() : "";
    if (!rawUrl || rawUrl.length > 500) {
      res.status(400).json({ error: "Please provide a valid media URL." });
      return;
    }
    const result = await resolveExternalMediaUrl(rawUrl);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ url: result.url, resolved: result.resolved });
  });
  app2.patch("/api/profile", requireAuth, async (req, res) => {
    const authUser = req.authUser;
    const db = getDb();
    const user = db.users.find((u) => u.id === authUser.id);
    if (!user) {
      res.status(404).json({ error: "User not found." });
      return;
    }
    if (typeof req.body?.username === "string") {
      const nextUsername = req.body.username.trim();
      if (!/^[A-Za-z0-9._-]{3,24}$/.test(nextUsername)) {
        res.status(400).json({ error: "Username must be 3-24 valid characters." });
        return;
      }
      if (nextUsername.toLowerCase() !== user.username.toLowerCase() && db.users.some((u) => u.username.toLowerCase() === nextUsername.toLowerCase())) {
        res.status(409).json({ error: "Username is already taken." });
        return;
      }
      user.username = nextUsername;
    }
    if (typeof req.body?.displayName === "string") {
      user.displayName = req.body.displayName.trim().slice(0, 32);
    }
    const validateProfileImage = (rawUrl, allowGif, label) => {
      if (!rawUrl) return { ok: true, value: "" };
      if (rawUrl.startsWith("data:")) {
        const match = rawUrl.match(/^data:image\/(jpeg|png|webp|gif);base64,([A-Za-z0-9+/]+={0,2})$/);
        if (!match) {
          return { ok: false, status: 400, error: "Only JPG, PNG, WebP, or GIF images are allowed." };
        }
        const mime = match[1];
        if (mime === "gif" && !allowGif) {
          return { ok: false, status: 403, error: "Animated GIF banners require VIP or Pro membership." };
        }
        const buf = Buffer.from(match[2], "base64");
        const maxBytes = 512 * 1024;
        if (buf.length === 0 || buf.length > maxBytes) {
          return {
            ok: false,
            status: 400,
            error: "Image is too large. Please choose a smaller image (max 512 KB)."
          };
        }
        const isValidMagic = mime === "jpeg" && buf.length >= 3 && buf[0] === 255 && buf[1] === 216 && buf[2] === 255 || mime === "png" && buf.length >= 8 && buf[0] === 137 && buf[1] === 80 && buf[2] === 78 && buf[3] === 71 && buf[4] === 13 && buf[5] === 10 && buf[6] === 26 && buf[7] === 10 || mime === "gif" && buf.length >= 6 && buf.subarray(0, 4).toString("ascii") === "GIF8" && (buf[4] === 55 || buf[4] === 57) && buf[5] === 97 || mime === "webp" && buf.length >= 12 && buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP";
        if (!isValidMagic) {
          return { ok: false, status: 400, error: "Invalid image file data." };
        }
        return { ok: true, value: `data:image/${mime};base64,${match[2]}` };
      }
      try {
        const parsedUrl = new URL(rawUrl);
        if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") {
          return { ok: false, status: 400, error: `${label} URL must start with https:// or http://.` };
        }
        if (!allowGif && parsedUrl.pathname.toLowerCase().endsWith(".gif")) {
          return { ok: false, status: 403, error: "Animated GIF banners require VIP or Pro membership." };
        }
        return { ok: true, value: parsedUrl.toString().slice(0, 400) };
      } catch {
        return {
          ok: false,
          status: 400,
          error: "Please choose an image from your device or enter a valid https:// URL."
        };
      }
    };
    const maybeResolveUrl = async (raw) => {
      if (!raw || raw.startsWith("data:")) return { ok: true, value: raw };
      try {
        const host = new URL(raw).hostname.toLowerCase();
        if (MEDIA_PAGE_HOSTS.has(host)) {
          const resolved = await resolveExternalMediaUrl(raw);
          if (!resolved.ok) return { ok: false, error: resolved.error };
          return { ok: true, value: resolved.url };
        }
      } catch {
      }
      return { ok: true, value: raw };
    };
    if (typeof req.body?.avatarUrl === "string") {
      const rawAvatar = req.body.avatarUrl.trim();
      if (!rawAvatar) {
        user.avatarUrl = "";
      } else {
        const pre = await maybeResolveUrl(rawAvatar);
        if (!pre.ok) {
          res.status(400).json({ error: pre.error });
          return;
        }
        const checked = validateProfileImage(pre.value, true, "Profile picture");
        if (!checked.ok) {
          res.status(checked.status).json({ error: checked.error });
          return;
        }
        user.avatarUrl = checked.value;
      }
    }
    if (typeof req.body?.avatarFrame === "string") {
      const rawFrame = req.body.avatarFrame.trim();
      if (!rawFrame) {
        user.avatarFrame = "";
      } else {
        if (user.plan === "free") {
          res.status(403).json({ error: "VIP Avatar Frames require VIP or Pro membership." });
          return;
        }
        if (VIP_AVATAR_FRAME_IDS.includes(rawFrame)) {
          user.avatarFrame = rawFrame;
        } else {
          const pre = await maybeResolveUrl(rawFrame);
          if (!pre.ok) {
            res.status(400).json({ error: pre.error });
            return;
          }
          const checked = validateProfileImage(pre.value, true, "Avatar frame");
          if (!checked.ok) {
            res.status(checked.status).json({ error: checked.error });
            return;
          }
          user.avatarFrame = checked.value;
        }
      }
    }
    if (typeof req.body?.bannerUrl === "string") {
      const rawBanner = req.body.bannerUrl.trim();
      if (!rawBanner) {
        user.bannerUrl = "";
      } else {
        if (user.plan === "free") {
          res.status(403).json({ error: "Custom uploads and external profile banners require VIP or Pro membership." });
          return;
        }
        const pre = await maybeResolveUrl(rawBanner);
        if (!pre.ok) {
          res.status(400).json({ error: pre.error });
          return;
        }
        const checked = validateProfileImage(pre.value, true, "Profile banner");
        if (!checked.ok) {
          res.status(checked.status).json({ error: checked.error });
          return;
        }
        user.bannerUrl = checked.value;
      }
    }
    if (typeof req.body?.bannerStyle === "string") {
      const nextStyle = req.body.bannerStyle.trim();
      const staticBanners = ["", "teal-slate", "midnight-violet", "obsidian", "ocean-depth", "royal-indigo", "ember-dusk"];
      const vipBanners = ["vip-aurora", "vip-cyber", "vip-gold", "vip-nebula", "vip-plasma", "vip-inferno"];
      if (staticBanners.includes(nextStyle)) {
        user.bannerStyle = nextStyle;
      } else if (vipBanners.includes(nextStyle)) {
        if (user.plan === "free") {
          res.status(403).json({ error: "Animated VIP banners require Premium or Pro membership." });
          return;
        }
        user.bannerStyle = nextStyle;
      } else {
        res.status(400).json({ error: "Invalid banner style selected." });
        return;
      }
    }
    if (typeof req.body?.bio === "string") {
      user.bio = req.body.bio.trim().slice(0, 240);
    }
    const allowedColors = [
      "#E2E8F0",
      "#14C8A5",
      "#993333",
      "#9C5221",
      "#947A1B",
      "#2E7D4F",
      "#3B6CB7",
      "#6E4BB0",
      "#963B70",
      "#1C7C96",
      "#9CA3AF",
      "#64748B",
      "#22C55E",
      "#38BDF8",
      "#F5B942",
      "#A78BFA",
      "#4ADE80",
      "#FB7185",
      "grad-rainbow",
      "grad-sunset",
      "grad-teal",
      "grad-violet",
      "grad-gold"
    ];
    if (user.plan !== "free" && typeof req.body?.nameColor === "string" && allowedColors.includes(req.body.nameColor)) {
      user.nameColor = req.body.nameColor;
    }
    const allowedBadges = ["", "gold", "star", "vip", "crown", "fire", "shield", "diamond", "bolt", "medal"];
    if (user.plan !== "free" && typeof req.body?.badge === "string" && allowedBadges.includes(req.body.badge)) {
      user.badge = req.body.badge;
    }
    for (const d of db.drops) {
      if (d.publisherId === user.id) {
        d.publisherName = user.username;
        d.publisherColor = user.nameColor;
        d.publisherBadge = user.badge;
        d.publisherLevel = levelFromXp(user.xp);
      }
    }
    for (const c of db.comments) {
      if (c.uid === user.id) {
        c.username = user.username;
        c.nameColor = user.nameColor;
        c.badge = user.badge;
        c.level = levelFromXp(user.xp);
      }
    }
    saveDb(db);
    res.json({ user: sanitizeUser(user) });
  });
  app2.post("/api/profile/password", requireAuth, (req, res) => {
    const authUser = req.authUser;
    const currentPassword = String(req.body?.currentPassword || "");
    const newPassword = String(req.body?.newPassword || "");
    if (!currentPassword || newPassword.length < 6 || newPassword.length > 128) {
      res.status(400).json({ error: "Current password is required and new password must be at least 6 characters." });
      return;
    }
    const db = getDb();
    const user = db.users.find((u) => u.id === authUser.id);
    if (!user || !verifyPassword(currentPassword, user.passwordHash, user.salt)) {
      res.status(401).json({ error: "Current password is incorrect." });
      return;
    }
    const { hash, salt } = hashPassword(newPassword);
    user.passwordHash = hash;
    user.salt = salt;
    saveDb(db);
    res.json({ ok: true });
  });
  app2.post("/api/steam/check", requireAuth, async (req, res) => {
    const steamIdentifier = String(req.body?.steamIdentifier || req.body?.username || "").trim();
    const result = await verifySteamProfileOnSteam(steamIdentifier);
    if (!result.ok) {
      res.status(result.code === "NETWORK_ERROR" ? 502 : 400).json({
        exists: false,
        code: result.code,
        kind: result.kind,
        error: result.error
      });
      return;
    }
    res.json({
      exists: true,
      profile: result.profile
    });
  });
  app2.get("/api/drops", (req, res) => {
    const viewer = getAuthUser(req);
    const db = getDb();
    const q = String(req.query.q || "").trim().toLowerCase();
    const filter = String(req.query.filter || "all");
    const drops = db.drops.filter((d) => d.status === "active").filter((d) => {
      if (filter === "free") return d.access !== "vip" && (d.pointsCost ?? 0) === 0;
      if (filter === "points") return d.access !== "vip" && (d.pointsCost ?? 0) > 0;
      if (filter === "vip") return d.access === "vip";
      return true;
    }).filter((d) => {
      if (!q) return true;
      const pub = db.users.find((u) => u.id === d.publisherId);
      return (d.title || "").toLowerCase().includes(q) || (d.description || "").toLowerCase().includes(q) || Array.isArray(d.games) && d.games.some((g) => (g || "").toLowerCase().includes(q)) || (d.steamPersonaName || "").toLowerCase().includes(q) || (pub?.username || "").toLowerCase().includes(q) || (pub?.displayName || "").toLowerCase().includes(q);
    }).sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt.localeCompare(a.createdAt)).map((d) => {
      const cc = db.comments.filter((c) => c.dropId === d.id).length;
      return formatDropForPublic(d, viewer, cc);
    });
    res.json({ drops });
  });
  app2.get("/api/drops/:id", (req, res) => {
    const viewer = getAuthUser(req);
    const db = getDb();
    const drop = db.drops.find((d) => d.id === req.params.id && d.status === "active");
    if (!drop) {
      res.status(404).json({ error: "Account listing not found." });
      return;
    }
    drop.views += 1;
    saveDb(db);
    const comments = db.comments.filter((c) => c.dropId === drop.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((c) => {
      const author = db.users.find((u) => u.id === c.uid) || db.users.find((u) => u.username.toLowerCase() === String(c.username || "").toLowerCase());
      return {
        id: c.id,
        dropId: c.dropId,
        uid: author?.id || c.uid,
        username: author?.username || c.username,
        displayName: author?.displayName || "",
        avatarUrl: author?.avatarUrl || "",
        avatarFrame: author && author.plan !== "free" ? author.avatarFrame || "" : "",
        level: author ? levelFromXp(author.xp) : c.level,
        role: author?.role || c.role,
        nameColor: author?.nameColor || c.nameColor,
        badge: author ? author.badge : c.badge,
        text: c.text,
        parentId: c.parentId,
        likesCount: c.likes.length,
        likedByMe: Boolean(viewer && c.likes.includes(viewer.id)),
        createdAt: c.createdAt
      };
    });
    res.json({
      drop: formatDropForPublic(drop, viewer, comments.length),
      comments
    });
  });
  app2.post("/api/drops", requireAuth, async (req, res) => {
    const authUser = req.authUser;
    const title = String(req.body?.title || "").trim();
    const description = String(req.body?.description || "").trim();
    const steamUsername = String(req.body?.steamUsername || "").trim();
    const steamLookup = String(req.body?.steamLookup || steamUsername).trim();
    const steamPassword = String(req.body?.steamPassword || "");
    const instructions = String(req.body?.instructions || "Go Offline Mode after downloading. Do not change password.").trim().slice(0, 600);
    const agreedTerms = req.body?.agreedTerms === true;
    const pointsCostRaw = Number(req.body?.pointsCost ?? 0);
    const pointsCost = Number.isFinite(pointsCostRaw) ? Math.min(500, Math.max(0, Math.floor(pointsCostRaw))) : 0;
    const unlockRequirementRaw = String(req.body?.unlockRequirement || "login");
    const unlockRequirement = unlockRequirementRaw === "like" || unlockRequirementRaw === "comment" || unlockRequirementRaw === "vip" ? unlockRequirementRaw : "login";
    const gamesRaw = Array.isArray(req.body?.games) ? req.body.games : String(req.body?.games || "").split(",");
    const games = gamesRaw.map((g) => String(g).trim().slice(0, 80)).filter((g) => g.length > 0).slice(0, 40);
    if (!agreedTerms) {
      res.status(400).json({ error: "You must agree to the Terms and Rules before publishing." });
      return;
    }
    if (title.length < 3 || title.length > 100) {
      res.status(400).json({ error: "Listing title must be 3-100 characters." });
      return;
    }
    if (description.length < 5 || description.length > 2e3) {
      res.status(400).json({ error: "Description must be 5-2000 characters." });
      return;
    }
    if (games.length === 0) {
      res.status(400).json({ error: "Please list at least one game included in the account." });
      return;
    }
    if (!steamUsername || steamPassword.length < 4) {
      res.status(400).json({ error: "Steam username and password (min 4 characters) are required." });
      return;
    }
    const validLoginOrUrl = /^[A-Za-z0-9._@+-]{2,120}$/.test(steamUsername) || /steamcommunity\.com\/(id|profiles)\//i.test(steamUsername) || /^\d{17}$/.test(steamUsername);
    if (!validLoginOrUrl) {
      res.status(400).json({
        error: "Steam username must be 2-120 valid characters with no spaces."
      });
      return;
    }
    const isVerified = false;
    const db = getDb();
    const user = db.users.find((u) => u.id === authUser.id);
    if (!user) {
      res.status(404).json({ error: "User not found." });
      return;
    }
    const normalizeSteamKey = (raw) => raw.trim().toLowerCase().replace(/\s+/g, "");
    const targetKey = normalizeSteamKey(steamUsername);
    const duplicateDrop = db.drops.find(
      (d) => d.status === "active" && typeof d.steamUsername === "string" && d.steamUsername.trim() !== "" && normalizeSteamKey(d.steamUsername) === targetKey
    );
    if (duplicateDrop) {
      res.status(409).json({
        error: duplicateDrop.publisherId !== user.id ? "Another user already posted this Steam account on the site." : "You already posted this Steam account on the site.",
        code: "DUPLICATE_STEAM_ACCOUNT",
        byOther: duplicateDrop.publisherId !== user.id
      });
      return;
    }
    await syncUserFromFirestoreIfPossible(user, req);
    const newDrop = {
      id: newId("drop"),
      title,
      description,
      games,
      pointsCost,
      unlockRequirement,
      access: unlockRequirement === "vip" ? "vip" : "free",
      status: "active",
      pinned: false,
      publisherId: user.id,
      publisherName: user.username,
      publisherLevel: levelFromXp(user.xp),
      publisherRole: user.role,
      publisherColor: user.nameColor,
      publisherBadge: user.badge,
      publisherJoinedAt: user.createdAt,
      views: 1,
      likes: [],
      reports: [],
      unlockedBy: [user.id],
      steamVerified: isVerified,
      steamId64: "",
      steamPersonaName: steamUsername,
      steamProfileUrl: "",
      steamAvatarUrl: "",
      steamPrivacy: "login-only",
      vacBanned: false,
      steamUsername,
      encryptedPassword: encryptCredential(steamPassword),
      instructions,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    db.drops.unshift(newDrop);
    user.xp += 50;
    user.statsUpdatedAt = Date.now();
    db.notifications.unshift({
      id: newId("n"),
      uid: user.id,
      title: "+50 XP Earned!",
      body: `Your Steam account "${newDrop.title}" is now live.`,
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      read: false
    });
    saveDb(db);
    res.status(201).json({
      drop: formatDropForPublic(newDrop, user, 0),
      user: sanitizeUser(user)
    });
  });
  app2.post("/api/drops/:id/unlock", requireAuth, async (req, res) => {
    const authUser = req.authUser;
    const db = getDb();
    const drop = db.drops.find((d) => d.id === req.params.id && d.status === "active");
    const user = db.users.find((u) => u.id === authUser.id);
    if (!drop || !user) {
      res.status(404).json({ error: "Account listing not found." });
      return;
    }
    await syncUserFromFirestoreIfPossible(user, req);
    if (!drop.steamUsername || !drop.encryptedPassword) {
      res.status(409).json({
        error: "Steam credentials for this older listing were stored on a previous server container before cloud credential storage was enabled. Ask the publisher or admin to re-upload the account credentials."
      });
      return;
    }
    let decryptedPassword = "";
    try {
      decryptedPassword = decryptCredential(drop.encryptedPassword);
    } catch {
      res.status(409).json({
        error: "Saved credentials for this older listing could not be decrypted after a server reset. Ask the publisher or admin to re-submit it."
      });
      return;
    }
    if (!decryptedPassword) {
      res.status(409).json({
        error: "Steam credentials for this listing are missing after a server reset. Ask the publisher or admin to re-submit it."
      });
      return;
    }
    const alreadyUnlocked = drop.unlockedBy.includes(user.id) || drop.publisherId === user.id || isOwnerUser(user);
    if (!alreadyUnlocked) {
      if (drop.unlockRequirement === "vip" && user.plan === "free") {
        res.status(403).json({ error: "VIP / Pro membership required. Upgrade via Telegram @omarr_rr1." });
        return;
      }
      if (drop.unlockRequirement === "like" && !drop.likes.includes(user.id) && user.plan !== "pro") {
        res.status(403).json({ error: "Like this account post first to unlock credentials." });
        return;
      }
      if (drop.unlockRequirement === "comment" && !db.comments.some((c) => c.dropId === drop.id && c.uid === user.id) && user.plan !== "pro") {
        res.status(403).json({ error: "Post a comment in Discussion first to unlock credentials." });
        return;
      }
      const publisher = db.users.find((u) => u.id === drop.publisherId);
      if (drop.pointsCost > 0) {
        if (user.points < drop.pointsCost) {
          res.status(403).json({ error: `Not enough points (${drop.pointsCost} pts required).` });
          return;
        }
        user.points -= drop.pointsCost;
        if (publisher && publisher.id !== user.id) {
          publisher.points += drop.pointsCost;
        }
      }
      if (drop.publisherId !== user.id) {
        let leveledUpTo = null;
        if (publisher) {
          const prevLevel = levelFromXp(publisher.xp);
          publisher.xp += 20;
          const nextLevel = levelFromXp(publisher.xp);
          if (nextLevel > prevLevel) leveledUpTo = nextLevel;
          db.drops.forEach((d) => {
            if (d.publisherId === publisher.id) d.publisherLevel = nextLevel;
          });
        }
        const buyerLabel = user.displayName || user.username;
        db.notifications.unshift({
          id: newId("n"),
          uid: drop.publisherId,
          title: leveledUpTo ? `Level Up! Lv.${leveledUpTo}` : drop.pointsCost > 0 ? `${buyerLabel} bought your account (+${drop.pointsCost} pts)` : `${buyerLabel} unlocked your account (+20 XP)`,
          body: `${buyerLabel} unlocked "${drop.title}"${drop.pointsCost > 0 ? ` for ${drop.pointsCost} pts` : ""}.${leveledUpTo ? ` You reached Level ${leveledUpTo}!` : ""}`,
          createdAt: (/* @__PURE__ */ new Date()).toISOString(),
          read: false
        });
      }
      if (drop.pointsCost > 0) {
        db.notifications.unshift({
          id: newId("n"),
          uid: user.id,
          title: `Purchased Account (-${drop.pointsCost} pts)`,
          body: `You unlocked "${drop.title}" for ${drop.pointsCost} pts.`,
          createdAt: (/* @__PURE__ */ new Date()).toISOString(),
          read: false
        });
      }
      drop.unlockedBy.push(user.id);
      user.xp += 15;
      user.statsUpdatedAt = Date.now();
      saveDb(db);
    }
    res.json({
      accountUsername: drop.steamUsername,
      accountPassword: decryptedPassword,
      instructions: drop.instructions,
      user: sanitizeUser(user)
    });
  });
  app2.post("/api/drops/:id/like", requireAuth, async (req, res) => {
    const authUser = req.authUser;
    const db = getDb();
    const drop = db.drops.find((d) => d.id === req.params.id && d.status === "active");
    const user = db.users.find((u) => u.id === authUser.id);
    if (!drop || !user) {
      res.status(404).json({ error: "Listing not found." });
      return;
    }
    await syncUserFromFirestoreIfPossible(user, req);
    const idx = drop.likes.indexOf(user.id);
    const currentlyLiked = idx >= 0;
    const desiredLiked = typeof req.body?.liked === "boolean" ? req.body.liked : !currentlyLiked;
    let liked = currentlyLiked;
    if (desiredLiked && !currentlyLiked) {
      drop.likes.push(user.id);
      user.xp += 5;
      user.statsUpdatedAt = Date.now();
      liked = true;
    } else if (!desiredLiked && currentlyLiked) {
      drop.likes.splice(idx, 1);
      liked = false;
    } else {
      liked = desiredLiked;
    }
    saveDb(db);
    res.json({ liked, likesCount: drop.likes.length, user: sanitizeUser(user) });
  });
  app2.post("/api/drops/:id/comments", requireAuth, async (req, res) => {
    const authUser = req.authUser;
    const text = String(req.body?.text || "").trim();
    const parentId = req.body?.parentId ? String(req.body.parentId) : null;
    if (text.length < 2 || text.length > 1e3) {
      res.status(400).json({ error: "Comment must be 2-1000 characters." });
      return;
    }
    const db = getDb();
    const drop = db.drops.find((d) => d.id === req.params.id && d.status === "active");
    const user = db.users.find((u) => u.id === authUser.id);
    if (!drop || !user) {
      res.status(404).json({ error: "Listing not found." });
      return;
    }
    await syncUserFromFirestoreIfPossible(user, req);
    const comment = {
      id: newId("c"),
      dropId: drop.id,
      uid: user.id,
      username: user.username,
      level: levelFromXp(user.xp),
      role: user.role,
      nameColor: user.nameColor,
      badge: user.badge,
      text,
      parentId,
      likes: [],
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    db.comments.push(comment);
    user.xp += 10;
    user.statsUpdatedAt = Date.now();
    saveDb(db);
    res.status(201).json({
      comment: {
        ...comment,
        displayName: user.displayName || "",
        avatarUrl: user.avatarUrl || "",
        avatarFrame: user.plan !== "free" ? user.avatarFrame || "" : "",
        likesCount: 0,
        likedByMe: false
      },
      user: sanitizeUser(user)
    });
  });
  app2.post("/api/drops/:id/report", requireAuth, (req, res) => {
    const authUser = req.authUser;
    const reason = String(req.body?.reason || "").trim();
    if (reason.length < 4 || reason.length > 300) {
      res.status(400).json({ error: "Please provide a brief report reason." });
      return;
    }
    const db = getDb();
    const drop = db.drops.find((d) => d.id === req.params.id);
    if (!drop) {
      res.status(404).json({ error: "Listing not found." });
      return;
    }
    if (drop.reports.some((r) => r.uid === authUser.id)) {
      res.status(409).json({ error: "You already reported this listing." });
      return;
    }
    drop.reports.push({
      uid: authUser.id,
      username: authUser.username,
      reason,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    });
    if (drop.reports.length >= db.config.autoDisableReportThreshold) {
      drop.status = "disabled";
    }
    saveDb(db);
    res.json({ ok: true, reportsCount: drop.reports.length, autoDisabled: drop.status === "disabled" });
  });
  app2.get("/api/leaderboard", (req, res) => {
    const viewer = getAuthUser(req);
    const db = getDb();
    const realUsers = db.users.filter((u) => !u.isSeededLeader && !u.disabled);
    const sorted = [...realUsers].sort((a, b) => b.xp - a.xp || a.createdAt.localeCompare(b.createdAt));
    const top10 = sorted.slice(0, 10).map((u, idx) => ({
      rank: idx + 1,
      id: u.id,
      username: u.username,
      displayName: u.displayName || "",
      avatarUrl: u.avatarUrl || "",
      avatarFrame: u.plan !== "free" ? u.avatarFrame || "" : "",
      xp: u.xp,
      level: levelFromXp(u.xp),
      role: u.role,
      nameColor: u.nameColor,
      badge: u.badge,
      plan: u.plan
    }));
    let myPosition = null;
    if (viewer) {
      const idx = sorted.findIndex((u) => u.id === viewer.id);
      if (idx >= 0) {
        myPosition = {
          rank: idx + 1,
          id: viewer.id,
          username: viewer.username,
          displayName: viewer.displayName || "",
          avatarUrl: viewer.avatarUrl || "",
          avatarFrame: viewer.plan !== "free" ? viewer.avatarFrame || "" : "",
          xp: viewer.xp,
          level: levelFromXp(viewer.xp)
        };
      }
    }
    res.json({ top10, myPosition, totalRanked: sorted.length });
  });
  app2.get("/api/users/:id/profile", (req, res) => {
    const viewer = getAuthUser(req);
    const db = getDb();
    const rawKey = decodeURIComponent(String(req.params.id || "")).trim();
    const target = db.users.find(
      (u) => !u.isSeededLeader && !u.disabled && (u.id === rawKey || u.username.toLowerCase() === rawKey.toLowerCase())
    );
    if (!target) {
      res.status(404).json({ error: "User profile not found." });
      return;
    }
    const userDrops = db.drops.filter((d) => d.publisherId === target.id && d.status === "active").sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const uploadsCount = userDrops.length;
    const totalLikes = userDrops.reduce((sum, d) => sum + d.likes.length, 0);
    const totalSales = userDrops.reduce(
      (sum, d) => sum + d.unlockedBy.filter((uid) => uid !== d.publisherId).length,
      0
    );
    const uploads = userDrops.map((d) => {
      const cc = db.comments.filter((c) => c.dropId === d.id).length;
      return formatDropForPublic(d, viewer, cc);
    });
    res.json({
      profile: {
        id: target.id,
        username: target.username,
        displayName: target.displayName || "",
        avatarUrl: target.avatarUrl || "",
        avatarFrame: target.plan !== "free" ? target.avatarFrame || "" : "",
        bannerUrl: target.bannerUrl || "",
        bannerStyle: target.bannerStyle || "",
        xp: target.xp,
        level: levelFromXp(target.xp),
        points: target.points,
        plan: target.plan,
        role: target.role,
        nameColor: target.nameColor,
        badge: target.badge,
        bio: target.bio || "",
        createdAt: target.createdAt
      },
      uploadsCount,
      totalLikes,
      totalSales,
      uploads
    });
  });
  app2.get("/api/giveaways", (req, res) => {
    const viewer = getAuthUser(req);
    const db = getDb();
    const list = db.giveaways.map((g) => ({
      id: g.id,
      title: g.title,
      description: g.description,
      prize: g.prize,
      status: g.status,
      entriesCount: g.entries.length,
      maxEntries: g.maxEntries,
      enteredByMe: Boolean(viewer && g.entries.includes(viewer.id)),
      endsAt: g.endsAt,
      taskLabel: g.taskLabel,
      taskUrl: g.taskUrl,
      requiresCode: g.requiresCode,
      winner: g.winner,
      imageUrl: g.imageUrl || ""
    }));
    res.json({ giveaways: list });
  });
  app2.post("/api/giveaways/:id/enter", requireAuth, (req, res) => {
    const authUser = req.authUser;
    const db = getDb();
    const gw = db.giveaways.find((g) => g.id === req.params.id);
    if (!gw || gw.status !== "active") {
      res.status(400).json({ error: "This giveaway has ended." });
      return;
    }
    if (gw.entries.includes(authUser.id)) {
      res.status(409).json({ error: "You already entered this giveaway." });
      return;
    }
    gw.entries.push(authUser.id);
    saveDb(db);
    res.json({ ok: true, entriesCount: gw.entries.length });
  });
  app2.get("/api/store", (_req, res) => {
    const db = getDb();
    res.json({ products: db.products });
  });
  app2.post("/api/store/:id/buy", requireAuth, async (req, res) => {
    const authUser = req.authUser;
    const db = getDb();
    const product = db.products.find((p) => p.id === req.params.id);
    const user = db.users.find((u) => u.id === authUser.id);
    if (!product || !user) {
      res.status(404).json({ error: "Product not found." });
      return;
    }
    await syncUserFromFirestoreIfPossible(user, req);
    if (!product.inStock || product.stockCount <= 0) {
      res.status(400).json({ error: "This item is currently out of stock." });
      return;
    }
    if (user.points < product.pricePoints) {
      res.status(400).json({ error: `Not enough points (${product.pricePoints} pts required).` });
      return;
    }
    user.points -= product.pricePoints;
    user.statsUpdatedAt = Date.now();
    product.stockCount -= 1;
    if (product.stockCount === 0) product.inStock = false;
    const buyerLabel = user.displayName || user.username;
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    db.notifications.unshift({
      id: newId("n"),
      uid: user.id,
      title: `Store Order Placed (-${product.pricePoints} pts)`,
      body: `You redeemed "${product.title}" for ${product.pricePoints} pts. Contact @omarr_rr1 on Telegram to claim if needed.`,
      createdAt: nowIso,
      read: false
    });
    db.users.filter((u) => isOwnerUser(u) && u.id !== user.id).forEach((adminUser) => {
      db.notifications.unshift({
        id: newId("n"),
        uid: adminUser.id,
        title: `${buyerLabel} bought "${product.title}" (${product.pricePoints} pts)`,
        body: `${buyerLabel} purchased "${product.title}" from the Store for ${product.pricePoints} pts.`,
        createdAt: nowIso,
        read: false
      });
    });
    saveDb(db);
    res.json({ ok: true, user: sanitizeUser(user), product });
  });
  const redeemAttempts = /* @__PURE__ */ new Map();
  app2.post("/api/redeem", requireAuth, async (req, res) => {
    const authUser = req.authUser;
    const now = Date.now();
    const recent = (redeemAttempts.get(authUser.id) || []).filter((t) => now - t < 10 * 6e4);
    if (recent.length >= 15) {
      res.status(429).json({ error: "Too many code attempts. Please wait a few minutes and try again." });
      return;
    }
    recent.push(now);
    redeemAttempts.set(authUser.id, recent);
    const rawCode = String(req.body?.code || "").trim().toUpperCase().replace(/\s+/g, "");
    if (!rawCode || rawCode.length > 64) {
      res.status(400).json({ error: "Please enter a valid redeem code." });
      return;
    }
    const candidateHashBuf = Buffer.from(hashRedeemCode(rawCode), "hex");
    const db = getDb();
    const entry = db.redeemCodes.find((c) => {
      if (c.codeHash) {
        const storedBuf = Buffer.from(c.codeHash, "hex");
        if (storedBuf.length === candidateHashBuf.length && crypto4.timingSafeEqual(storedBuf, candidateHashBuf)) {
          return true;
        }
      }
      if (c.code && c.code.toUpperCase() === rawCode) {
        return true;
      }
      return false;
    });
    const user = db.users.find((u) => u.id === authUser.id);
    if (!entry || !user) {
      res.status(404).json({ error: "Invalid or expired redeem code." });
      return;
    }
    if (entry.usedBy.includes(user.id)) {
      res.status(409).json({ error: "This code has already been used.", codeStatus: "used" });
      return;
    }
    if (entry.usedBy.length >= entry.maxUses) {
      res.status(409).json({ error: "This code has already been used.", codeStatus: "used" });
      return;
    }
    entry.usedBy.push(user.id);
    entry.usedAt = (/* @__PURE__ */ new Date()).toISOString();
    entry.usedByName = user.username;
    let message = "";
    if (entry.rewardPlan === "points") {
      await syncUserFromFirestoreIfPossible(user, req);
      user.points += entry.pointsBonus;
      user.statsUpdatedAt = Date.now();
      message = `Redeemed +${entry.pointsBonus} pts!`;
    } else {
      await syncUserFromFirestoreIfPossible(user, req);
      user.plan = entry.rewardPlan;
      user.planUntil = new Date(Date.now() + entry.durationDays * 864e5).toISOString();
      user.points += entry.pointsBonus;
      user.statsUpdatedAt = Date.now();
      message = entry.pointsBonus > 0 ? `Activated ${entry.rewardPlan.toUpperCase()} plan (${entry.durationDays} days) + ${entry.pointsBonus} pts!` : `Activated ${entry.rewardPlan.toUpperCase()} plan (${entry.durationDays} days)!`;
      db.notifications.unshift({
        id: newId("n"),
        uid: user.id,
        title: `${entry.rewardPlan.toUpperCase()} Plan Activated!`,
        body: entry.pointsBonus > 0 ? `Your ${entry.rewardPlan.toUpperCase()} subscription is active for ${entry.durationDays} days with +${entry.pointsBonus} bonus points.` : `Your ${entry.rewardPlan.toUpperCase()} subscription is active for ${entry.durationDays} days.`,
        createdAt: (/* @__PURE__ */ new Date()).toISOString(),
        read: false
      });
    }
    saveDb(db);
    res.json({
      ok: true,
      message,
      rewardPlan: entry.rewardPlan,
      pointsBonus: entry.pointsBonus,
      durationDays: entry.durationDays,
      user: sanitizeUser(user)
    });
  });
  app2.get("/api/admin/codes", requireOwner, (_req, res) => {
    const db = getDb();
    const list = [...db.redeemCodes].reverse().map((c, idx) => {
      const id = c.id || (c.codeHash ? c.codeHash.slice(0, 12) : c.code || `code-${idx}`);
      const usedCount = c.usedBy.length;
      const used = usedCount >= c.maxUses;
      return {
        id,
        preview: c.preview || c.code || "\u2022\u2022\u2022\u2022",
        label: c.label || "",
        rewardPlan: c.rewardPlan,
        pointsBonus: c.pointsBonus,
        durationDays: c.durationDays,
        maxUses: c.maxUses,
        usedCount,
        used,
        usedAt: c.usedAt || null,
        usedByName: c.usedByName || null,
        createdAt: c.createdAt || null,
        canDelete: !c.code && !used
      };
    });
    res.json({ codes: list });
  });
  app2.post("/api/admin/codes", requireOwner, (req, res) => {
    const authUser = req.authUser;
    const planRaw = String(req.body?.rewardPlan || "pro").toLowerCase();
    const rewardPlan = planRaw === "pro" ? "pro" : planRaw === "premium" ? "premium" : planRaw === "points" ? "points" : null;
    if (!rewardPlan) {
      res.status(400).json({ error: "Invalid reward plan." });
      return;
    }
    const count = Math.floor(Number(req.body?.count));
    if (!Number.isFinite(count) || count < 1 || count > 100) {
      res.status(400).json({ error: "Quantity must be between 1 and 100 codes per batch." });
      return;
    }
    const durationDays = rewardPlan === "points" ? 0 : Math.floor(Number(req.body?.durationDays ?? 30));
    if (rewardPlan !== "points" && (!Number.isFinite(durationDays) || durationDays < 1 || durationDays > 3650)) {
      res.status(400).json({ error: "Duration must be between 1 and 3650 days." });
      return;
    }
    const pointsBonus = Math.floor(
      Number(req.body?.pointsBonus ?? (rewardPlan === "pro" ? 1e3 : rewardPlan === "points" ? 100 : 0))
    );
    if (!Number.isFinite(pointsBonus) || pointsBonus < 0 || pointsBonus > 1e5) {
      res.status(400).json({ error: "Bonus points must be between 0 and 100,000." });
      return;
    }
    const label = String(req.body?.label || "").trim().slice(0, 60);
    const db = getDb();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const existingHashes = new Set(db.redeemCodes.map((c) => c.codeHash).filter(Boolean));
    const generated = [];
    for (let i = 0; i < count; i++) {
      let plainCode = generateRedeemCodeString(rewardPlan);
      let codeHash = hashRedeemCode(plainCode);
      while (existingHashes.has(codeHash)) {
        plainCode = generateRedeemCodeString(rewardPlan);
        codeHash = hashRedeemCode(plainCode);
      }
      existingHashes.add(codeHash);
      const id = newId("rc");
      const preview = maskRedeemCode(plainCode);
      db.redeemCodes.push({
        id,
        codeHash,
        preview,
        label,
        createdAt: now,
        createdBy: authUser.email,
        rewardPlan,
        pointsBonus,
        durationDays,
        maxUses: 1,
        usedBy: []
      });
      generated.push({
        id,
        code: plainCode,
        preview,
        rewardPlan,
        pointsBonus,
        durationDays,
        label
      });
    }
    saveDb(db);
    res.status(201).json({ generated });
  });
  app2.delete("/api/admin/codes/:id", requireOwner, (req, res) => {
    const targetId = String(req.params.id || "").trim();
    const db = getDb();
    const idx = db.redeemCodes.findIndex(
      (c) => c.id && c.id === targetId || c.codeHash && c.codeHash.slice(0, 12) === targetId
    );
    if (idx === -1) {
      res.status(404).json({ error: "Code not found." });
      return;
    }
    const entry = db.redeemCodes[idx];
    if (entry.code) {
      res.status(400).json({ error: "Default public code cannot be deleted here." });
      return;
    }
    if (entry.usedBy.length > 0) {
      res.status(400).json({ error: "Used codes cannot be deleted." });
      return;
    }
    db.redeemCodes.splice(idx, 1);
    saveDb(db);
    res.json({ ok: true });
  });
  app2.get("/api/admin/overview", requireOwner, (_req, res) => {
    const db = getDb();
    const drops = [...db.drops].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt.localeCompare(a.createdAt)).map((d) => formatDropForPublic(d, null, db.comments.filter((c) => c.dropId === d.id).length));
    const users = db.users.filter((u) => !u.isSeededLeader).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((u) => sanitizeUser(u));
    const giveaways = db.giveaways.map((g) => ({
      id: g.id,
      title: g.title,
      description: g.description,
      prize: g.prize,
      status: g.status,
      entriesCount: g.entries.length,
      maxEntries: g.maxEntries,
      endsAt: g.endsAt,
      taskLabel: g.taskLabel,
      taskUrl: g.taskUrl,
      winner: g.winner,
      imageUrl: g.imageUrl || ""
    }));
    res.json({
      config: db.config,
      drops,
      products: db.products,
      giveaways,
      users,
      stats: {
        usersCount: users.length,
        dropsCount: drops.length,
        activeDropsCount: drops.filter((d) => d.status === "active").length,
        productsCount: db.products.length,
        giveawaysCount: db.giveaways.length,
        commentsCount: db.comments.length,
        codesCount: db.redeemCodes.length
      }
    });
  });
  app2.patch("/api/admin/config", requireOwner, (req, res) => {
    const db = getDb();
    if (typeof req.body?.telegramHandle === "string") {
      const h = req.body.telegramHandle.trim().slice(0, 64);
      if (h) db.config.telegramHandle = h;
    }
    if (typeof req.body?.telegramUrl === "string") {
      const raw = req.body.telegramUrl.trim().slice(0, 200);
      if (raw && (raw.startsWith("https://") || raw.startsWith("http://"))) {
        db.config.telegramUrl = raw;
      }
    }
    if (req.body?.dailyFreeUnlockLimit !== void 0) {
      const n = Math.floor(Number(req.body.dailyFreeUnlockLimit));
      if (Number.isFinite(n) && n >= 1 && n <= 1e3) db.config.dailyFreeUnlockLimit = n;
    }
    if (req.body?.autoDisableReportThreshold !== void 0) {
      const n = Math.floor(Number(req.body.autoDisableReportThreshold));
      if (Number.isFinite(n) && n >= 1 && n <= 100) db.config.autoDisableReportThreshold = n;
    }
    if (typeof req.body?.announcement === "string") {
      db.config.announcement = req.body.announcement.trim().slice(0, 300);
    }
    if (req.body?.announcementImageUrl !== void 0) {
      db.config.announcementImageUrl = sanitizeImageUrl(req.body.announcementImageUrl);
    }
    if (typeof req.body?.maintenanceMode === "boolean") {
      db.config.maintenanceMode = req.body.maintenanceMode;
    }
    saveDb(db);
    res.json({ config: db.config });
  });
  app2.patch("/api/admin/drops/:id", requireOwner, (req, res) => {
    const db = getDb();
    const drop = db.drops.find((d) => d.id === req.params.id);
    if (!drop) {
      res.status(404).json({ error: "Drop not found." });
      return;
    }
    if (typeof req.body?.title === "string" && req.body.title.trim().length >= 3) {
      drop.title = req.body.title.trim().slice(0, 100);
    }
    if (typeof req.body?.description === "string" && req.body.description.trim().length >= 5) {
      drop.description = req.body.description.trim().slice(0, 2e3);
    }
    if (typeof req.body?.instructions === "string") {
      drop.instructions = req.body.instructions.trim().slice(0, 600);
    }
    if (req.body?.pointsCost !== void 0) {
      const n = Math.floor(Number(req.body.pointsCost));
      if (Number.isFinite(n) && n >= 0 && n <= 5e3) drop.pointsCost = n;
    }
    if (req.body?.status === "active" || req.body?.status === "disabled") {
      drop.status = req.body.status;
    }
    if (typeof req.body?.pinned === "boolean") {
      drop.pinned = req.body.pinned;
    }
    if (req.body?.access === "free" || req.body?.access === "vip") {
      drop.access = req.body.access;
    }
    saveDb(db);
    res.json({
      drop: formatDropForPublic(drop, null, db.comments.filter((c) => c.dropId === drop.id).length)
    });
  });
  app2.delete("/api/drops/:id", requireAuth, (req, res) => {
    const authUser = req.authUser;
    const db = getDb();
    const idx = db.drops.findIndex((d) => d.id === req.params.id);
    if (idx !== -1) {
      const drop = db.drops[idx];
      if (drop.publisherId !== authUser.id && !isOwnerUser(authUser)) {
        res.status(403).json({ error: "Permission denied." });
        return;
      }
      const [removed] = db.drops.splice(idx, 1);
      db.comments = db.comments.filter((c) => c.dropId !== removed.id);
      saveDb(db);
    }
    res.json({ ok: true, id: req.params.id });
  });
  app2.delete("/api/admin/drops", requireOwner, (_req, res) => {
    const db = getDb();
    const deletedDrops = db.drops.length;
    const deletedComments = db.comments.length;
    db.drops = [];
    db.comments = [];
    saveDb(db);
    res.json({ ok: true, deletedDrops, deletedComments });
  });
  app2.delete("/api/admin/drops/:id", requireOwner, (req, res) => {
    const db = getDb();
    const idx = db.drops.findIndex((d) => d.id === req.params.id);
    if (idx !== -1) {
      const [removed] = db.drops.splice(idx, 1);
      db.comments = db.comments.filter((c) => c.dropId !== removed.id);
      saveDb(db);
    }
    res.json({ ok: true, id: req.params.id });
  });
  app2.delete("/api/admin/comments/:id", requireOwner, (req, res) => {
    const db = getDb();
    const idx = db.comments.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: "Comment not found." });
      return;
    }
    const [removed] = db.comments.splice(idx, 1);
    saveDb(db);
    res.json({ ok: true, id: removed.id });
  });
  app2.post("/api/admin/products", requireOwner, (req, res) => {
    const title = String(req.body?.title || "").trim().slice(0, 100);
    if (title.length < 2) {
      res.status(400).json({ error: "Product title must be at least 2 characters." });
      return;
    }
    const pricePoints = Math.max(0, Math.min(1e6, Math.floor(Number(req.body?.pricePoints ?? 50))));
    const stockCount = Math.max(0, Math.min(1e6, Math.floor(Number(req.body?.stockCount ?? 10))));
    const product = {
      id: newId("prod"),
      title,
      category: String(req.body?.category || "Item").trim().slice(0, 60) || "Item",
      pricePoints,
      inStock: stockCount > 0,
      stockCount,
      rating: 5,
      gradient: String(req.body?.gradient || "from-teal-500/40 via-slate-800 to-indigo-900").slice(0, 120),
      tag: String(req.body?.tag || title.slice(0, 6).toUpperCase()).trim().slice(0, 16) || "ITEM",
      description: String(req.body?.description || "").trim().slice(0, 500),
      imageUrl: sanitizeImageUrl(req.body?.imageUrl)
    };
    const db = getDb();
    db.products.unshift(product);
    saveDb(db);
    res.status(201).json({ product });
  });
  app2.patch("/api/admin/products/:id", requireOwner, (req, res) => {
    const db = getDb();
    const product = db.products.find((p) => p.id === req.params.id);
    if (!product) {
      res.status(404).json({ error: "Product not found." });
      return;
    }
    if (typeof req.body?.title === "string" && req.body.title.trim().length >= 2) {
      product.title = req.body.title.trim().slice(0, 100);
    }
    if (typeof req.body?.description === "string") {
      product.description = req.body.description.trim().slice(0, 500);
    }
    if (typeof req.body?.tag === "string" && req.body.tag.trim()) {
      product.tag = req.body.tag.trim().slice(0, 16).toUpperCase();
    }
    if (req.body?.imageUrl !== void 0) {
      product.imageUrl = sanitizeImageUrl(req.body.imageUrl);
    }
    if (req.body?.pricePoints !== void 0) {
      const n = Math.floor(Number(req.body.pricePoints));
      if (Number.isFinite(n) && n >= 0 && n <= 1e6) product.pricePoints = n;
    }
    if (req.body?.stockCount !== void 0) {
      const n = Math.floor(Number(req.body.stockCount));
      if (Number.isFinite(n) && n >= 0 && n <= 1e6) {
        product.stockCount = n;
        product.inStock = n > 0;
      }
    }
    if (typeof req.body?.inStock === "boolean") {
      product.inStock = req.body.inStock;
    }
    saveDb(db);
    res.json({ product });
  });
  app2.delete("/api/admin/products/:id", requireOwner, (req, res) => {
    const db = getDb();
    const idx = db.products.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: "Product not found." });
      return;
    }
    db.products.splice(idx, 1);
    saveDb(db);
    res.json({ ok: true });
  });
  app2.post("/api/admin/giveaways", requireOwner, (req, res) => {
    const title = String(req.body?.title || "").trim().slice(0, 120);
    const prize = String(req.body?.prize || "").trim().slice(0, 80);
    if (title.length < 3 || !prize) {
      res.status(400).json({ error: "Giveaway title and prize are required." });
      return;
    }
    const maxEntries = Math.max(1, Math.min(1e6, Math.floor(Number(req.body?.maxEntries ?? 500))));
    const gw = {
      id: newId("gw"),
      title,
      description: String(req.body?.description || "").trim().slice(0, 800),
      prize,
      status: "active",
      maxEntries,
      entries: [],
      endsAt: String(req.body?.endsAt || "Dec 31, 2027").trim().slice(0, 60),
      taskLabel: String(req.body?.taskLabel || "Join Telegram @omarr_rr1").trim().slice(0, 180),
      taskUrl: String(req.body?.taskUrl || "https://t.me/omarr_rr1").trim().slice(0, 300),
      secretCodeHash: null,
      requiresCode: false,
      winner: null,
      imageUrl: sanitizeImageUrl(req.body?.imageUrl)
    };
    const db = getDb();
    db.giveaways.unshift(gw);
    saveDb(db);
    res.status(201).json({ giveaway: { ...gw, entriesCount: 0 } });
  });
  app2.patch("/api/admin/giveaways/:id", requireOwner, (req, res) => {
    const db = getDb();
    const gw = db.giveaways.find((g) => g.id === req.params.id);
    if (!gw) {
      res.status(404).json({ error: "Giveaway not found." });
      return;
    }
    if (typeof req.body?.title === "string" && req.body.title.trim().length >= 3) {
      gw.title = req.body.title.trim().slice(0, 120);
    }
    if (typeof req.body?.prize === "string" && req.body.prize.trim()) {
      gw.prize = req.body.prize.trim().slice(0, 80);
    }
    if (typeof req.body?.description === "string") {
      gw.description = req.body.description.trim().slice(0, 800);
    }
    if (req.body?.imageUrl !== void 0) {
      gw.imageUrl = sanitizeImageUrl(req.body.imageUrl);
    }
    if (req.body?.status === "active" || req.body?.status === "ended") {
      gw.status = req.body.status;
    }
    if (req.body?.winner !== void 0) {
      gw.winner = typeof req.body.winner === "string" && req.body.winner.trim() ? req.body.winner.trim().slice(0, 60) : null;
    }
    saveDb(db);
    res.json({ giveaway: { ...gw, entriesCount: gw.entries.length } });
  });
  app2.delete("/api/admin/giveaways/:id", requireOwner, (req, res) => {
    const db = getDb();
    const idx = db.giveaways.findIndex((g) => g.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: "Giveaway not found." });
      return;
    }
    db.giveaways.splice(idx, 1);
    saveDb(db);
    res.json({ ok: true });
  });
  app2.patch("/api/admin/users/:id", requireOwner, (req, res) => {
    const db = getDb();
    const target = db.users.find((u) => u.id === req.params.id && !u.isSeededLeader);
    if (!target) {
      res.status(404).json({ error: "User not found." });
      return;
    }
    const isTargetOwner = target.email.toLowerCase() === OWNER_EMAIL;
    if (req.body?.plan === "free" || req.body?.plan === "premium" || req.body?.plan === "pro") {
      target.plan = req.body.plan;
      target.planUntil = req.body.plan === "free" ? null : new Date(Date.now() + 30 * 864e5).toISOString();
    }
    if (req.body?.points !== void 0) {
      const n = Math.floor(Number(req.body.points));
      if (Number.isFinite(n) && n >= 0 && n <= 1e8) target.points = n;
    }
    const hasXp = req.body?.xp !== void 0 && Number.isFinite(Number(req.body.xp));
    const hasLevel = req.body?.level !== void 0 && Number.isFinite(Number(req.body.level));
    if (hasXp) {
      const n = Math.floor(Number(req.body.xp));
      if (n >= 0 && n <= 1e8) target.xp = Math.max(1, n);
    }
    if (hasLevel) {
      const lvl = Math.floor(Number(req.body.level));
      if (lvl >= 1 && lvl <= 1e5) {
        const minXpForLevel = lvl > 1 ? (lvl - 1) * 100 : 1;
        if (!hasXp || levelFromXp(target.xp) !== lvl) {
          target.xp = minXpForLevel;
        }
      }
    }
    if (typeof req.body?.disabled === "boolean" && !isTargetOwner) {
      target.disabled = req.body.disabled;
    }
    target.statsUpdatedAt = Date.now();
    const nextLevel = levelFromXp(target.xp);
    for (const d of db.drops) {
      if (d.publisherId === target.id) {
        d.publisherLevel = nextLevel;
      }
    }
    for (const c of db.comments) {
      if (c.uid === target.id) {
        c.level = nextLevel;
      }
    }
    saveDb(db);
    res.json({ user: sanitizeUser(target) });
  });
  app2.delete("/api/admin/users/:id", requireOwner, (req, res) => {
    const db = getDb();
    const idx = db.users.findIndex((u) => u.id === req.params.id && !u.isSeededLeader);
    if (idx === -1) {
      res.status(404).json({ error: "User not found." });
      return;
    }
    if (db.users[idx].email.toLowerCase() === OWNER_EMAIL) {
      res.status(400).json({ error: "The owner account cannot be deleted." });
      return;
    }
    const [removed] = db.users.splice(idx, 1);
    db.drops = db.drops.filter((d) => d.publisherId !== removed.id);
    db.comments = db.comments.filter((c) => c.uid !== removed.id);
    saveDb(db);
    res.json({ ok: true });
  });
  app2.post("/api/admin/sync-from-cloud", requireOwner, (req, res) => {
    const db = getDb();
    let changed = false;
    if (req.body?.config && typeof req.body.config === "object") {
      const c = req.body.config;
      if (typeof c.announcement === "string") {
        db.config.announcement = c.announcement.slice(0, 300);
        changed = true;
      }
      if (typeof c.announcementImageUrl === "string") {
        db.config.announcementImageUrl = sanitizeImageUrl(c.announcementImageUrl);
        changed = true;
      }
      if (typeof c.telegramHandle === "string" && c.telegramHandle.trim()) {
        db.config.telegramHandle = c.telegramHandle.trim().slice(0, 64);
        changed = true;
      }
      if (typeof c.telegramUrl === "string" && c.telegramUrl.startsWith("http")) {
        db.config.telegramUrl = c.telegramUrl.slice(0, 200);
        changed = true;
      }
      if (typeof c.maintenanceMode === "boolean") {
        db.config.maintenanceMode = c.maintenanceMode;
        changed = true;
      }
      if (c.dailyFreeUnlockLimit !== void 0) {
        const n = Math.floor(Number(c.dailyFreeUnlockLimit));
        if (Number.isFinite(n) && n >= 1 && n <= 1e3) {
          db.config.dailyFreeUnlockLimit = n;
          changed = true;
        }
      }
      if (c.autoDisableReportThreshold !== void 0) {
        const n = Math.floor(Number(c.autoDisableReportThreshold));
        if (Number.isFinite(n) && n >= 1 && n <= 100) {
          db.config.autoDisableReportThreshold = n;
          changed = true;
        }
      }
    }
    if (Array.isArray(req.body?.products) && req.body.products.length > 0) {
      for (const p of req.body.products) {
        if (!p || typeof p.id !== "string" || typeof p.title !== "string") continue;
        const existingProd = db.products.find((x) => x.id === p.id);
        const normalized = {
          id: p.id,
          title: String(p.title).slice(0, 100),
          category: String(p.category || "Item").slice(0, 60),
          pricePoints: Math.max(0, Math.floor(Number(p.pricePoints) || 0)),
          inStock: Boolean(p.inStock),
          stockCount: Math.max(0, Math.floor(Number(p.stockCount) || 0)),
          rating: Number(p.rating) || 5,
          gradient: String(p.gradient || "from-teal-500/40 via-slate-800 to-indigo-900").slice(0, 120),
          tag: String(p.tag || "ITEM").slice(0, 16),
          description: String(p.description || "").slice(0, 500),
          imageUrl: sanitizeImageUrl(p.imageUrl)
        };
        if (!existingProd) {
          db.products.push(normalized);
          changed = true;
        } else {
          Object.assign(existingProd, normalized);
          changed = true;
        }
      }
    }
    if (Array.isArray(req.body?.giveaways) && req.body.giveaways.length > 0) {
      for (const g of req.body.giveaways) {
        if (!g || typeof g.id !== "string" || typeof g.title !== "string") continue;
        const existingGw = db.giveaways.find((x) => x.id === g.id);
        const normalizedGw = {
          title: String(g.title).slice(0, 120),
          description: String(g.description || "").slice(0, 800),
          prize: String(g.prize || "").slice(0, 80),
          status: g.status === "ended" ? "ended" : "active",
          maxEntries: Math.max(1, Math.floor(Number(g.maxEntries) || 500)),
          endsAt: String(g.endsAt || "").slice(0, 60),
          taskLabel: String(g.taskLabel || "").slice(0, 180),
          taskUrl: String(g.taskUrl || "https://t.me/omarr_rr1").slice(0, 300),
          winner: typeof g.winner === "string" && g.winner.trim() ? g.winner.slice(0, 60) : null,
          imageUrl: sanitizeImageUrl(g.imageUrl)
        };
        if (!existingGw) {
          db.giveaways.push({
            id: g.id,
            ...normalizedGw,
            entries: [],
            secretCodeHash: null,
            requiresCode: false
          });
          changed = true;
        } else {
          Object.assign(existingGw, normalizedGw);
          changed = true;
        }
      }
    }
    if (Array.isArray(req.body?.publicProfiles) && req.body.publicProfiles.length > 0) {
      for (const p of req.body.publicProfiles) {
        if (!p || typeof p.uid !== "string" || typeof p.username !== "string") continue;
        const pLevel = Math.max(1, Math.floor(Number(p.level) || 1));
        const pXp = Math.max(1, Math.floor(Number(p.xp) || 1), pLevel > 1 ? (pLevel - 1) * 100 : 1);
        const pPoints = Math.max(0, Math.floor(Number(p.points) || 0));
        const pPlan = p.plan === "pro" ? "pro" : p.plan === "premium" ? "premium" : "free";
        const existingUser = db.users.find((u) => u.id === p.uid);
        if (!existingUser) {
          const { hash, salt } = hashPassword(crypto4.randomBytes(24).toString("hex"));
          db.users.push({
            id: p.uid.slice(0, 128),
            email: `${p.uid.slice(0, 64)}@public.steamdrop.local`,
            username: String(p.username).slice(0, 24) || "Member",
            displayName: typeof p.displayName === "string" ? p.displayName.slice(0, 32) : "",
            avatarUrl: sanitizeImageUrl(p.avatarUrl),
            avatarFrame: sanitizeAvatarFrame(p.avatarFrame, pPlan),
            passwordHash: hash,
            salt,
            xp: pXp,
            points: pPoints,
            plan: pPlan,
            planUntil: null,
            role: p.role === "admin" ? "admin" : p.role === "mod" ? "mod" : "user",
            nameColor: typeof p.nameColor === "string" ? p.nameColor.slice(0, 32) : "#E2E8F0",
            badge: typeof p.badge === "string" ? p.badge.slice(0, 24) : "",
            bio: typeof p.bio === "string" ? p.bio.slice(0, 240) : "",
            createdAt: typeof p.createdAt === "string" ? p.createdAt : (/* @__PURE__ */ new Date()).toISOString(),
            disabled: false,
            unlocksToday: 0,
            unlocksDate: (/* @__PURE__ */ new Date()).toISOString().slice(0, 10)
          });
          changed = true;
        } else {
          if (pXp !== existingUser.xp && pXp > 1) {
            existingUser.xp = pXp;
            changed = true;
          }
          if (pPoints !== existingUser.points) {
            existingUser.points = pPoints;
            changed = true;
          }
          if (pPlan !== existingUser.plan) {
            existingUser.plan = pPlan;
            changed = true;
          }
          if (typeof p.displayName === "string" && p.displayName && !existingUser.displayName) {
            existingUser.displayName = p.displayName.slice(0, 32);
            changed = true;
          }
          if (typeof p.avatarUrl === "string" && p.avatarUrl && !existingUser.avatarUrl) {
            existingUser.avatarUrl = sanitizeImageUrl(p.avatarUrl);
            changed = true;
          }
          if (typeof p.avatarFrame === "string" && p.avatarFrame && !existingUser.avatarFrame && pPlan !== "free") {
            existingUser.avatarFrame = sanitizeAvatarFrame(p.avatarFrame, pPlan);
            changed = true;
          }
          if (typeof p.bio === "string" && p.bio && !existingUser.bio) {
            existingUser.bio = p.bio.slice(0, 240);
            changed = true;
          }
          if (typeof p.nameColor === "string" && p.nameColor && p.nameColor !== "#E2E8F0" && existingUser.nameColor === "#E2E8F0") {
            existingUser.nameColor = p.nameColor.slice(0, 32);
            changed = true;
          }
          if (typeof p.badge === "string" && p.badge && !existingUser.badge) {
            existingUser.badge = p.badge.slice(0, 24);
            changed = true;
          }
        }
      }
    }
    const secretMap = /* @__PURE__ */ new Map();
    if (Array.isArray(req.body?.secrets)) {
      for (const s of req.body.secrets) {
        if (!s || typeof s.dropId !== "string") continue;
        const u = typeof s.steamUsername === "string" ? s.steamUsername.trim().slice(0, 200) : "";
        const p = typeof s.steamPassword === "string" ? s.steamPassword.slice(0, 500) : "";
        const inst = typeof s.instructions === "string" ? s.instructions.trim().slice(0, 600) : "";
        if (u && p) {
          secretMap.set(s.dropId, { steamUsername: u, steamPassword: p, instructions: inst });
        }
      }
    }
    if (Array.isArray(req.body?.drops) && req.body.drops.length > 0) {
      for (const d of req.body.drops) {
        if (!d || typeof d.id !== "string" || typeof d.title !== "string") continue;
        const sec = secretMap.get(d.id);
        const existingDrop = db.drops.find((x) => x.id === d.id);
        const games = Array.isArray(d.games) ? d.games.map((g) => String(g).slice(0, 80)).filter(Boolean).slice(0, 40) : [];
        const unlockReq = d.unlockRequirement === "like" || d.unlockRequirement === "comment" || d.unlockRequirement === "vip" ? d.unlockRequirement : "login";
        if (existingDrop) {
          existingDrop.title = String(d.title).slice(0, 100);
          existingDrop.description = String(d.description || existingDrop.description).slice(0, 2e3);
          if (games.length > 0) existingDrop.games = games;
          existingDrop.pointsCost = Math.max(0, Math.min(5e3, Math.floor(Number(d.pointsCost) || 0)));
          existingDrop.unlockRequirement = unlockReq;
          existingDrop.access = d.access === "vip" ? "vip" : "free";
          existingDrop.status = d.status === "disabled" ? "disabled" : "active";
          existingDrop.pinned = Boolean(d.pinned);
          if (typeof d.instructions === "string") {
            existingDrop.instructions = d.instructions.slice(0, 600);
          }
          changed = true;
          continue;
        }
        if (!sec && req.body?.allowWithoutSecrets !== true) continue;
        db.drops.push({
          id: d.id.slice(0, 128),
          title: String(d.title).slice(0, 100),
          description: String(d.description || "Steam account listing").slice(0, 2e3),
          games,
          pointsCost: Math.max(0, Math.min(5e3, Math.floor(Number(d.pointsCost) || 0))),
          unlockRequirement: unlockReq,
          access: d.access === "vip" ? "vip" : "free",
          status: d.status === "disabled" ? "disabled" : "active",
          pinned: Boolean(d.pinned),
          publisherId: String(d.publisherId || "").slice(0, 128),
          publisherName: String(d.publisherName || "Member").slice(0, 32),
          publisherLevel: Math.max(1, Math.floor(Number(d.publisherLevel) || 1)),
          publisherRole: d.publisherRole === "admin" ? "admin" : d.publisherRole === "mod" ? "mod" : "user",
          publisherColor: String(d.publisherColor || "#E2E8F0").slice(0, 32),
          publisherBadge: String(d.publisherBadge || "").slice(0, 24),
          publisherJoinedAt: typeof d.publisherJoinedAt === "string" ? d.publisherJoinedAt : (/* @__PURE__ */ new Date()).toISOString(),
          views: 0,
          likes: [],
          reports: [],
          unlockedBy: [],
          steamVerified: Boolean(d.steamVerified),
          steamId64: String(d.steamId64 || "").slice(0, 64),
          steamPersonaName: String(d.steamPersonaName || "").slice(0, 64),
          steamProfileUrl: String(d.steamProfileUrl || "").slice(0, 300),
          steamAvatarUrl: sanitizeImageUrl(d.steamAvatarUrl),
          steamPrivacy: d.steamVerified ? "public" : "login-only",
          vacBanned: false,
          steamUsername: sec?.steamUsername || "",
          encryptedPassword: sec?.steamPassword ? encryptCredential(sec.steamPassword) : "",
          instructions: sec?.instructions || String(d.instructions || "").slice(0, 600),
          createdAt: typeof d.createdAt === "string" ? d.createdAt : (/* @__PURE__ */ new Date()).toISOString()
        });
        changed = true;
      }
    }
    for (const [dropId, sec] of secretMap.entries()) {
      const drop = db.drops.find((x) => x.id === dropId);
      if (!drop) continue;
      if (!drop.steamUsername || !drop.encryptedPassword) {
        drop.steamUsername = sec.steamUsername;
        drop.encryptedPassword = encryptCredential(sec.steamPassword);
        if (sec.instructions) {
          drop.instructions = sec.instructions;
        }
        changed = true;
      }
    }
    if (changed) saveDb(db);
    res.json({ ok: true, restored: changed });
  });
  app2.get("/api/admin/export-backup", requireOwner, (_req, res) => {
    const db = getDb();
    const drops = db.drops.map((d) => {
      let plainPass = "";
      try {
        plainPass = d.encryptedPassword ? decryptCredential(d.encryptedPassword) : "";
      } catch {
        plainPass = "";
      }
      return {
        id: d.id,
        title: d.title,
        description: d.description,
        games: d.games,
        gamesCount: d.games.length,
        pointsCost: d.pointsCost,
        unlockRequirement: d.unlockRequirement,
        access: d.access,
        status: d.status,
        pinned: d.pinned,
        publisherId: d.publisherId,
        publisherName: d.publisherName,
        publisherLevel: d.publisherLevel,
        publisherRole: d.publisherRole,
        publisherColor: d.publisherColor,
        publisherBadge: d.publisherBadge,
        publisherJoinedAt: d.publisherJoinedAt,
        views: d.views,
        steamVerified: d.steamVerified,
        steamId64: d.steamId64,
        steamPersonaName: d.steamPersonaName,
        steamProfileUrl: d.steamProfileUrl,
        steamAvatarUrl: d.steamAvatarUrl,
        steamPrivacy: d.steamPrivacy,
        vacBanned: d.vacBanned,
        steamUsername: d.steamUsername,
        steamPassword: plainPass,
        instructions: d.instructions,
        createdAt: d.createdAt
      };
    });
    const users = db.users.filter((u) => !u.isSeededLeader).map((u) => ({
      ...sanitizeUser(u),
      disabled: u.disabled
    }));
    res.json({
      exportedAt: (/* @__PURE__ */ new Date()).toISOString(),
      config: db.config,
      users,
      drops,
      comments: db.comments,
      products: db.products,
      giveaways: db.giveaways
    });
  });
  app2.post("/api/admin/import-backup", requireOwner, (req, res) => {
    const db = getDb();
    const payload = req.body || {};
    let importedUsers = 0;
    let importedDrops = 0;
    let importedCredentials = 0;
    let importedComments = 0;
    if (payload.config && typeof payload.config === "object") {
      const c = payload.config;
      if (typeof c.announcement === "string") db.config.announcement = c.announcement.slice(0, 300);
      if (typeof c.announcementImageUrl === "string") {
        db.config.announcementImageUrl = sanitizeImageUrl(c.announcementImageUrl);
      }
      if (typeof c.telegramHandle === "string" && c.telegramHandle.trim()) {
        db.config.telegramHandle = c.telegramHandle.trim().slice(0, 64);
      }
      if (typeof c.telegramUrl === "string" && c.telegramUrl.startsWith("http")) {
        db.config.telegramUrl = c.telegramUrl.slice(0, 200);
      }
      if (typeof c.maintenanceMode === "boolean") db.config.maintenanceMode = c.maintenanceMode;
    }
    if (Array.isArray(payload.users)) {
      for (const raw of payload.users) {
        if (!raw || typeof raw.id !== "string" || typeof raw.username !== "string") continue;
        const id = raw.id.trim().slice(0, 128);
        const email = typeof raw.email === "string" ? raw.email.trim().toLowerCase() : `${id}@public.steamdrop.local`;
        const existing = db.users.find((u) => u.id === id || !email.endsWith("@public.steamdrop.local") && u.email.toLowerCase() === email);
        if (!existing) {
          const { hash, salt } = hashPassword(crypto4.randomBytes(24).toString("hex"));
          db.users.push({
            id,
            email,
            username: raw.username.trim().slice(0, 24) || "Member",
            displayName: typeof raw.displayName === "string" ? raw.displayName.trim().slice(0, 32) : "",
            avatarUrl: sanitizeImageUrl(raw.avatarUrl),
            avatarFrame: sanitizeAvatarFrame(raw.avatarFrame, typeof raw.plan === "string" ? raw.plan : "free"),
            passwordHash: hash,
            salt,
            xp: Math.max(1, Math.floor(Number(raw.xp) || 1)),
            points: Math.max(0, Math.floor(Number(raw.points) || 0)),
            plan: raw.plan === "pro" ? "pro" : raw.plan === "premium" ? "premium" : "free",
            planUntil: typeof raw.planUntil === "string" ? raw.planUntil : null,
            role: isOwnerUser({ email }) ? "admin" : raw.role === "mod" ? "mod" : "user",
            nameColor: typeof raw.nameColor === "string" ? raw.nameColor.slice(0, 32) : "#E2E8F0",
            badge: typeof raw.badge === "string" ? raw.badge.slice(0, 24) : "",
            bio: typeof raw.bio === "string" ? raw.bio.slice(0, 240) : "",
            createdAt: typeof raw.createdAt === "string" ? raw.createdAt : (/* @__PURE__ */ new Date()).toISOString(),
            disabled: Boolean(raw.disabled),
            unlocksToday: 0,
            unlocksDate: (/* @__PURE__ */ new Date()).toISOString().slice(0, 10)
          });
          importedUsers += 1;
        } else {
          if (typeof raw.xp === "number" && raw.xp > existing.xp) existing.xp = Math.floor(raw.xp);
          if (typeof raw.points === "number" && raw.points > existing.points) existing.points = Math.floor(raw.points);
          if (raw.plan === "pro" || raw.plan === "premium") existing.plan = raw.plan;
          if (!existing.displayName && typeof raw.displayName === "string") existing.displayName = raw.displayName.slice(0, 32);
          if (!existing.avatarUrl && typeof raw.avatarUrl === "string") existing.avatarUrl = sanitizeImageUrl(raw.avatarUrl);
          if (!existing.avatarFrame && typeof raw.avatarFrame === "string") {
            existing.avatarFrame = sanitizeAvatarFrame(raw.avatarFrame, existing.plan);
          }
        }
      }
    }
    if (Array.isArray(payload.drops)) {
      for (const raw of payload.drops) {
        if (!raw || typeof raw.title !== "string") continue;
        const id = typeof raw.id === "string" && raw.id.trim() ? raw.id.trim().slice(0, 128) : newId("drop");
        const steamUsername = typeof raw.steamUsername === "string" ? raw.steamUsername.trim().slice(0, 200) : typeof raw.accountUsername === "string" ? raw.accountUsername.trim().slice(0, 200) : "";
        const steamPassword = typeof raw.steamPassword === "string" ? raw.steamPassword.slice(0, 500) : typeof raw.accountPassword === "string" ? raw.accountPassword.slice(0, 500) : "";
        const existing = db.drops.find((d) => d.id === id);
        if (existing) {
          if (steamUsername && steamPassword) {
            existing.steamUsername = steamUsername;
            existing.encryptedPassword = encryptCredential(steamPassword);
            importedCredentials += 1;
          }
          if (typeof raw.instructions === "string" && raw.instructions.trim()) {
            existing.instructions = raw.instructions.trim().slice(0, 600);
          }
          continue;
        }
        const games = Array.isArray(raw.games) ? raw.games.map((g) => String(g).trim().slice(0, 80)).filter(Boolean).slice(0, 40) : ["Steam Game"];
        const unlockReq = raw.unlockRequirement === "like" || raw.unlockRequirement === "comment" || raw.unlockRequirement === "vip" ? raw.unlockRequirement : "login";
        db.drops.push({
          id,
          title: raw.title.trim().slice(0, 100) || "Steam Drop",
          description: String(raw.description || "Steam account listing").trim().slice(0, 2e3),
          games: games.length ? games : ["Steam Game"],
          pointsCost: Math.max(0, Math.min(5e3, Math.floor(Number(raw.pointsCost) || 0))),
          unlockRequirement: unlockReq,
          access: raw.access === "vip" ? "vip" : "free",
          status: raw.status === "disabled" ? "disabled" : "active",
          pinned: Boolean(raw.pinned),
          publisherId: String(raw.publisherId || "").slice(0, 128),
          publisherName: String(raw.publisherName || "Member").slice(0, 32),
          publisherLevel: Math.max(1, Math.floor(Number(raw.publisherLevel) || 1)),
          publisherRole: raw.publisherRole === "admin" ? "admin" : raw.publisherRole === "mod" ? "mod" : "user",
          publisherColor: String(raw.publisherColor || "#E2E8F0").slice(0, 32),
          publisherBadge: String(raw.publisherBadge || "").slice(0, 24),
          publisherJoinedAt: typeof raw.publisherJoinedAt === "string" ? raw.publisherJoinedAt : (/* @__PURE__ */ new Date()).toISOString(),
          views: Math.max(0, Math.floor(Number(raw.views) || 0)),
          likes: [],
          reports: [],
          unlockedBy: [],
          steamVerified: Boolean(raw.steamVerified),
          steamId64: String(raw.steamId64 || "").slice(0, 64),
          steamPersonaName: String(raw.steamPersonaName || "").slice(0, 64),
          steamProfileUrl: String(raw.steamProfileUrl || "").slice(0, 300),
          steamAvatarUrl: sanitizeImageUrl(raw.steamAvatarUrl),
          steamPrivacy: raw.steamVerified ? "public" : "login-only",
          vacBanned: Boolean(raw.vacBanned),
          steamUsername,
          encryptedPassword: steamPassword ? encryptCredential(steamPassword) : "",
          instructions: String(raw.instructions || "Switch to Offline Mode after downloading.").slice(0, 600),
          createdAt: typeof raw.createdAt === "string" ? raw.createdAt : (/* @__PURE__ */ new Date()).toISOString()
        });
        importedDrops += 1;
        if (steamUsername && steamPassword) importedCredentials += 1;
      }
    }
    if (Array.isArray(payload.comments)) {
      for (const c of payload.comments) {
        if (!c || typeof c.dropId !== "string" || typeof c.text !== "string") continue;
        const id = typeof c.id === "string" && c.id.trim() ? c.id.trim().slice(0, 128) : newId("c");
        if (!db.comments.some((x) => x.id === id)) {
          db.comments.push({
            id,
            dropId: c.dropId.slice(0, 128),
            uid: String(c.uid || "").slice(0, 128),
            username: String(c.username || "Member").slice(0, 32),
            level: Math.max(1, Math.floor(Number(c.level) || 1)),
            role: c.role === "admin" ? "admin" : c.role === "mod" ? "mod" : "user",
            nameColor: String(c.nameColor || "#E2E8F0").slice(0, 32),
            badge: String(c.badge || "").slice(0, 24),
            text: c.text.slice(0, 1e3),
            parentId: null,
            likes: [],
            createdAt: typeof c.createdAt === "string" ? c.createdAt : (/* @__PURE__ */ new Date()).toISOString()
          });
          importedComments += 1;
        }
      }
    }
    if (Array.isArray(payload.products)) {
      for (const p of payload.products) {
        if (!p || typeof p.id !== "string" || typeof p.title !== "string") continue;
        if (!db.products.some((x) => x.id === p.id)) {
          db.products.push({
            id: p.id,
            title: String(p.title).slice(0, 100),
            category: String(p.category || "Item").slice(0, 60),
            pricePoints: Math.max(0, Math.floor(Number(p.pricePoints) || 0)),
            inStock: Boolean(p.inStock),
            stockCount: Math.max(0, Math.floor(Number(p.stockCount) || 0)),
            rating: Number(p.rating) || 5,
            gradient: String(p.gradient || "from-teal-500/40 via-slate-800 to-indigo-900").slice(0, 120),
            tag: String(p.tag || "ITEM").slice(0, 16),
            description: String(p.description || "").slice(0, 500),
            imageUrl: sanitizeImageUrl(p.imageUrl)
          });
        }
      }
    }
    if (Array.isArray(payload.giveaways)) {
      for (const g of payload.giveaways) {
        if (!g || typeof g.id !== "string" || typeof g.title !== "string") continue;
        if (!db.giveaways.some((x) => x.id === g.id)) {
          db.giveaways.push({
            id: g.id,
            title: String(g.title).slice(0, 120),
            description: String(g.description || "").slice(0, 800),
            prize: String(g.prize || "").slice(0, 80),
            status: g.status === "ended" ? "ended" : "active",
            maxEntries: Math.max(1, Math.floor(Number(g.maxEntries) || 500)),
            entries: [],
            endsAt: String(g.endsAt || "").slice(0, 60),
            taskLabel: String(g.taskLabel || "").slice(0, 180),
            taskUrl: String(g.taskUrl || "https://t.me/omarr_rr1").slice(0, 300),
            secretCodeHash: null,
            requiresCode: false,
            winner: typeof g.winner === "string" ? g.winner.slice(0, 60) : null,
            imageUrl: sanitizeImageUrl(g.imageUrl)
          });
        }
      }
    }
    saveDb(db);
    res.json({
      ok: true,
      importedUsers,
      importedDrops,
      importedCredentials,
      importedComments
    });
  });
  app2.post("/api/premium/buy-with-points", requireAuth, async (req, res) => {
    const authUser = req.authUser;
    const db = getDb();
    const user = db.users.find((u) => u.id === authUser.id);
    if (!user) {
      res.status(404).json({ error: "User not found." });
      return;
    }
    await syncUserFromFirestoreIfPossible(user, req);
    if (user.points < 499) {
      res.status(400).json({ error: "You need 499 pts to buy Premium, or pay directly via Telegram @omarr_rr1." });
      return;
    }
    user.points -= 499;
    user.plan = "premium";
    user.planUntil = new Date(Date.now() + 30 * 864e5).toISOString();
    user.statsUpdatedAt = Date.now();
    const buyerLabel = user.displayName || user.username;
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    db.notifications.unshift({
      id: newId("n"),
      uid: user.id,
      title: "Premium Activated (-499 pts)",
      body: "Your Premium plan is active for 30 days (499 pts).",
      createdAt: nowIso,
      read: false
    });
    db.users.filter((u) => isOwnerUser(u) && u.id !== user.id).forEach((adminUser) => {
      db.notifications.unshift({
        id: newId("n"),
        uid: adminUser.id,
        title: `${buyerLabel} bought Premium (499 pts)`,
        body: `${buyerLabel} upgraded to Premium (30 days) for 499 pts.`,
        createdAt: nowIso,
        read: false
      });
    });
    saveDb(db);
    res.json({ ok: true, user: sanitizeUser(user) });
  });
  app2.get("/api/messages", requireAuth, (req, res) => {
    const authUser = req.authUser;
    const db = getDb();
    const list = db.messages.filter((m) => m.fromUid === authUser.id || m.toUid === authUser.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    db.messages.forEach((m) => {
      if (m.toUid === authUser.id) m.read = true;
    });
    saveDb(db);
    res.json({ messages: list });
  });
  app2.post("/api/messages", requireAuth, (req, res) => {
    const authUser = req.authUser;
    const toUsername = String(req.body?.toUsername || "Omar").trim();
    const text = String(req.body?.text || "").trim();
    if (text.length < 1 || text.length > 800) {
      res.status(400).json({ error: "Message cannot be empty." });
      return;
    }
    const db = getDb();
    const target = db.users.find((u) => u.username.toLowerCase() === toUsername.toLowerCase());
    if (!target) {
      res.status(404).json({ error: "Recipient not found." });
      return;
    }
    const msg = {
      id: newId("m"),
      fromUid: authUser.id,
      fromName: authUser.username,
      toUid: target.id,
      text,
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      read: false
    };
    db.messages.push(msg);
    saveDb(db);
    res.status(201).json({ message: msg });
  });
  app2.get("/api/notifications", requireAuth, (req, res) => {
    const authUser = req.authUser;
    const db = getDb();
    const list = db.notifications.filter((n) => n.uid === authUser.id).slice(0, 30);
    db.notifications.forEach((n) => {
      if (n.uid === authUser.id) n.read = true;
    });
    saveDb(db);
    res.json({ notifications: list });
  });
  app2.get("/api/profile/stats", requireAuth, (req, res) => {
    const authUser = req.authUser;
    const db = getDb();
    const myDrops = db.drops.filter((d) => d.publisherId === authUser.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const uploadsCount = myDrops.length;
    const totalLikes = myDrops.reduce((sum, d) => sum + d.likes.length, 0);
    const totalSales = myDrops.reduce(
      (sum, d) => sum + d.unlockedBy.filter((uid) => uid !== d.publisherId).length,
      0
    );
    const uploads = myDrops.map((d) => {
      const cc = db.comments.filter((c) => c.dropId === d.id).length;
      return formatDropForPublic(d, authUser, cc);
    });
    res.json({ uploadsCount, totalLikes, totalSales, uploads });
  });
  const WHEEL_DAILY_LIMIT = 5;
  const AD_MIN_ELAPSED_MS = 5e3;
  function syncDailyCounters(u) {
    const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
    if (u.spinsDate !== today) {
      u.spinsDate = today;
      u.spinsToday = 0;
    }
    if (u.storeAdsDate !== today) {
      u.storeAdsDate = today;
      u.storeAdsToday = 0;
    }
  }
  app2.get("/api/wheel/status", requireAuth, (req, res) => {
    const authUser = req.authUser;
    const db = getDb();
    const user = db.users.find((u) => u.id === authUser.id);
    if (!user) {
      res.status(404).json({ error: "User not found." });
      return;
    }
    syncDailyCounters(user);
    saveDb(db);
    res.json({
      spinsUsedToday: user.spinsToday ?? 0,
      spinsLimit: WHEEL_DAILY_LIMIT,
      spinsRemaining: Math.max(0, WHEEL_DAILY_LIMIT - (user.spinsToday ?? 0)),
      storeAdsToday: user.storeAdsToday ?? 0,
      storeAdsLimit: null,
      storeAdsRemaining: null
    });
  });
  app2.post("/api/ads/session", requireAuth, (req, res) => {
    const authUser = req.authUser;
    const purpose = req.body?.purpose === "wheel" ? "wheel" : req.body?.purpose === "store" ? "store" : null;
    if (!purpose) {
      res.status(400).json({ error: "Invalid ad session purpose." });
      return;
    }
    const db = getDb();
    const user = db.users.find((u) => u.id === authUser.id);
    if (!user) {
      res.status(404).json({ error: "User not found." });
      return;
    }
    syncDailyCounters(user);
    if (purpose === "wheel" && (user.spinsToday ?? 0) >= WHEEL_DAILY_LIMIT) {
      res.status(429).json({ error: `Daily limit reached (${WHEEL_DAILY_LIMIT}/${WHEEL_DAILY_LIMIT} spins today). Come back tomorrow!` });
      return;
    }
    const session = {
      id: newId("ad"),
      uid: user.id,
      purpose,
      startedAt: Date.now(),
      consumed: false
    };
    db.adSessions.push(session);
    if (db.adSessions.length > 500) {
      db.adSessions = db.adSessions.slice(-500);
    }
    saveDb(db);
    const adToken = signAdSessionToken({
      id: session.id,
      uid: user.id,
      purpose,
      startedAt: session.startedAt
    });
    res.json({ sessionId: session.id, adToken, purpose });
  });
  function resolveAndConsumeAdSession(db, user, purpose, sessionId, adTokenRaw, req) {
    const existing = db.adSessions.find(
      (s) => s.id === sessionId && s.uid === user.id && s.purpose === purpose
    );
    if (existing) {
      if (existing.consumed) {
        return { ok: false, error: "Rewarded ad session has already been claimed." };
      }
      const elapsedMs = Date.now() - existing.startedAt;
      if (elapsedMs < AD_MIN_ELAPSED_MS) {
        return {
          ok: false,
          error: `Please stay on the ad for 5 seconds (${Math.ceil((AD_MIN_ELAPSED_MS - elapsedMs) / 1e3)}s left).`
        };
      }
      existing.consumed = true;
      user.lastAdClaimAt = Date.now();
      return { ok: true };
    }
    const tokenPayload = verifyAdSessionToken(adTokenRaw);
    if (tokenPayload && tokenPayload.id === sessionId && tokenPayload.uid === user.id && tokenPayload.purpose === purpose) {
      const elapsedMs = Date.now() - tokenPayload.startedAt;
      if (elapsedMs < AD_MIN_ELAPSED_MS) {
        return {
          ok: false,
          error: `Please stay on the ad for 5 seconds (${Math.ceil((AD_MIN_ELAPSED_MS - elapsedMs) / 1e3)}s left).`
        };
      }
      db.adSessions.push({
        id: sessionId,
        uid: user.id,
        purpose,
        startedAt: tokenPayload.startedAt,
        consumed: true
      });
      user.lastAdClaimAt = Date.now();
      return { ok: true };
    }
    const hasFirebaseProof = Boolean(extractFirebaseHeaderToken(req));
    if (IS_SERVERLESS && hasFirebaseProof && /^ad-[a-f0-9]{12}$/i.test(sessionId)) {
      const sinceLastClaim = Date.now() - (user.lastAdClaimAt || 0);
      if (sinceLastClaim < AD_MIN_ELAPSED_MS) {
        return {
          ok: false,
          error: `Please wait ${Math.ceil((AD_MIN_ELAPSED_MS - sinceLastClaim) / 1e3)}s before claiming another ad reward.`
        };
      }
      db.adSessions.push({
        id: sessionId,
        uid: user.id,
        purpose,
        startedAt: Date.now() - AD_MIN_ELAPSED_MS,
        consumed: true
      });
      if (db.adSessions.length > 500) {
        db.adSessions = db.adSessions.slice(-500);
      }
      user.lastAdClaimAt = Date.now();
      return { ok: true };
    }
    return { ok: false, error: "Invalid or already claimed rewarded ad session." };
  }
  app2.post("/api/wheel/spin", requireAuth, async (req, res) => {
    const authUser = req.authUser;
    const sessionId = String(req.body?.sessionId || "");
    const adToken = String(req.body?.adToken || "");
    const adGranted = req.body?.adGranted === true;
    if (!adGranted) {
      res.status(400).json({ error: "Please complete the 5-second ad view before spinning." });
      return;
    }
    const db = getDb();
    const user = db.users.find((u) => u.id === authUser.id);
    if (!user) {
      res.status(404).json({ error: "User not found." });
      return;
    }
    await syncUserFromFirestoreIfPossible(user, req);
    syncDailyCounters(user);
    if ((user.spinsToday ?? 0) >= WHEEL_DAILY_LIMIT) {
      res.status(429).json({ error: `Daily limit reached (${WHEEL_DAILY_LIMIT}/${WHEEL_DAILY_LIMIT} spins).` });
      return;
    }
    const check = resolveAndConsumeAdSession(db, user, "wheel", sessionId, adToken, req);
    if (!check.ok) {
      res.status(400).json({ error: check.error });
      return;
    }
    user.spinsToday = (user.spinsToday ?? 0) + 1;
    const roll = crypto4.randomInt(100);
    let prize = 1;
    if (roll < 80) prize = 1;
    else if (roll < 92) prize = 2;
    else if (roll < 97) prize = 3;
    else prize = 4;
    user.points += prize;
    user.xp += 5;
    user.statsUpdatedAt = Date.now();
    db.notifications.unshift({
      id: newId("n"),
      uid: user.id,
      title: `Lucky Wheel: +${prize} pt${prize > 1 ? "s" : ""}!`,
      body: `Spin ${user.spinsToday}/${WHEEL_DAILY_LIMIT} today awarded ${prize} point${prize > 1 ? "s" : ""} and +5 XP.`,
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      read: false
    });
    saveDb(db);
    res.json({
      prize,
      spinsUsedToday: user.spinsToday,
      spinsLimit: WHEEL_DAILY_LIMIT,
      spinsRemaining: Math.max(0, WHEEL_DAILY_LIMIT - user.spinsToday),
      user: sanitizeUser(user)
    });
  });
  app2.post("/api/store/claim-ad-reward", requireAuth, async (req, res) => {
    const authUser = req.authUser;
    const sessionId = String(req.body?.sessionId || "");
    const adToken = String(req.body?.adToken || "");
    const adGranted = req.body?.adGranted === true;
    if (!adGranted) {
      res.status(400).json({ error: "Ad reward was not completed yet." });
      return;
    }
    const db = getDb();
    const user = db.users.find((u) => u.id === authUser.id);
    if (!user) {
      res.status(404).json({ error: "User not found." });
      return;
    }
    await syncUserFromFirestoreIfPossible(user, req);
    syncDailyCounters(user);
    const check = resolveAndConsumeAdSession(db, user, "store", sessionId, adToken, req);
    if (!check.ok) {
      res.status(400).json({ error: check.error });
      return;
    }
    user.storeAdsToday = (user.storeAdsToday ?? 0) + 1;
    const rewardPts = 1;
    user.points += rewardPts;
    user.xp += 5;
    user.statsUpdatedAt = Date.now();
    db.notifications.unshift({
      id: newId("n"),
      uid: user.id,
      title: `+${rewardPts} pt Earned!`,
      body: `Rewarded ad completed (#${user.storeAdsToday} today).`,
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      read: false
    });
    saveDb(db);
    res.json({
      rewardPts,
      storeAdsToday: user.storeAdsToday,
      storeAdsLimit: null,
      storeAdsRemaining: null,
      user: sanitizeUser(user)
    });
  });
  function getClientFingerprintHash(req) {
    const fwd = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
    const ip = fwd || req.socket.remoteAddress || "unknown-ip";
    const ua = String(req.headers["user-agent"] || "unknown-ua").slice(0, 200);
    return hashReferralValue(`${ip}|${ua}`);
  }
  function ensurePayoutsForInviter(db, inviterUid) {
    const inviter = db.users.find((u) => u.id === inviterUid);
    const qualifiedCount = db.referrals.filter(
      (r) => r.inviterUid === inviterUid && r.status === "qualified"
    ).length;
    const totalCyclesEarned = Math.floor(qualifiedCount / REFERRALS_PER_PAYOUT);
    const created = [];
    for (let cycle = 1; cycle <= totalCyclesEarned; cycle += 1) {
      const payoutId = `payout_${inviterUid}_c${cycle}`;
      if (db.referralPayouts.some((p) => p.id === payoutId)) continue;
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const inviterName = inviter ? inviter.displayName || inviter.username : "Member";
      const payout = {
        id: payoutId,
        inviterUid,
        inviterName,
        inviterEmail: inviter?.email || "",
        cycleNumber: cycle,
        amountUsd: REFERRAL_PAYOUT_USD,
        qualifiedCount: REFERRALS_PER_PAYOUT,
        status: "pending",
        payoutMethod: inviter?.referralPayoutMethod || "",
        rejectReason: null,
        createdAt: now,
        reviewedAt: null,
        reviewedBy: null
      };
      db.referralPayouts.unshift(payout);
      created.push(payout);
      db.notifications.unshift({
        id: newId("n"),
        uid: inviterUid,
        title: `Milestone Reached: $${REFERRAL_PAYOUT_USD}.00 Pending!`,
        body: `You reached ${REFERRALS_PER_PAYOUT} qualified referrals (Cycle #${cycle}). $${REFERRAL_PAYOUT_USD}.00 was added as pending payout for admin review, and your counter has reset!`,
        createdAt: now,
        read: false
      });
    }
    return { created };
  }
  function computeInviterReferralLedger(db, inviterUid) {
    const records = db.referrals.filter((r) => r.inviterUid === inviterUid);
    const totalQualified = records.filter((r) => r.status === "qualified").length;
    const pendingReturnCount = records.filter(
      (r) => !r.status || r.status === "pending_return"
    ).length;
    const rejectedCount = records.filter((r) => r.status === "rejected").length;
    const payouts = db.referralPayouts.filter((p) => p.inviterUid === inviterUid).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    const cyclesCompleted = Math.max(
      Math.floor(totalQualified / REFERRALS_PER_PAYOUT),
      payouts.length
    );
    const qualifiedInCycle = totalQualified % REFERRALS_PER_PAYOUT;
    const pendingBalanceUsd = payouts.filter((p) => p.status === "pending").reduce((sum, p) => sum + p.amountUsd, 0);
    const paidBalanceUsd = payouts.filter((p) => p.status === "paid").reduce((sum, p) => sum + p.amountUsd, 0);
    return {
      records,
      payouts,
      totalQualified,
      pendingReturnCount,
      rejectedCount,
      cyclesCompleted,
      qualifiedInCycle,
      pendingBalanceUsd: Number(pendingBalanceUsd.toFixed(2)),
      paidBalanceUsd: Number(paidBalanceUsd.toFixed(2))
    };
  }
  function applyReferralIfEligible(db, invitee, rawCode, clientDeviceHash = "") {
    const normalized = String(rawCode || "").trim().toUpperCase().slice(0, 32);
    if (!normalized || normalized.length < 3) {
      return { applied: false, reason: "empty" };
    }
    if (invitee.referredBy || db.referrals.some((r) => r.inviteeUid === invitee.id)) {
      return { applied: false, reason: "already_referred" };
    }
    const inviter = db.users.find(
      (u) => !u.isSeededLeader && !u.disabled && ((u.referralCode || generateReferralCode(u.id)).toUpperCase() === normalized || u.username.toUpperCase() === normalized)
    );
    if (!inviter) {
      return { applied: false, reason: "invalid_code" };
    }
    if (inviter.id === invitee.id || canonicalizeEmail(inviter.email) === canonicalizeEmail(invitee.email)) {
      return { applied: false, reason: "self_referral" };
    }
    if (inviter.referredBy === invitee.id) {
      return { applied: false, reason: "circular" };
    }
    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const signupDayUtc = getUtcDayKey(nowMs);
    const emailHash = hashReferralValue(canonicalizeEmail(invitee.email));
    const deviceHash = clientDeviceHash || "";
    const duplicateEmail = db.referrals.some(
      (r) => r.emailHash && r.emailHash === emailHash
    );
    const weekAgoMs = nowMs - 7 * 864e5;
    const sameDeviceCount = deviceHash ? db.referrals.filter(
      (r) => r.inviterUid === inviter.id && r.deviceHash === deviceHash && Date.parse(r.createdAt) >= weekAgoMs
    ).length : 0;
    let status = "pending_return";
    let rejectReason = null;
    if (duplicateEmail) {
      status = "rejected";
      rejectReason = "duplicate_email";
    } else if (sameDeviceCount >= 2) {
      status = "rejected";
      rejectReason = "duplicate_device";
    }
    const inviterCode = inviter.referralCode || generateReferralCode(inviter.id);
    inviter.referralCode = inviterCode;
    invitee.referredBy = inviter.id;
    if (status !== "rejected") {
      inviter.points += REFERRAL_INVITER_REWARD_PTS;
      inviter.xp += REFERRAL_INVITER_REWARD_XP;
      inviter.referralsCount = (inviter.referralsCount ?? 0) + 1;
      inviter.referralPointsEarned = (inviter.referralPointsEarned ?? 0) + REFERRAL_INVITER_REWARD_PTS;
      invitee.points += REFERRAL_INVITEE_REWARD_PTS;
      invitee.xp += REFERRAL_INVITEE_REWARD_XP;
    }
    const inviterName = inviter.displayName || inviter.username;
    const inviteeName = invitee.displayName || invitee.username;
    db.referrals.unshift({
      id: newId("ref"),
      inviterUid: inviter.id,
      inviterName,
      inviteeUid: invitee.id,
      inviteeName,
      referralCode: inviterCode,
      inviterRewardPts: status === "rejected" ? 0 : REFERRAL_INVITER_REWARD_PTS,
      inviteeRewardPts: status === "rejected" ? 0 : REFERRAL_INVITEE_REWARD_PTS,
      status,
      signupDayUtc,
      qualifiedDayUtc: null,
      qualifiedAt: null,
      emailHash,
      deviceHash,
      rejectReason,
      createdAt: now
    });
    if (status !== "rejected") {
      db.notifications.unshift({
        id: newId("n"),
        uid: inviter.id,
        title: `New Referral Joined (+${REFERRAL_INVITER_REWARD_PTS} pts)!`,
        body: `${inviteeName} joined using your link! They will count toward your 1,000 ($5) goal once they return on another day.`,
        createdAt: now,
        read: false
      });
      db.notifications.unshift({
        id: newId("n"),
        uid: invitee.id,
        title: `Welcome Bonus: +${REFERRAL_INVITEE_REWARD_PTS} pts!`,
        body: `You joined with ${inviterName}'s invite code and earned +${REFERRAL_INVITEE_REWARD_PTS} pts and +${REFERRAL_INVITEE_REWARD_XP} XP!`,
        createdAt: now,
        read: false
      });
    }
    return {
      applied: true,
      inviterUid: inviter.id,
      inviterName,
      referralCode: inviterCode,
      status,
      signupDayUtc,
      emailHash,
      deviceHash,
      rejectReason
    };
  }
  app2.post("/api/referrals/check-return", requireAuth, async (req, res) => {
    const authUser = req.authUser;
    const db = getDb();
    const user = db.users.find((u) => u.id === authUser.id);
    if (!user) {
      res.status(404).json({ error: "User not found." });
      return;
    }
    const nowMs = Date.now();
    const todayUtc = getUtcDayKey(nowMs);
    const currentDeviceHash = getClientFingerprintHash(req);
    let record = db.referrals.find((r) => r.inviteeUid === user.id);
    if (!record && typeof req.body?.firestoreReferral?.inviterUid === "string") {
      const fbToken = extractFirebaseHeaderToken(req);
      const verified = fbToken ? await verifyFirebaseIdToken(fbToken).catch(() => null) : null;
      if (verified && verified.uid === user.id && verified.emailVerified) {
        const cfg = getFirebaseAppletConfig();
        const projectId = cfg.projectId;
        const dbId = cfg.firestoreDatabaseId || "(default)";
        if (projectId) {
          const fsUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents/referrals/${encodeURIComponent(user.id)}`;
          try {
            const fsRes = await fetch(fsUrl, {
              headers: { Authorization: `Bearer ${fbToken}` },
              signal: AbortSignal.timeout(7e3)
            });
            if (fsRes.ok) {
              const docBody = await fsRes.json();
              const fields = docBody.fields;
              const inviterUid = fields ? fsStr(fields, "inviterUid") : "";
              if (fields && inviterUid && inviterUid !== user.id) {
                const createdAtIso = typeof fields.createdAt?.timestampValue === "string" && fields.createdAt.timestampValue || docBody.createTime || (/* @__PURE__ */ new Date()).toISOString();
                const fsStatus = fsStr(fields, "status");
                const hydrated = {
                  id: `fs-${user.id}`,
                  inviterUid,
                  inviterName: "",
                  inviteeUid: user.id,
                  inviteeName: fsStr(fields, "inviteeName") || user.displayName || user.username,
                  referralCode: fsStr(fields, "referralCode") || "",
                  inviterRewardPts: fsNum(fields, "inviterRewardPts") ?? REFERRAL_INVITER_REWARD_PTS,
                  inviteeRewardPts: fsNum(fields, "inviteeRewardPts") ?? REFERRAL_INVITEE_REWARD_PTS,
                  status: fsStatus === "qualified" || fsStatus === "rejected" ? fsStatus : "pending_return",
                  signupDayUtc: fsStr(fields, "signupDayUtc") || getUtcDayKey(Date.parse(createdAtIso)),
                  qualifiedDayUtc: fsStr(fields, "qualifiedDayUtc") || null,
                  qualifiedAt: typeof fields.qualifiedAt?.timestampValue === "string" ? fields.qualifiedAt.timestampValue : null,
                  emailHash: fsStr(fields, "emailHash") || hashReferralValue(canonicalizeEmail(user.email)),
                  deviceHash: fsStr(fields, "deviceHash") || currentDeviceHash,
                  rejectReason: fsStr(fields, "rejectReason") || null,
                  createdAt: createdAtIso
                };
                db.referrals.unshift(hydrated);
                record = hydrated;
                saveDb(db);
              }
            }
          } catch {
          }
        }
      }
    }
    if (!record) {
      res.json({ qualified: false, reason: "no_referral" });
      return;
    }
    if (record.status === "qualified") {
      res.json({ qualified: false, alreadyQualified: true, record });
      return;
    }
    if (record.status === "rejected") {
      res.json({ qualified: false, reason: "rejected", rejectReason: record.rejectReason });
      return;
    }
    const createdMs = Date.parse(record.createdAt);
    const signupDay = record.signupDayUtc || getUtcDayKey(Number.isFinite(createdMs) ? createdMs : nowMs);
    const elapsedMs = nowMs - (Number.isFinite(createdMs) ? createdMs : nowMs);
    if (todayUtc <= signupDay || elapsedMs < REFERRAL_MIN_RETURN_DELAY_MS) {
      res.json({
        qualified: false,
        reason: "waiting_next_day",
        signupDayUtc: signupDay,
        todayUtc,
        hoursRemaining: Math.max(1, Math.ceil((REFERRAL_MIN_RETURN_DELAY_MS - elapsedMs) / 36e5))
      });
      return;
    }
    if (record.emailHash) {
      const otherWithEmail = db.referrals.some(
        (r) => r.inviteeUid !== user.id && r.status === "qualified" && r.emailHash === record.emailHash
      );
      if (otherWithEmail) {
        record.status = "rejected";
        record.rejectReason = "duplicate_email";
        saveDb(db);
        res.json({ qualified: false, reason: "rejected", rejectReason: "duplicate_email" });
        return;
      }
    }
    record.status = "qualified";
    record.qualifiedDayUtc = todayUtc;
    record.qualifiedAt = new Date(nowMs).toISOString();
    const { created: newPayouts } = ensurePayoutsForInviter(db, record.inviterUid);
    const inviterLedger = computeInviterReferralLedger(db, record.inviterUid);
    db.notifications.unshift({
      id: newId("n"),
      uid: record.inviterUid,
      title: "Referral Qualified! (+1)",
      body: `${record.inviteeName} returned on another day! Progress: ${inviterLedger.qualifiedInCycle} / ${REFERRALS_PER_PAYOUT}.`,
      createdAt: record.qualifiedAt,
      read: false
    });
    saveDb(db);
    res.json({
      qualified: true,
      inviterUid: record.inviterUid,
      qualifiedAt: record.qualifiedAt,
      qualifiedDayUtc: todayUtc,
      qualifiedInCycle: inviterLedger.qualifiedInCycle,
      newPayouts
    });
  });
  app2.get("/api/referrals/status", requireAuth, (req, res) => {
    const authUser = req.authUser;
    const db = getDb();
    const user = db.users.find((u) => u.id === authUser.id);
    if (!user) {
      res.status(404).json({ error: "User not found." });
      return;
    }
    if (!user.referralCode) {
      user.referralCode = generateReferralCode(user.id);
      saveDb(db);
    }
    ensurePayoutsForInviter(db, user.id);
    const ledger = computeInviterReferralLedger(db, user.id);
    const referralCode = user.referralCode;
    const origin = getPublicOrigin(req);
    const shareUrl = `${origin}/?ref=${encodeURIComponent(referralCode)}`;
    const recentReferrals = ledger.records.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, 50).map((r) => ({
      id: r.id,
      inviterUid: r.inviterUid,
      inviteeName: r.inviteeName,
      rewardPts: r.inviterRewardPts,
      status: r.status || "pending_return",
      signupDayUtc: r.signupDayUtc || getUtcDayKey(Date.parse(r.createdAt)),
      qualifiedDayUtc: r.qualifiedDayUtc || null,
      qualifiedAt: r.qualifiedAt || null,
      rejectReason: r.rejectReason || null,
      createdAt: r.createdAt
    }));
    const totalReferrals = Math.max(user.referralsCount ?? 0, ledger.records.length);
    const totalEarnedPts = Math.max(
      user.referralPointsEarned ?? 0,
      ledger.records.reduce((sum, r) => sum + r.inviterRewardPts, 0)
    );
    const inviterDoc = user.referredBy ? db.users.find((u) => u.id === user.referredBy) : null;
    const accountAgeMs = Date.now() - new Date(user.createdAt).getTime();
    const canClaimCode = !user.referredBy && accountAgeMs <= 7 * 864e5;
    res.json({
      referralCode,
      shareUrl,
      referralsCount: totalReferrals,
      referralPointsEarned: totalEarnedPts,
      inviterRewardPts: REFERRAL_INVITER_REWARD_PTS,
      inviterRewardXp: REFERRAL_INVITER_REWARD_XP,
      inviteeRewardPts: REFERRAL_INVITEE_REWARD_PTS,
      inviteeRewardXp: REFERRAL_INVITEE_REWARD_XP,
      referredByName: inviterDoc ? inviterDoc.displayName || inviterDoc.username : null,
      canClaimCode,
      // $5 / 1000 qualified referrals program
      targetCount: REFERRALS_PER_PAYOUT,
      rewardUsd: REFERRAL_PAYOUT_USD,
      qualifiedInCycle: ledger.qualifiedInCycle,
      pendingReturnCount: ledger.pendingReturnCount,
      rejectedCount: ledger.rejectedCount,
      totalQualified: ledger.totalQualified,
      cyclesCompleted: ledger.cyclesCompleted,
      pendingBalanceUsd: ledger.pendingBalanceUsd,
      paidBalanceUsd: ledger.paidBalanceUsd,
      payoutMethod: user.referralPayoutMethod || "",
      recentReferrals,
      payouts: ledger.payouts,
      user: sanitizeUser(user)
    });
  });
  app2.post("/api/referrals/payout-method", requireAuth, (req, res) => {
    const authUser = req.authUser;
    const raw = String(req.body?.payoutMethod || "").trim().slice(0, 160);
    const db = getDb();
    const user = db.users.find((u) => u.id === authUser.id);
    if (!user) {
      res.status(404).json({ error: "User not found." });
      return;
    }
    user.referralPayoutMethod = raw;
    for (const p of db.referralPayouts) {
      if (p.inviterUid === user.id && p.status === "pending") {
        p.payoutMethod = raw;
      }
    }
    saveDb(db);
    res.json({ ok: true, payoutMethod: raw });
  });
  app2.post("/api/referrals/claim", requireAuth, async (req, res) => {
    const authUser = req.authUser;
    const rawCode = String(req.body?.code || "").trim();
    if (!rawCode || rawCode.length < 3) {
      res.status(400).json({ error: "Please enter a valid referral code." });
      return;
    }
    const db = getDb();
    const user = db.users.find((u) => u.id === authUser.id);
    if (!user) {
      res.status(404).json({ error: "User not found." });
      return;
    }
    await syncUserFromFirestoreIfPossible(user, req);
    if (user.referredBy) {
      res.status(409).json({ error: "You have already claimed a referral reward." });
      return;
    }
    const accountAgeMs = Date.now() - new Date(user.createdAt).getTime();
    if (accountAgeMs > 7 * 864e5) {
      res.status(403).json({ error: "Referral codes can only be claimed within 7 days of joining." });
      return;
    }
    const result = applyReferralIfEligible(db, user, rawCode, getClientFingerprintHash(req));
    if (!result.applied) {
      const msgMap = {
        empty: { status: 400, msg: "Please enter a valid referral code." },
        already_referred: { status: 409, msg: "You have already claimed a referral reward." },
        invalid_code: { status: 404, msg: "Referral code not found." },
        self_referral: { status: 400, msg: "You cannot use your own referral code." },
        circular: { status: 400, msg: "Cannot mutually refer the user who invited you." }
      };
      const info = msgMap[result.reason] || { status: 400, msg: "Could not apply referral code." };
      res.status(info.status).json({ error: info.msg });
      return;
    }
    user.statsUpdatedAt = Date.now();
    saveDb(db);
    res.json({
      ok: true,
      inviterUid: result.inviterUid,
      inviterName: result.inviterName,
      referralCode: result.referralCode,
      status: result.status,
      signupDayUtc: result.signupDayUtc,
      emailHash: result.emailHash,
      deviceHash: result.deviceHash,
      rejectReason: result.rejectReason,
      ptsEarned: result.status === "rejected" ? 0 : REFERRAL_INVITEE_REWARD_PTS,
      xpEarned: result.status === "rejected" ? 0 : REFERRAL_INVITEE_REWARD_XP,
      user: sanitizeUser(user)
    });
  });
  app2.get("/api/admin/referrals", requireOwner, (_req, res) => {
    const db = getDb();
    const payouts = [...db.referralPayouts].sort((a, b) => {
      if (a.status === "pending" && b.status !== "pending") return -1;
      if (a.status !== "pending" && b.status === "pending") return 1;
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    });
    const referrals = [...db.referrals].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, 200).map((r) => ({
      id: r.id,
      inviterUid: r.inviterUid,
      inviterName: r.inviterName,
      inviteeUid: r.inviteeUid,
      inviteeName: r.inviteeName,
      rewardPts: r.inviterRewardPts,
      status: r.status || "pending_return",
      signupDayUtc: r.signupDayUtc || getUtcDayKey(Date.parse(r.createdAt)),
      qualifiedDayUtc: r.qualifiedDayUtc || null,
      qualifiedAt: r.qualifiedAt || null,
      rejectReason: r.rejectReason || null,
      createdAt: r.createdAt
    }));
    const pendingPayouts = payouts.filter((p) => p.status === "pending");
    const paidPayouts = payouts.filter((p) => p.status === "paid");
    res.json({
      payouts,
      referrals,
      summary: {
        totalReferrals: db.referrals.length,
        pendingReturnCount: db.referrals.filter((r) => !r.status || r.status === "pending_return").length,
        qualifiedCount: db.referrals.filter((r) => r.status === "qualified").length,
        rejectedCount: db.referrals.filter((r) => r.status === "rejected").length,
        pendingPayoutsCount: pendingPayouts.length,
        pendingBalanceUsd: Number(pendingPayouts.reduce((s, p) => s + p.amountUsd, 0).toFixed(2)),
        paidBalanceUsd: Number(paidPayouts.reduce((s, p) => s + p.amountUsd, 0).toFixed(2))
      }
    });
  });
  app2.post("/api/admin/referrals/payouts/:id/review", requireOwner, (req, res) => {
    const authUser = req.authUser;
    const payoutId = String(req.params.id || "").trim();
    const action = req.body?.action === "paid" ? "paid" : req.body?.action === "rejected" ? "rejected" : "";
    const reason = String(req.body?.reason || "").trim().slice(0, 240);
    if (!action) {
      res.status(400).json({ error: "Invalid review action." });
      return;
    }
    const db = getDb();
    const payout = db.referralPayouts.find((p) => p.id === payoutId);
    if (!payout) {
      res.status(404).json({ error: "Payout request not found." });
      return;
    }
    if (payout.status !== "pending") {
      res.status(409).json({ error: "Payout request has already been reviewed." });
      return;
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    payout.status = action;
    payout.reviewedAt = now;
    payout.reviewedBy = authUser.email;
    payout.rejectReason = action === "rejected" ? reason || "Failed review" : null;
    db.notifications.unshift({
      id: newId("n"),
      uid: payout.inviterUid,
      title: action === "paid" ? `Referral Payout Sent ($${payout.amountUsd.toFixed(2)})!` : "Referral Payout Rejected",
      body: action === "paid" ? `Your Cycle #${payout.cycleNumber} payout of $${payout.amountUsd.toFixed(2)} has been approved and paid!` : `Your Cycle #${payout.cycleNumber} payout of $${payout.amountUsd.toFixed(2)} was rejected.${reason ? ` Reason: ${reason}` : ""}`,
      createdAt: now,
      read: false
    });
    saveDb(db);
    res.json({ ok: true, payout });
  });
  return app2;
}
async function startServer() {
  const app2 = buildApp();
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app2.use(vite.middlewares);
  } else {
    const distDir = path3.resolve(process.cwd(), "dist");
    if (fs3.existsSync(distDir)) {
      app2.use(express.static(distDir));
      app2.get("*", (_req, res) => {
        res.sendFile(path3.join(distDir, "index.html"));
      });
    }
  }
  app2.listen(PORT, "0.0.0.0", () => {
    console.log(`Steam Family server running on http://0.0.0.0:${PORT}`);
  });
}
var entryFile = process.argv[1] ? path3.resolve(process.argv[1]) : "";
var isDirectServerRun = !process.env.VERCEL && !process.env.AWS_LAMBDA_FUNCTION_NAME && /(?:^|[\\/])server\.(?:ts|js|mjs)$/.test(entryFile);
if (isDirectServerRun) {
  startServer().catch((err) => {
    console.error("Failed to start Steam Family server:", err);
    process.exit(1);
  });
}

// server/vercelEntry.ts
var app = buildApp();
var vercelEntry_default = app;
export {
  vercelEntry_default as default
};
