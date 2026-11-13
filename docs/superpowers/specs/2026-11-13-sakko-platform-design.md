# SAKKO Platform — Design (v1)

Date: 2026-11-13 · Status: awaiting approval
Source of truth for product behaviour: `docs/*.md` (Persian spec, read before each module).
This document only records the **technical decisions** that adapt that spec to the chosen stack.

## 1. Intent

Build SAKKO, a Persian/RTL sports ecosystem (coaches, students, clubs, organizations, referees, store, forum, support) as:

- **Flutter mobile app** — used by ALL end users (coach, student, club manager, organization, referee).
- **React admin web panel** — used ONLY by admin staff (RBAC roles from `08-admin-panel.md`).
- **NestJS API** — the only backend; MongoDB + Redis.
- **Claude workspace** — `CLAUDE.md`, skills, agents, phased plans so the work is repeatable.

Visual language comes from the Claude Design project (https://claude.ai/artifact/VAxaetwXBBM9Tq7ASFrn6W), imported via the claude_design MCP once the user has run `/design-login`.

## 2. Goals / non-goals / anti-goals

Goals
- Every module in docs 01–14, delivered in the phase order of `13-development-phases.md`.
- Correct money (50/15/35 split, commissions, payouts) and a tamper-evident judging flow (3 votes, PDF, QR, public lookup).
- Persian-first: RTL, Vazirmatn, Persian digits, Jalali dates, toman.

Non-goals (v1)
- No public web app or PWA for end users (the spec's PWA sections are replaced by Flutter equivalents).
- No microservices; no iOS/Android store-release automation beyond build scripts.

Anti-goals (a failure even if it "works")
- Mock/fake data shown as real; sensitive data in client code; features marked done without tests; rewriting working code without reason.

## 3. Approaches considered

1. **Monorepo, API-first, OpenAPI-generated clients — CHOSEN.** One repo, contract keeps admin and Flutter in sync. Cost: need codegen setup.
2. Three repos — contract drift and coordination overhead for a small team. Rejected.
3. UI-first on mocks — violates "no fake data", hides money/judging bugs until late. Rejected.

User delegated the how ("act as an expert"); these are my calls, not user agreements.

## 4. Architecture

```
C:\Sakko
├─ apps/api      NestJS modular monolith (TypeScript)
├─ apps/admin    React 19 + TS + Vite + Tailwind + shadcn/ui (RTL)
├─ apps/mobile   Flutter (Dart), Riverpod, go_router, Dio (generated client)
├─ packages/contract   openapi.json + generated TS client (admin) ; Dart client generated into mobile
├─ docs/         spec (unchanged) + docs/superpowers/{specs,plans}
├─ .claude/      agents/, skills/ ; CLAUDE.md at root
└─ docker-compose.yml   mongo (replica set), redis, minio
```

Backend modules (one NestJS module each, no cross-module DB access, talk via services/events):
`auth, users, roles-rbac, documents, catalog(sports/provinces/cities), instructors, students, clubs, organizations, certification (professional clubs, applications, reviewers, votes, certificates, verify), store (products, cart, orders, payments, shipments), finance (ledger, commissions, payouts), forum, content, support (tickets/FAQ), notifications (push/SMS), settings, audit, reports`.

Data (MongoDB)
- Collections mirror the spec's table list (`10-database.md`), snake_case names. Common user data in `users`; role data in separate profile collections (no giant user doc).
- **Mongo replica set is mandatory** (transactions for money). Money = integer **toman**, field suffix `_toman`; one conversion helper for rial.
- Finance is an **append-only ledger** (`financial_transactions`); balances derived/cached, never edited. Idempotency keys on payments and payouts.
- Status changes write `*_status_history`. Soft delete where the spec says so. Unique + compound indexes defined with the schema.
- Redis: sessions/refresh-token denylist, OTP + rate limits, cache, BullMQ queues (SMS, PDF, push, video processing).
- Files: MinIO/S3 private bucket, direct signed upload, signed expiring download URLs, real MIME sniffing, size limits editable in settings.

Auth
- Login by national ID + verified mobile; OTP (or password if enabled in settings). Short-lived JWT access + rotating refresh token (Redis-tracked) — mobile stores them in secure storage (Keychain/Keystore). Admin panel uses HttpOnly Secure SameSite cookies, never localStorage (per spec §14).
- Authorization decided only by backend: roles → permissions guard; client role choice is UX only.
- Rate limit OTP, login, upload; lockout on repeated failure; security events to `audit_logs`.

Mobile (replaces PWA requirements)
- Install = store/APK; versioning = min-supported-version check at startup with forced/soft update prompt; offline = read-only cache (public info, last dashboard, saved training reports) with visible offline banner; payments, certification requests and document uploads are blocked offline; sensitive docs/video/payment data never cached. Push via FCM; Persian SMS via Kavenegar/Melipayamak behind an interface.
- Bottom navigation per role, stepwise forms, Jalali picker, Persian digits, Vazirmatn bundled.

Admin
- Modules per `08-admin-panel.md` §37; RBAC roles §38; global search, filters, sorting, pagination, CSV/Excel export, audit trail, real-data-only dashboard. Table-heavy views must be usable on tablet width.

Payment gateway: Iranian gateway behind a `PaymentGateway` interface; which one is **open** (see §7). Sandbox adapter first.

## 5. Phases (from spec §51), each ending with the report required by `CLAUDE.md`

0 Foundation & Claude setup (repo, compose, CLAUDE.md, agents, skills, design import, CI) →
1 Identity (auth, OTP, roles, profiles, documents, verification) →
2 Dashboards & notifications →
3 Certification (clubs, videos, referees, 3-vote, PDF, QR, lookup, renewal) →
4 Store & finance →
5 Forum, tickets, FAQ, SMS, push →
6 Admin completion & reports →
7 Hardening & release (security/perf/offline tests, deploy).

Admin panel and Flutter screens for a phase start only after that phase's API endpoints and tests are green. Each phase gets its own implementation plan (writing-plans) — this doc is not the plan.

## 6. Claude workspace deliverables (Phase 0)

- `CLAUDE.md` (root): stack, commands, conventions, non-negotiables from `docs/CLAUDE.md`, "read the matching doc before a module".
- Agents (`.claude/agents/`): `api-architect`, `flutter-dev`, `admin-ui-dev`, `security-reviewer`, `qa-tester`, `finance-auditor` (money/ledger correctness).
- Skills (`.claude/skills/`): `sakko-module` (scaffold a Nest module with spec/test), `sakko-rtl-ui` (RTL/Persian rules for both clients), `sakko-money` (toman/ledger rules), `sakko-phase-report`.
- Plugins already present: superpowers, frontend-design, code-review, skill-creator, claude-md-management.

## 7. Open items / what the builder decides

Decided (approved 2026-11-13):
- Payment gateway: **Zibal** (adapter behind `PaymentGateway`; sandbox first). SMS: **Kavenegar** (behind `SmsProvider`).
- Referee split equal thirds; unclaimed 15% to platform — both admin settings. Hosting: single VPS with Docker. (User: "use your expert recommendation".)
- Flutter SDK location: `C:\flutter-sdk`.
- Still needed later (not Phase 0): Zibal merchant id and Kavenegar API key, supplied via env/secrets only.

Builder decides: library choices within the stack (e.g., Mongoose, class-validator, TanStack Query, react-hook-form+zod, Riverpod), folder detail, test tooling (Jest/Vitest/Flutter test), PDF library.

Environment: Flutter SDK at `C:\flutter-sdk` (not on PATH; use full path or add to PATH). Design import needs `/design-login` completed by the user.

## 8. Verification

Per phase: unit + e2e (API, with Mongo/Redis in Docker), component tests (admin), widget tests (Flutter), RTL screenshot checks, security checklist (`11`), and the Definition of Done (`14`). Nothing is reported complete without test output.

## 9. Decisions after Phase 0 review

- **Topology: same-origin.** Admin and API are served behind one reverse proxy; the API lives under `/api` (API `setGlobalPrefix('api')`, Vite dev proxy without rewrite, contract regenerated). No CORS; HttpOnly auth cookies are first-party. If a separate API domain is ever required: explicit-origin CORS with credentials plus a CSRF plan.
- **Phase 1 task 0** (before any auth work): injectable ENV (an ENV token or ConfigModule built from `loadEnv`); a shared `configureApp(app)` used by `main.ts` and the e2e tests (ValidationPipe, cookie-parser, trust proxy for per-IP OTP limits); update the `sakko-module` skill accordingly.
- **Persian twins** use a fixed +03:30 Tehran offset (no tz database), shared test vectors, and a common safe-integer limit for toman amounts.
- **Deferred to Phase 1+:** JWT secret strength rules; helmet and gating `/openapi.json`; negative-sign RTL convention; Arabic-Indic to Latin input normalisation for OTP and national ID; `isSupported` tolerance for `+build` suffixes; separate Redis connection options for BullMQ; wire `VersionGate` inside `MaterialApp` so it has Directionality; pin the Flutter version and action SHAs after the first green CI run.



## Decision change 2026-11-13: Flutter dropped, PWA for all end users
The user decided "no Flutter app, I want to use PWA". The product is two web apps: `apps/admin` (staff) and `apps/web` (all end users, installable PWA). Decision A in the integration spec is superseded: the header/footer/contact/lookup pages are real web pages in `apps/web`; no separate public page is needed.
