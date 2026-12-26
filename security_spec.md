# SteamDrop Firestore Security Spec (Phase 0 TDD)

## 1. Data Invariants

1. **Identity Integrity**: Every document in `/users/{uid}`, `/publicProfiles/{uid}`, and `/usernames/{usernameLower}` must carry a `uid` strictly matching `request.auth.uid` on create and remaining immutable on update.
2. **Privilege Isolation**: Users may NEVER create or update their own `role` (must be `'user'` on create), `plan` (must be `'free'` on create), `planUntil` (`null`), `points` (`0`), `xp` (`1`), `level` (`1`), or `disabled` (`false`).
3. **Admin Verification**: Admin privileges require either `exists(/databases/$(database)/documents/admins/$(request.auth.uid))` OR `request.auth.token.email_verified == true && request.auth.token.email in ['omar56417943@gmail.com', 'mouhebmouheb121@gmail.com']`. Unverified emails matching an admin address are strictly denied.
4. **PII Isolation**: `/users/{uid}` (which contains `email`) allows `get` only to `isOwner(uid) || isAdmin()`, and forbids `list` for non-admins. `/publicProfiles/{uid}` contains strictly NO email or PII.
5. **Username Index Protection**: `/usernames/{usernameLower}` strictly forbids `list` queries (`allow list: if false;`) to prevent account enumeration, forbids overwriting an existing username owned by someone else, and enforces `isValidUsernameId(usernameLower)` + `email == request.auth.token.email` on create.
6. **Strict Keys & Types**: Every `create` verifies `keys().hasAll(...)` and `keys().hasOnly(...)` with strict string `.size()` bounds, regex guards on IDs/usernames, and exact server timestamp checks (`createdAt == request.time`, `updatedAt == request.time`).
7. **Action-Based Updates**: Every `allow update` calls `isValid[Entity](incoming())` first and explicitly allowlists changeable keys via `incoming().diff(existing()).affectedKeys().hasOnly(...)`.
8. **Unlock-Gated Secret Access**: `/dropSecrets/{dropId}` strictly forbids `list` queries (`allow list: if false;`) and allows `get` ONLY to the verified publisher, verified owner admin, or a verified buyer possessing a validated unlock receipt at `/users/{uid}/unlocks/{dropId}` (whose creation enforces VIP/like requirements and atomic point deduction).
9. **Verified Notification & Store Order Integrity**: `/users/{uid}/notifications/{notifId}` only allows read/update/delete by the recipient owner or verified admin; cross-user `drop_sale` notifications require an actual unlock receipt and matching drop `publisherId`, and `referral` notifications require an actual `/referrals/{inviteeUid}` doc. `/storeOrders/{orderId}` is readable only by the buyer or verified admin, and creation requires matching buyer UID and existing store product (or valid 499-pt Premium upgrade).
10. **Verified One-Time Seller Payout Ledger**: `/salePayouts/{payoutId}` enforces deterministic IDs (`sale_{dropId}_{buyerUid}`) so each buyer can create at most one payout per paid drop. Creation requires a verified unlock receipt (`existsAfter`), `sellerUid != buyerUid`, matching `drops/{dropId}.publisherId`, and `pointsAmount == drops/{dropId}.pointsCost > 0`. Only the seller or a verified admin can claim a payout once (`claimed: false -> true` with immutable fields and `claimedAt == request.time`).
11. **Hashed Duplicate Account Guard**: `/steamAccountKeys/{keyHash}` stores only the 64-char hex SHA-256 hash of a normalized Steam username (zero plaintext credentials), forbids `list` queries (`allow list: if false;`), forbids updates, enforces create-only when `!exists(...)` alongside a real `drops/{dropId}` doc (`existsAfter`), and allows deletion only by verified admins.
12. **Admin-Only Promo Config & Member Activity Tracking**: `/config/app` promo/Site News fields (`promoEnabled`, `promoShowPopup`, `promoTitle`, `promoAuthor`, `promoPoints`, `promoUrl`, `promoCode`, `promoTelegram`, `promoBody`) are strictly admin-writable and bounded in size. `users/{uid}.lastLoginAt` is only writable by the verified owner (or admin) and readable only by the owner or verified admin.

## 2. The "Dirty Dozen" Attack Payloads

1. **Self-Admin Escalation on Create**: Create `/users/{uid}` with `role: "admin"` → `PERMISSION_DENIED`.
2. **Self-Pro Plan Escalation on Create**: Create `/users/{uid}` with `plan: "pro", points: 99999` → `PERMISSION_DENIED`.
3. **Shadow Field Injection**: Create `/users/{uid}` with extra field `isVerified: true` → `PERMISSION_DENIED`.
4. **Cross-User Profile Read (PII Leak)**: User B calls `get(/users/userA)` → `PERMISSION_DENIED`.
5. **Blanket User List Scrape**: User A calls `list(/users)` → `PERMISSION_DENIED`.
6. **Username Enumeration Scrape**: Unauthenticated or User A calls `list(/usernames)` → `PERMISSION_DENIED`.
7. **Username Hijack**: User B calls `create(/usernames/omarr)` when `/usernames/omarr` already exists (or with User A's email) → `PERMISSION_DENIED`.
8. **Spoofed Admin Email (Unverified)**: Attacker with `email: "omar56417943@gmail.com", email_verified: false` tries to list `/users` or read `/reports` → `PERMISSION_DENIED`.
9. **ID Poisoning**: Create `/users/a...<200 chars>` or `/usernames/bad space!` → `PERMISSION_DENIED`.
10. **Value Poisoning on Update**: User A updates `/users/userA` setting `bio` to a 5,000-character string or `points: 5000` → `PERMISSION_DENIED`.
11. **Timestamp Forgery**: Create `/users/{uid}` with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time` → `PERMISSION_DENIED`.
12. **Unauthorized Secret Read / Bypass**: Non-unlocked user calls `get(/dropSecrets/drop-1)` or lists `/dropSecrets` → `PERMISSION_DENIED`.
