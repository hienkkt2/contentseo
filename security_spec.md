# Security Specification — ViếtChuẩn SEO Studio

## 1. Data Invariants
1. **Strict Tenant Isolation**: Every document lives under `/users/{userId}/...`. Only the authenticated, email-verified user whose `request.auth.uid == userId` may read, list, create, update, or delete their own documents.
2. **Identity Integrity**: Every document carries an `ownerId` field that must strictly equal both `userId` and `request.auth.uid` on creation and remain immutable on update.
3. **Closed Schema (Anti-Shadow-Field)**: `create` enforces `hasAll` + `hasOnly` against the exact blueprint keys. `update` enforces `affectedKeys().hasOnly(...)` on explicit action branches plus `isValid[Entity]`.
4. **Strict Size & Array Bounds**: Every string field enforces `.size() <= maxLength`; `secondaryKeywords.size() <= 20`; `outline.size() <= 40`; `slug` matches `^[a-z0-9\-]*$`; all IDs match `^[a-zA-Z0-9_\-]+$`.
5. **Server Timestamp Integrity**: `createdAt` must equal `request.time` on creation and remain immutable on update; `updatedAt` must equal `request.time` on creation and update.
6. **No Blanket Reads / No Cross-User Access**: Unauthenticated users and other authenticated users are denied on every path, starting from a default-deny catch-all rule.
7. **Terminal Safety / Status Transitions**: Article status is strictly constrained to `['draft', 'outlined', 'completed', 'published']` (users may return a published article to draft/completed to revise SEO content).

## 2. The "Dirty Dozen" Attack Payloads
1. **Cross-Tenant Read**: User B attempts `get` / `list` on `/users/userA/articles`.
2. **Identity Spoofing on Create**: User A creates `/users/userA/articles/a1` with `ownerId: "userB"`.
3. **Shadow Field Injection on Create**: User A includes `isAdmin: true` in an article creation payload.
4. **Shadow Field Injection on Update**: User A sends `affectedKeys` containing `role: "admin"` during article update.
5. **Unverified Email Write**: User A with `email_verified: false` attempts to create an article.
6. **Oversized ID Poisoning**: User A writes `/users/userA/articles/${'a'.repeat(200)}`.
7. **Content Bomb / Oversized String**: User A writes an article with `content` length > 60,000 chars or `seoTitle` > 160 chars.
8. **Array Overflow**: User A writes `secondaryKeywords` with 25 items (> 20) or `outline` with 45 items (> 40).
9. **Invalid Slug Injection**: User A sets `slug: "Invalid Slug/With Spaces"`.
10. **Immutable Field Tampering**: User A updates `ownerId` or `createdAt` on an existing article.
11. **Forged Client Timestamp**: User A sets `createdAt` or `updatedAt` to a past timestamp instead of `request.time`.
12. **Type Poisoning on Update**: User A updates `seoScore` to `"100"` (string) or `999` (out of 0..100 range).
