# Security Summary

Phase 8 security review, Firestore rules hardening, secret exposure verification, and end-to-end verification across all modules were completed and deployed.

### Firestore Security Rules Gaps Found & Fixed
1. **Unauthenticated read on initialization state (`/system/setup`)**:
   - *Gap*: `/system/setup` previously allowed unauthenticated `get` (`allow get: if true`).
   - *Fix*: Restricted `/system/setup` `allow get` strictly to authenticated sessions (`request.auth != null`), leaving **only** `/settings/branding` (`allow get: if true`) and `/notices/{noticeId}` (`allow read: if true`) publicly readable for the home page. Updated client authentication flow so unauthenticated visitors render the public home page directly without querying `/system/setup`, and moved initial admin setup check to post-authentication bootstrap.
2. **Missing document schema validation on public home collections**:
   - *Gap*: `/settings/branding` and `/notices/{noticeId}` lacked full field-length and type validation in `firestore.rules`.
   - *Fix*: Added `isValidBranding(data)` and `isValidNotice(data)` checks (character limits, ISO `YYYY-MM-DD` date regex, allowed notice category enums, server timestamp equality, and `isValidId(noticeId)`).
3. **Bootstrap fallback condition on `/settings/branding` and `/auditLogs`**:
   - *Gap*: Initial bootstrap check only checked `!exists(.../system/setup)`.
   - *Fix*: Required atomic sentinel creation in the same write batch (`!exists(.../system/setup) && existsAfter(.../system/setup)`) plus valid document IDs (`isValidId`).
4. **Overly broad read roles on patient-bearing clinical collections**:
   - *Gap*: `/wards` and `/beds` (which contain occupied patient names and UHIDs) were readable by Pharmacist and Lab Technician; `/ambulances` and `/ambulanceTrips` were readable by Doctor; `/patientFeedback` was readable by Accountant, Pharmacist, and Lab Technician.
   - *Fix*: Scoped `/wards` and `/beds` reads to `['Admin', 'Doctor', 'Receptionist']`, `/ambulances` and `/ambulanceTrips` reads to `['Admin', 'Receptionist']`, and `/patientFeedback` reads to `['Admin', 'Doctor', 'Receptionist']`. Updated dashboard query permission guards in `src/utils/rbac.ts` to match.

### Secrets & Credential Hygiene
- Verified zero API keys, private keys, tokens, or passwords exist in `src/` or `index.html`.
- `GEMINI_API_KEY` is accessed strictly server-side inside `server.ts` (`process.env.GEMINI_API_KEY`) behind Firebase ID token verification (`verifyFirebaseIdToken`).
- Staff logins use Firebase Authentication (`Email/Password` with username normalization) and never expose plaintext passwords in Firestore documents or frontend code.

## PoC Verification

- **Rules Linting & Deployment**: `npx eslint firestore.rules` completed with 0 errors (1 expected warning for intentional public read on `/notices/{noticeId}` for the public notice board) and deployed via Firebase `DeployRules`.
- **Automated Test Suite (`npx tsx --test src/utils/*.test.ts src/i18n/i18n.test.ts`)**: 49/49 tests passed, verifying Firestore rules structure, zero frontend secrets, zero disabled `onClick: () => undefined` handlers, role-based access controls across all 6 staff roles, and synthetic data workflows across Phases 1–7.
- **PWA, Mobile & 20-Language Browser Verification**:
  - Verified `/manifest.webmanifest` returns valid standalone PWA metadata (`NIMACT HMS`, `192x192`, `512x512`, `maskable`) and `npm run build` outputs `dist/sw.js` with `denylist: [/^\/api\//]`.
  - Tested all 20 languages on `390x844` mobile and `1440x900` desktop via Playwright with 0 console errors, 0 horizontal overflow across all 20 languages (fixed header button wrapping for Tamil/Malayalam), loaded fonts, and `dir="rtl"` for Urdu (`ur`) and Arabic (`ar`).
