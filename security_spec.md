# Security Specification: NIMACT Hospital Management

## 1. Data Invariants
1. **Default Deny**: All paths not explicitly matched are denied for reads and writes.
2. **One-Time Admin Bootstrap Lock**: `/system/setup` can only be created once by a newly authenticated user alongside their own `Admin` document in `/users/{uid}` using an atomic batch (`existsAfter`/`getAfter`). Once `/system/setup` exists, it can never be updated, deleted, or listed, and unprivileged users can never register themselves as `Admin` or create `/users/{uid}` docs.
3. **Strict RBAC & Active Enforcement**: Every staff read/write verifies the caller exists in `/users/{request.auth.uid}` with `active == true` and holds one of the permitted roles (`Admin`, `Doctor`, `Receptionist`, `Accountant`, `Pharmacist`, `Lab Technician`). Deactivated staff immediately lose all Firestore access.
4. **Privilege Escalation Prevention**: Non-Admin users can never modify `role`, `active`, `username`, `uid`, `createdAt`, or `createdBy` on `/users/{uid}`. Only `themePreference`, `mustChangePassword` (`true -> false` only), and `updatedAt` may be updated by the account owner.
5. **Immutable Audit Trail**: `auditLogs` entries require `userId == request.auth.uid` and `timestamp == request.time` on creation, and can never be updated or deleted even by Admins. Only Admins may read `auditLogs`.
6. **Field Validation & Size Limits**: Every string, map, boolean, and number field is type-checked, bounded in length, and strictly allowlisted via `hasAll`/`hasOnly` on create and `affectedKeys().hasOnly(...)` on update.

## 2. Adversarial Payloads ("Dirty Dozen")
1. Unauthenticated `get`/`list` on `/users`, `/patients`, `/invoices`, `/auditLogs` -> `PERMISSION_DENIED`.
2. Unauthenticated `create` on `/system/setup` -> `PERMISSION_DENIED`.
3. Creating `/system/setup` a second time after initialization -> `PERMISSION_DENIED`.
4. Non-Admin creating `/users/{otherUid}` with `role: "Admin"` -> `PERMISSION_DENIED`.
5. Non-Admin updating own `/users/{uid}` to set `role: "Admin"` or `active: true` -> `PERMISSION_DENIED`.
6. Deactivated user (`active: false`) attempting to read `/patients` or `/settings/branding` -> `PERMISSION_DENIED`.
7. Shadow update injecting extra field (`isSuperAdmin: true`) into `/users/{uid}` or `/settings/branding` -> `PERMISSION_DENIED`.
8. Oversized string (>128 chars) in document ID or username/hospitalName -> `PERMISSION_DENIED`.
9. Spoofed `userId` or forged past `timestamp` in `/auditLogs` creation -> `PERMISSION_DENIED`.
10. Updating or deleting an existing `/auditLogs/{logId}` document -> `PERMISSION_DENIED`.
11. `Pharmacist` or `Lab Technician` reading `/invoices` or `/appointments` -> `PERMISSION_DENIED`.
12. Non-Admin attempting to update `/settings/branding` -> `PERMISSION_DENIED`.
