# webmailclient.ai Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict Ownership**: Every document in `users`, `messages`, `smartFolders`, `calendarEvents`, `tasks`, and `auditLogs` belongs strictly to `ownerId == request.auth.uid` (or `userId == request.auth.uid` for `users`).
2. **Verified Identity**: All writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **Immutable Audit Trail**: `auditLogs` are append-only; client `update` and `delete` are forbidden for non-admins.
4. **Terminal State Locking**: Once a `task` enters `status == 'archived'`, subsequent client modifications are blocked unless performed by an admin.
5. **Strict Key & Size Enforcement**: Every create enforces `hasAll` + `hasOnly` and every string field enforces explicit `.size()` boundaries.
6. **Temporal Integrity**: `createdAt == request.time` on create; `updatedAt == request.time` on update; `createdAt` and `ownerId` are immutable on update.

## 2. Dirty Dozen Malicious Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Read**: Read `/messages/msg_1` with `auth == null`.
2. **Cross-Tenant Read**: User B reads User A's `/users/userA` PII profile.
3. **Identity Spoofing on Create**: User A creates `/messages/msg_2` with `ownerId: "userB"`.
4. **Shadow Field Injection**: Create `/messages/msg_3` with extra ghost key `isAdmin: true`.
5. **ID Poisoning**: Create `/messages/a...200chars` or ID with spaces/special chars.
6. **Value Poisoning on Update**: Update `/tasks/t1` setting `status: 12345` or 50KB title.
7. **Timestamp Forgery**: Create `/messages/msg_4` with client-supplied past timestamp instead of `request.time`.
8. **Immutable Field Tampering**: Update `/messages/msg_1` attempting to mutate `ownerId` or `createdAt`.
9. **Terminal State Bypass**: Update `/tasks/t_archived` after `status == 'archived'`.
10. **Audit Log Tampering**: User A attempts `update` or `delete` on `/auditLogs/log_1`.
11. **Unverified Email Admin Spoof**: Token with `email: "michaelts259@gmail.com"` and `email_verified: false`.
12. **Blanket List Scraping**: Query `/messages` without `where('ownerId', '==', auth.uid)`.
