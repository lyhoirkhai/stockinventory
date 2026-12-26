# IT Stock Management System — Security Specification

## 1. Data Invariants
1. All writes require verified Google authentication (`request.auth != null && request.auth.token.email_verified == true`).
2. Privileged admin actions require either the verified bootstrapped admin email (`lyhoirkhai@gmail.com`) or membership in `/admins/{uid}`.
3. Users can never self-escalate their own `role` or `status` inside `/users/{uid}`.
4. Disabled accounts (`status == 'disabled'`) immediately lose read/write access to operational collections.
5. `auditLogs` are strictly append-only; neither regular users nor admins can update or delete existing log entries.
6. Cancelled transactions (`status == 'cancelled'`) are terminal for non-admins; edits/cancellations require an explicit `reason`.
7. PII inside `/users/{uid}` is readable strictly by the owning user or an admin.

## 2. The Dirty Dozen Adversarial Payloads
1. Unauthenticated write to `/inventory/item1`.
2. Verified staff creating `/users/{ownUid}` with `role: "admin"` (privilege escalation).
3. Verified staff updating `/users/{ownUid}` to flip `status: "active"` or `role: "manager"`.
4. Unverified email spoof with `email: "lyhoirkhai@gmail.com"` and `email_verified: false`.
5. Shadow field injection on `/inventory/item1` (`isAdminOverride: true`).
6. Poisoned document ID exceeding 128 chars or containing illegal symbols (`../evil`).
7. Non-admin deleting `/inventory/item1` or `/masterData/cat1`.
8. Non-admin listing `/users` to harvest emails/phones.
9. Updating `/auditLogs/log1` or deleting `/auditLogs/log1`.
10. Creating `/transactions/tx1` with spoofed `createdBy` UID different from `request.auth.uid`.
11. Creating `/stockCounts/sc1` with unbounded `items` array (> 100 entries).
12. Spoofing `createdAt` or `updatedAt` timestamp instead of using `request.time`.
