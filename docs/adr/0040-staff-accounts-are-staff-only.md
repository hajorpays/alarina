# ADR 0040 — Staff accounts are staff-only

**Status:** Accepted · **Date:** 2026-12-04

## Context

Staff accounts (any role in `ADMIN_ROLES`: SUPER_ADMIN, OPERATIONS_ADMIN, VERIFICATION_REVIEWER, SAFETY_REVIEWER, SUPPORT_AGENT, ANALYST) could sign in to the mobile app and use it like a member: Discover, circles, chats, the guided setup and the matching pool. That mixes privileged access with member activity. A reviewer could browse members, or end up in the pool, with the same account that opens reports and verification records.

## Decision

- **API.** A global `StaffAccountGuard` (`apps/api/src/auth/guards.ts`) answers `403 STAFF_ACCOUNT` on every member route for an account that holds any admin role. Staff accounts can reach only `auth/*` (sign-in and their own account), `admin/*`, `health/*` the development-only `dev/*` routes and `privacy/*` (staff are data subjects too: export, correction, deletion).
- **Mobile.** A staff account opens straight into **Staff Tools**: its tools, Appearance and Sign out. The member tabs, the guided setup, push registration, the word for the day and Discover prefetching are never mounted for it.
- **A person who works here and is also single** uses a separate member account with a different email. The two are never linked.
- Granting an admin role to an existing member account cuts that account off from member routes. Its member data is untouched, and it comes back if the role is removed.

## Consequences

- Least privilege (CLAUDE.md §5.4) now covers *using* the product, not only administering it.
- Tests that turned a member into staff now expect 403 on member routes from that account.

## Addendum (2026-12-04): operations overview

Staff Tools opens on an overview for OPERATIONS_ADMIN and SUPER_ADMIN (`GET /admin/overview`):
service status from the pause switches, plus totals only (members, used the app today, open
singles, messages today, introductions waiting, matches this week, reports open, ID checks
waiting). No names or ids are returned, and each view is audited (`admin.overview_viewed`).
Pausing a switch now asks first; resuming asks too.
