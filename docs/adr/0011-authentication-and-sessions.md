# ADR 0011 — Authentication and session strategy

**Status:** Accepted · **Date:** 2026-11-09

## Decision

- **Phone OTP** is the primary credential (no passwords in the MVP).
  - 6-digit code from a CSPRNG; stored as HMAC-SHA256 keyed with `OTP_HMAC_SECRET`; 5-minute expiry; max 5 verification attempts per challenge; constant-time comparison.
  - Request limits: 1 per 60 s and 5 per hour per phone; per-IP throttling.
  - The request endpoint returns the **same response** whether or not an account exists (no enumeration). Accounts are created on first successful verification.
  - OTPs, tokens and phone numbers are never logged (phone numbers are masked in logs). Phone numbers are stored normalised to E.164 alongside an HMAC lookup hash.
- **Sessions:** opaque random token (32 bytes) in an `HttpOnly; Secure; SameSite=Lax` cookie; only its SHA-256 hash is stored in `sessions`, with device label, `lastSeenAt`, absolute expiry (30 days) and idle expiry (7 days). Server-side revocation (logout, logout-all, suspension).
  - Chosen over JWTs because immediate revocation matters for safety (suspension, compromised device).
- **CSRF:** `SameSite=Lax` cookie, plus a required custom header (`X-Alarina-Client: web`) on state-changing requests, plus a strict CORS origin allow-list.
- **Roles:** `user_roles` table. Every registered user gets MATCHMAKER. PARTICIPANT is only ever granted by the user's own activation (Phase 3), never by anyone else. Admin roles (SUPER_ADMIN, OPERATIONS_ADMIN, VERIFICATION_REVIEWER, SAFETY_REVIEWER, SUPPORT_AGENT, ANALYST) are granted only by a SUPER_ADMIN (or the bootstrap seed) and audit-logged.
- Identity is always derived from the session; client-supplied user IDs are never trusted for authorisation.
