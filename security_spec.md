# Akari Security Specification (Phase 0)

## 1. Data Invariants
1. **User Profile Isolation**: Users can only read, create, update, or delete their own `/users/{userId}` document and subcollections (`watchlist`, `customLists`, `progress`, `reminders`). Email PII is never exposed to other users.
2. **Verified Identity & Anti-Spoofing**: All writes require `request.auth != null` and `request.auth.token.email_verified == true`. Every document's `uid` / `userId` / `authorId` must equal `request.auth.uid`, and immutable fields (`createdAt`, `uid`, `userId`, `authorId`, `animeId`, `episodeId`) cannot be altered on update.
3. **Strict Schema & Bounds**: Every string field enforces `.size()` bounds matching `firebase-blueprint.json`. Extra shadow fields are blocked via `.keys().hasAll(...) && .keys().hasOnly(...)` on create and `.affectedKeys().hasOnly(...)` on update.
4. **Master Gate on Subcollections**: `/users/{userId}/*` subcollections require the parent `/users/{userId}` document to exist (or user ownership check) and `/animeComments/{commentId}/likes/{userId}` requires `exists(/databases/$(database)/documents/animeComments/$(commentId))`.
5. **Temporal Integrity**: `createdAt == request.time` on creation and `updatedAt == request.time` on creation/update.

## 2. Dirty Dozen Attack Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated write to `/users/attacker/watchlist/crimson-blade`.
2. Authenticated user A reading user B's `/users/userB` profile (PII leak).
3. Authenticated user A creating `/users/userA` with `email_verified: false`.
4. Shadow field injection on `/users/userA`: `{ ..., isAdmin: true }`.
5. Identity spoofing on `/animeComments/c1`: `{ authorId: "victimUid", ... }`.
6. Oversized comment body (`body` length > 600 chars) on `/animeComments/c1`.
7. Client-forged timestamp (`createdAt: new Date(0)`) on `/animeComments/c1`.
8. Altering immutable `authorId` or `animeId` on `/animeComments/c1` update.
9. Creating `/animeComments/nonexistent/likes/userA` (orphaned subcollection write).
10. Rating outside bounds (`score: 99`) or rating ID mismatch (`ratingId: "random"` instead of `${userId}_${animeId}`).
11. Unbounded `animeIds` array (> 50 items) in `/users/userA/customLists/list1`.
12. Invalid path variable ID containing slashes or > 128 chars.
13. Non-admin verified user writing `/studioCatalog/al-97940` or `/studioConfig/banner` (must fail `isAdmin()`).
14. Non-admin verified user adding themselves to `/admins/{theirUid}` (privilege escalation blocked by `isAdmin()`).
15. Admin email claim with `email_verified: false` attempting `/studioCatalog` or `/admins` read/write (blocked by `isVerifiedUser()`).
16. Non-admin user writing or injecting an arbitrary `provider` or oversized `telegramFileId` into `/studioEpisodeSources/{sourceId}` (blocked by `isAdmin()` and `isValidStudioEpisodeSource()`).
