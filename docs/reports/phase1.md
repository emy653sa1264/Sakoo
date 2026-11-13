# Phase 1 report: Identity (هویت و ثبت‌نام)

Plan: `docs/superpowers/plans/2026-11-13-phase1-identity.md`. Tracker: `docs/superpowers/specs/2026-11-13-v1.1-integration.md` section 6.
Branch: `phase1`. **Phase 2 must not start until the user confirms Phase 1.**

## Completed features
- **API foundation:** `/api` prefix, injectable ENV, `configureApp`, uniform error format; Redis module, rate limiter, BullMQ connection; shared input rules (digit normalisation, national-ID checksum, mobile pattern) with cross-language vectors; audit module.
- **Identity:** five end-user roles plus staff roles; account-status machine (unverified, pending_review, approved, rejected, suspended, blocked) with history; password and OTP services; tokens, sessions, guards; RBAC policy table, status gating, role panel homes, limited dashboard/profile for unapproved accounts.
- **Reference data:** typed settings with defaults and app version policy; provinces/cities/sports catalog with admin CRUD and idempotent seed; S3-compatible storage with presigned POST and content sniffing; user documents; admin users API and `seed:admin`; admin documents review with automatic account approval.
- **Registration (Task 15):** role-first `start` -> `verify-otp` -> `submit` / `resubmit`, concurrent-duplicate safe (10 parallel starts: one 201, nine 409), stale unverified accounts purged after 24 h.
- **SMS (Task 16):** `SmsProvider` with Kavenegar (key never in errors) and fake providers; BullMQ queue with 3 attempts and exponential backoff; 08:00-22:00 Tehran send window (OTP exempt); per-recipient per-code daily caps from settings; opt-out, dedupe key, `sms_log`; SMS-01 (submitted), SMS-02 (OTP), SMS-03 (approved), SMS-04 (rejected) wired.
- **Design/web:** v1.1 palette tokens with contrast gate; Flutter app retired (PWA only); `@sakko/web-common`; admin panel (auth, users, document review, catalog, settings); user PWA (shell, login/OTP, registration wizard, status screens, five role homes, profile).
- **CI/smoke (Task 26):** `api-int` and `web` CI jobs; `scripts/smoke-phase1.mjs`; dev-only `GET /api/dev/last-sms`.

## Changed files and modules
- `apps/api`: modules `auth`, `users`, `rbac`, `panel`, `settings`, `geo`, `storage`, `documents`, `registration`, `admin`, `audit`, `redis`, `sms`, `dev`, `common`; specs and integration specs in `apps/api/test`.
- `apps/admin`, `apps/web` (features `auth`, `registration`, `home`, `pwa`, `settings`), `packages/web-common`, `packages/contract`, `design/`.
- Repo: `CLAUDE.md`, `README.md` (new), `.github/workflows/ci.yml`, `scripts/` (smoke, workspace check), `.env.example` (`KAVENEGAR_OTP_TEMPLATE`), `apps/mobile/` removed.

## Database changes
New collections: `users` and role profiles, `account_status_history`, `audit_logs`, `settings`, `geo_provinces`, `geo_cities`, `sports`, `documents`, and **`sms_log`** (Task 16; unique sparse index on `dedupeKey`, index on `to + eventCode + createdAt`). Redis: OTP records, rate-limit counters, SMS daily caps (`sms:cap:*`), BullMQ queue under prefix `sms:`. No destructive migrations; no real customer data existed. The dev database now also holds the geo/sports seed and smoke-test accounts (demo data only).

## Tests run (fresh, 2026-11-14, Windows 11, from `C:\Sakko`)
| Command | Result |
|---|---|
| `pnpm test` (unit) | api 721 (36 suites), web-common 271, admin 311, contract 2, web 467 of 468 in the full run |
| `pnpm --filter web exec vitest run src/features/auth/otp-hardening.test.tsx` | 10/10 (the one full-run failure, a timer test, passes alone: load-related flake) |
| `pnpm typecheck` | OK |
| `pnpm check:claude` | OK |
| `pnpm --filter api test:int` | 18 suites, 451 tests, all pass |
| `node scripts/smoke-phase1.mjs` (run by the Task 26 agent against a live API) | 14/14 PASS |
| builds | admin and web builds succeed (service worker and manifest generated) |

## Remaining problems and risks
- **Flaky tests:** a few timing-sensitive web tests (`otp-hardening` timers, `documents.test`, `wizard.test`) can fail once under heavy load and pass on re-run. Not yet stabilised.
- **Rejected users cannot re-upload documents from `/status`:** the wizard needs a registration token and the plan has no flow for authenticated rejected users; resubmit returns `DOCUMENTS_MISSING` if documents are missing. **Needs a product decision.**
- **Kavenegar is untested against the real service:** only mocked `fetch` tests. The OTP template (`KAVENEGAR_OTP_TEMPLATE`, default `sakko-otp`) must exist in the Kavenegar panel.
- **SMS worker runs inside the API process**; separate worker later. The OTP is sent directly (not queued) so delivery failures reach `OtpService`.
- **CI never ran on GitHub:** the `api-int` job (Mongo replica set, MinIO via `docker run`) is untested on a real runner. The smoke script is not part of CI.
- **Assets and inputs still needed:** real logo files (icons are placeholders) and the Enamad (اینماد) URL.
- **Tracker honesty:** items 1, 2, 4-9, 20-23, 29, 32 and 34 are partial; see the tracker notes.
- **Local environment:** port 3000 may be held by another project; Mongo can be OOM-killed on a full disk (it happened once during verification). Dev DB contains demo accounts.
- **Deferred minors:** `GET /api/panel/dashboard` is not used by the web (the limited view is the profile plus status page); `ComingSoon` tiles always say "Phase 2" because sections carry no phase.

## Phase 2 prerequisites
- User confirmation of Phase 1 and the decision on rejected-user document re-upload.
- Real logo/brand assets and the Enamad URL.
- A Kavenegar account, API key and approved OTP template for staging.
- Phase 2 plan in `docs/superpowers/plans/` (student, club, organisation panels; reports 1-2; Excel framework) before any work starts.
