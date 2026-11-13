# SAKKO Phase 1 — Identity, Registration, Accounts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Users of all five roles can register (role first, documents in the same flow, mobile OTP), log in, be approved by admin staff, and land on a role-protected home; admin staff can manage users, documents, sports and settings; SMS-01..04 are sent through a real queue.

**Architecture:** NestJS modular monolith on the Phase 0 skeleton. API lives under `/api` (same-origin with the admin panel; mobile calls the same API). MongoDB (Mongoose) for data, Redis for OTP/sessions/rate limits/queues, S3-compatible storage for documents. Authorization decided only by the backend through a single policy table. Admin web uses HttpOnly cookies; Flutter uses bearer tokens in secure storage.

**Tech Stack:** NestJS 11, Mongoose 9, ioredis, BullMQ, class-validator/class-transformer, `@node-rs/argon2`, `@nestjs/jwt`, `@aws-sdk/client-s3` (+presigned-post), `file-type`, Jest; React + Vite + Tailwind + shadcn + react-router + TanStack Query + react-hook-form + zod, Vitest; Flutter + Riverpod + go_router + Dio + flutter_secure_storage.

**Spec:** `docs/superpowers/specs/2026-11-13-v1.1-integration.md` (decisions, corrections, checklist) · `docs/superpowers/specs/2026-11-13-sakko-platform-design.md` · product docs `docs/03-users-and-auth.md`, `docs/v1.1/` (esp. `06`, `07`, `10`, `11`, `13`, `14`).

## Global Constraints

- API base path is `/api`; admin and API share an origin. No CORS enabled. OpenAPI at `/api/openapi.json` only when `NODE_ENV !== 'production'`.
- Every API error returns `{ "code": "<UPPER_SNAKE>", "message": "<Persian text>", "details"?: object }`; messages come from one catalog `apps/api/src/common/messages.fa.ts`. No stack traces to clients.
- UI language Persian, RTL, Vazirmatn; digits shown Persian; dates Jalali; inputs accept Persian/Arabic-Indic/Latin digits and are normalised to Latin before validation and storage.
- National ID: 10 digits + checksum, server-authoritative; mobile `^09\d{9}$`; password ≥ 8 chars with at least one letter and one digit. National ID, OTP codes, passwords and tokens are never logged; lists show national ID masked (`۱۲۳****۷۸۹`-style: first 3 + last 3), admin detail view shows full value and writes an audit entry.
- JWT secrets ≥ 32 chars and not `change-me*`/`dummy*` when `NODE_ENV=production` (enforced in `loadEnv`).
- OTP: 6 digits, 2-minute validity, stored hashed, max 5 requests/day per mobile, 60 s resend cooldown, 5 wrong attempts lock the code. Access token 15 min; refresh token 30 days, rotating, reuse revokes the whole family.
- Account statuses: `unverified`, `pending_review`, `approved`, `rejected`, `suspended`, `blocked`. Only `approved` accounts reach role functions; `pending_review` reaches dashboard + profile only (v1.1 checklist #15, #35).
- Documents: formats/sizes from settings, defaults per v1.1 `10` §5-3 (photo JPG/PNG 2 MB; others JPG/PNG/PDF 5 MB); real MIME sniffed server-side; private bucket; signed URLs expire in 5 minutes.
- SMS: only 08:00–22:00 Asia/Tehran (+03:30 fixed) except OTP; per-template daily caps from v1.1 `13`; users can disable informational SMS but never SMS-02.
- Audit every admin mutation and every view of full national ID or a document (`audit_logs`, append-only).
- No secrets in git; `.env.example` only; no fake data shown as real; access-matrix cell tests must exist for every cell of v1.1 `06`.
- All Phase 0 gates stay green: `pnpm test`, `pnpm --filter api test:e2e`, `pnpm --filter admin build`, `pnpm contract:generate` / `pnpm tokens:build` leave `git status --porcelain` empty, `pnpm check:claude`, `flutter test --no-pub` + `flutter analyze --no-pub` (see CLAUDE.md for the pub.dev/mirror rules).
- Integration tests (`pnpm --filter api test:int`) use the Docker infra (Mongo replica set + Redis) on the override ports with a throwaway database per run; unit tests need no infra.

## Review Focus

1. Two registrations with the same national ID or mobile submitted concurrently → exactly one succeeds, the other gets 409 `NATIONAL_ID_TAKEN`/`MOBILE_TAKEN`; no duplicate user (unique indexes, not check-then-insert).
2. OTP replay and brute force: a used code cannot be reused; 5 wrong attempts lock it; resend inside 60 s is refused; the 6th request of the day is refused.
3. Refresh-token reuse (a stolen, already-rotated token) → 401 and the whole session family is revoked; logout-all invalidates every session.
4. A file renamed to `.jpg` that is not an image, or larger than the limit → rejected at `complete`, object deleted, document not usable.
5. A suspended/blocked user's existing access token stops working on the next request; a `pending_review` user calling a role-function endpoint gets 403 `ACCOUNT_NOT_APPROVED`; a rejected user can resubmit documents and returns to `pending_review`.

---

## File Structure (new, under existing apps)

```
apps/api/src/
  common/{messages.fa.ts,errors.ts,http-exception.filter.ts,input-rules.ts,pagination.ts}
  config/{config.module.ts}                       # ENV token
  configure-app.ts                                # prefix, pipes, cookies, trust proxy
  redis/{redis.module.ts,rate-limiter.ts}
  audit/{audit.module.ts,audit.service.ts,audit-log.schema.ts}
  users/{users.module.ts,users.service.ts,user.schema.ts,profiles/*.schema.ts,account-status.ts}
  auth/{auth.module.ts,auth.controller.ts,auth.service.ts,password.service.ts,otp.service.ts,token.service.ts,session.store.ts,guards/*,decorators/*}
  rbac/{permissions.ts,policy.ts,rbac.module.ts}
  panel/{panel.controller.ts}                     # per-role home endpoints
  settings/{settings.module.ts,settings.service.ts,setting.schema.ts,defaults.ts,settings.controller.ts}
  geo/{geo.module.ts,*.schema.ts,geo.controller.ts,seed/}
  storage/{storage.module.ts,storage.service.ts}
  documents/{documents.module.ts,document.schema.ts,documents.service.ts,document-requirements.ts,documents.controller.ts}
  registration/{registration.module.ts,registration.controller.ts,registration.service.ts,dto/*}
  admin/{admin-users.controller.ts,admin-documents.controller.ts,admin-catalog.controller.ts}
  sms/{sms.module.ts,sms.service.ts,sms-provider.ts,kavenegar.provider.ts,fake.provider.ts,sms.processor.ts,templates.ts,sms-log.schema.ts}
apps/api/scripts/{seed-geo.ts,seed-admin.ts}
packages/vectors/{persian-input.json,national-id.json}      # shared TS/Dart test vectors
apps/admin/src/{app/*,api/*,features/{auth,users,documents,catalog,settings}/*,components/{data-table,empty-state,error-state,forbidden}.tsx}
apps/mobile/lib/{core/{api_client.dart,token_store.dart,input_rules.dart,errors.dart},features/{auth,registration,home,legal}/*,shared/{empty_state.dart,error_state.dart,forbidden_screen.dart}}
```

---

## PART A — Backend foundation

### Task 1: App wiring — `/api` prefix, injectable ENV, `configureApp`, error format

**Files:**
- Create: `apps/api/src/config/config.module.ts`, `src/configure-app.ts`, `src/common/{messages.fa.ts,errors.ts,http-exception.filter.ts}`
- Modify: `src/config/env.ts`, `src/app.module.ts`, `src/main.ts`, `src/openapi.ts`, `src/health/*`, `packages/contract/scripts/generate.mjs`, `packages/contract/src/index.ts`, `apps/admin/vite.config.ts`, `apps/admin/src/App.tsx`, `.env.example`, `.claude/skills/sakko-module/SKILL.md`, existing tests
- Test: `apps/api/test/env.spec.ts`, `test/configure-app.e2e-spec.ts`

**Interfaces:**
- Produces: `export const ENV = Symbol('ENV')`; `ConfigModule` (global) providing `ENV: Env`; `configureApp(app: INestApplication, env: Env): void` (sets global prefix `api`, global `ValidationPipe({whitelist:true, forbidNonWhitelisted:true, transform:true})`, `cookie-parser`, `trust proxy` = 1, the exception filter, `/api/openapi.json` only when `env.NODE_ENV !== 'production'`); `AppError(code: ErrorCode, status: number, details?)`; `ErrorCode` union; `messages.fa: Record<ErrorCode,string>`; new env fields `NODE_ENV` (`development|test|production`, default `development`), `S3_BUCKET` (default `sakko-private`), `S3_REGION` (default `us-east-1`), `S3_FORCE_PATH_STYLE` (default `true`), `SMS_PROVIDER` (`fake|kavenegar`, default `fake`), `INITIAL_ADMIN_NATIONAL_ID`/`INITIAL_ADMIN_MOBILE`/`INITIAL_ADMIN_PASSWORD` (optional).

- [ ] **Step 1:** Tests first. `env.spec`: `NODE_ENV=production` with `JWT_ACCESS_SECRET='change-me-access'` throws with message containing `JWT_ACCESS_SECRET`; production with a 32+ char random secret passes; development accepts `change-me-access`. `configure-app.e2e`: `GET /api/health` → 200/503 (stubbed service), `GET /health` → 404; unknown route returns `{code:'NOT_FOUND', message:<persian>}`; a DTO violation returns 400 `VALIDATION_FAILED` with `details` listing field names; `/api/openapi.json` 200 in development and 404 when `NODE_ENV=production`; response contains no `stack`.
- [ ] **Step 2:** Run → FAIL. Implement the interfaces above; `AppModule` imports `ConfigModule` and no longer reads `process.env` at import time (replace module-scope `env`); `main.ts` and `generate.mjs` both call `configureApp`.
- [ ] **Step 3:** Update the contract pipeline so paths are `/api/...`, the client uses `baseUrl: ''`; admin `vite.config.ts` proxies `/api` → `http://localhost:3000` **without** rewrite; admin `App.tsx` uses the new client base; update `.env.example` (remove cross-origin hint, add new vars); update the `sakko-module` skill to the new e2e pattern (`configureApp` in tests).
- [ ] **Step 4:** Run `pnpm test`, `pnpm --filter api test:e2e`, `pnpm contract:generate` (+ `git status --porcelain` clean after commit), `pnpm --filter admin test && build`. All green.
- [ ] **Step 5:** Commit `feat(api): /api prefix, injectable env, configureApp, error format`.

### Task 2: Redis module, BullMQ connection, rate limiter

**Files:** Create `apps/api/src/redis/{redis.module.ts,rate-limiter.ts}`; modify `src/redis.ts`, `src/health/health.service.ts`, `src/app.module.ts`; Test `test/rate-limiter.spec.ts`, `test/rate-limiter.int-spec.ts`; add `test:int` script + `test/jest-int.json`.

**Interfaces:**
- Produces: `REDIS` (shared client provider, health-check options), `createBullConnection(url: string): Redis` (`maxRetriesPerRequest: null`, no offline-queue restriction), `RateLimiter.hit(key: string, limit: number, windowSeconds: number): Promise<{allowed: boolean; remaining: number; retryAfterSeconds: number}>` (atomic Lua/`INCR`+`EXPIRE`), `RateLimiter.reset(key)`.

- [ ] **Step 1:** Unit test with an in-memory fake client: 5 hits allowed then 6th `allowed:false` with `retryAfterSeconds>0`; keys independent. Integration test (real Redis via `REDIS_URL`): same behaviour plus window expiry using a 1-second window; concurrent 20 `hit`s with limit 10 allow exactly 10.
- [ ] **Step 2:** Implement; `RedisModule` is global and owns the client lifecycle (`onModuleDestroy`); `HealthService` consumes `REDIS` from it. Add `"test:int": "jest --config ./test/jest-int.json --runInBand"`; integration specs end `.int-spec.ts`, load `.env` like `main.ts`, and use a unique key prefix.
- [ ] **Step 3:** `docker compose up -d` (override ports per CLAUDE.md) → `pnpm --filter api test:int` green; unit + e2e unaffected. Commit `feat(api): redis module, bull connection, rate limiter`.

### Task 3: Shared input rules + cross-language vectors

**Files:** Create `apps/api/src/common/input-rules.ts`, `packages/vectors/{persian-input.json,national-id.json}`; Test `apps/api/test/input-rules.spec.ts`; also add the vectors to `apps/admin/src/lib/persian.ts` as `normalizeDigits` + test.

**Interfaces:**
- Produces: `normalizeDigits(input: string): string` (Persian ۰-۹ and Arabic-Indic ٠-٩ → Latin; everything else untouched); `isValidIranianNationalId(id: string): boolean`; `isValidIranMobile(m: string): boolean`; `isStrongPassword(p: string): boolean`; `maskNationalId(id: string): string` (first 3 + `****` + last 3).
- Vector files: `[{"input": "...", "expected": "..."}]` for digits; `{"valid": [...], "invalid": [...]}` for national IDs (include `0000000000`, `1111111111`, wrong checksum, 9 digits, letters, Persian-digit valid IDs). Dart tests in Task 23 read the same files.

- [ ] **Step 1:** Tests: `normalizeDigits('۰۹۱۲۳۴۵۶۷۸۹') === '09123456789'`, `'٠٩'→'09'`, `'order #۱۲ ab'→'order #12 ab'`; national-ID valid/invalid sets from the vector file (include at least 5 valid real-format IDs computed with the algorithm and 8 invalid); `isValidIranMobile('09123456789')` true, `'9123456789'`/`'0912345678'`/`'08123456789'` false; `isStrongPassword('abcdefg1')` true, `'abcdefgh'`/`'12345678'`/`'ab1'` false; `maskNationalId('1234567890') === '123****890'`.
- [ ] **Step 2:** Implement (checksum: `s = Σ d[i]*(10-i)` for i=0..8, `r = s % 11`, valid iff `(r<2 && d9==r) || (r>=2 && d9==11-r)` and not all digits equal). Commit.

### Task 4: Audit module

**Files:** Create `apps/api/src/audit/{audit.module.ts,audit.service.ts,audit-log.schema.ts}`; Test `test/audit.spec.ts`, `test/audit.int-spec.ts`.

**Interfaces:**
- Produces: `AuditService.record(entry: {actorId: string|null; actorRole: string|null; action: string; targetType: string; targetId: string|null; meta?: Record<string,unknown>; ip?: string}): Promise<void>` (append-only, never throws into the caller's flow but logs failure); schema `audit_logs` with indexes `{createdAt:-1}`, `{targetType:1,targetId:1}`, `{actorId:1,createdAt:-1}`; no update/delete methods exist.

- [ ] **Step 1:** Unit: `record` stores a document with `createdAt`; meta never contains keys named `password|otp|token|nationalId` (service strips/redacts them — test with a meta containing `password:'x'` → stored `[REDACTED]`). Int: inserted docs are queryable by target.
- [ ] **Step 2:** Implement; `AuditModule` global. Commit.

### Task 5: Users domain model and account-status machine

**Files:** Create `apps/api/src/users/{users.module.ts,users.service.ts,user.schema.ts,account-status.ts,profiles/{student,trainer,club-manager,organization,referee}-profile.schema.ts}`; Test `test/account-status.spec.ts`, `test/users.int-spec.ts`.

**Interfaces:**
- Produces: `type Role = 'student'|'trainer'|'club_manager'|'organization'|'referee'|'super_admin'|'users_admin'|'finance_admin'|'shop_admin'|'clubs_admin'|'judging_admin'|'content_admin'|'support'`; `type AccountStatus = 'unverified'|'pending_review'|'approved'|'rejected'|'suspended'|'blocked'`; `canTransition(from, to): boolean` and `transition(user, to, actor, reason?)` (appends to `account_status_history`); `User` schema fields: `nationalId` (unique), `mobile` (unique), `passwordHash`, `role`, `status`, `firstName`, `lastName`, `birthDate`, `gender`, `provinceId`, `cityId`, `sportId`, `smsInformational` (default true), `termsAcceptedAt`, `createdAt`, `lastLoginAt`; role profile schemas hold the role-specific fields from v1.1 `10` §5-3 (trainer: level, yearsOfExperience, clubName; club_manager: clubName, licenseNumber, licenseIssuedAt, licenseExpiresAt; organization: legalName, nationalEntityId, registrationNumber, representativeName, representativeTitle; referee: level, yearsOfExperience, refereeCertificateNumber; student: clubName optional). `UsersService`: `create(dto)`, `findById`, `findByNationalId`, `findByMobile`, `setStatus(id, to, actor, reason?)`, `isActive(id)` (false for suspended/blocked).
- Allowed transitions: unverified→pending_review; pending_review→approved|rejected|suspended|blocked; rejected→pending_review|blocked; approved→suspended|blocked; suspended→approved|blocked; blocked→(admin only) approved. Everything else false.

- [ ] **Step 1:** Unit: full transition table (every pair asserted true/false). Int: duplicate `nationalId` insert rejects with Mongo duplicate-key mapped to `NATIONAL_ID_TAKEN` (409), same for `mobile`; concurrent `Promise.all` of 10 creates with the same national ID results in exactly 1 success; history row written on transition; `setStatus` illegal transition throws `AppError('INVALID_STATUS_TRANSITION', 409)`.
- [ ] **Step 2:** Implement; unique indexes declared in schemas; map `E11000` to the right `AppError`. Commit.

### Task 6: Password and OTP services

**Files:** Create `apps/api/src/auth/{password.service.ts,otp.service.ts}`; Test `test/password.spec.ts`, `test/otp.spec.ts`, `test/otp.int-spec.ts`.

**Interfaces:**
- Produces: `PasswordService.hash(p): Promise<string>` (argon2id), `verify(hash, p): Promise<boolean>`; `OtpService.request(mobile: string, purpose: 'registration'|'login', ctx: {ip?: string}): Promise<{expiresInSeconds: number; resendAfterSeconds: number}>` (generates 6 digits, stores HMAC hash in Redis with TTL 120 s, enforces cooldown 60 s, 5 requests/day via `RateLimiter`, and enqueues the code to the SMS service through an injected `OtpSender` interface `send(mobile, code): Promise<void>` — default no-op until Task 16), `verify(mobile, purpose, code): Promise<boolean>` (constant-time compare, 5 wrong attempts lock until expiry, success deletes the code); injectable clock.

- [ ] **Step 1:** Unit with fakes: hash differs per call and verifies; wrong password false. OTP: success once, second verify with the same code false (replay); 5 wrong attempts then even the right code fails with `OTP_LOCKED`; request twice within 60 s → `OTP_TOO_SOON` (429, `retryAfterSeconds`); 6th request in a day → `OTP_DAILY_LIMIT`; code expires after 120 s (fake clock). Int (real Redis) covers TTL and concurrency (two simultaneous correct verifies → exactly one true). The `OtpSender` receives the plaintext code only through the sender call, never logs it.
- [ ] **Step 2:** Implement. Commit.

### Task 7: Auth — tokens, sessions, endpoints, guards

**Files:** Create `apps/api/src/auth/{auth.module.ts,auth.controller.ts,auth.service.ts,token.service.ts,session.store.ts,guards/{jwt-auth.guard.ts,roles.guard.ts,status.guard.ts},decorators/{public.decorator.ts,roles.decorator.ts,current-user.decorator.ts}}`; Test `test/token.spec.ts`, `test/session-store.int-spec.ts`, `test/auth.e2e-spec.ts` (integration-level with Mongo+Redis → name `auth.int-spec.ts`).

**Interfaces:**
- Produces endpoints (all under `/api/auth`): `POST otp/request {mobile, purpose}`, `POST otp/verify {mobile, purpose, code}` (login purpose returns tokens for an existing user), `POST login {nationalId, password}`, `POST refresh {refreshToken?}`, `POST logout`, `POST logout-all`, `GET me`. Response: `{ accessToken, refreshToken, expiresIn, user: {id, role, status, firstName, lastName} }`. Transport: if header `x-sakko-client: admin-web` is present, tokens are set as `HttpOnly; Secure(in production); SameSite=Strict; Path=/api` cookies (`sakko_at`, `sakko_rt`) and omitted from the JSON body; unsafe methods authenticated by cookie additionally require header `x-requested-with: sakko-admin` else 403 `CSRF_HEADER_REQUIRED`. Bearer header works for the mobile client.
- `TokenService`: `signAccess(user, sessionId)`, `signRefresh(user, sessionId, jti)`, `verifyAccess`, `verifyRefresh`. `SessionStore`: `create(userId, meta)`, `rotate(sessionId, oldJti): Promise<newJti | 'REUSED'>`, `revoke(sessionId)`, `revokeAll(userId)`, `isActive(sessionId)`. Guards: `JwtAuthGuard` global (skips `@Public()`), loads user status via `UsersService.isActive` on each request (or a Redis-cached flag invalidated on status change) so suspension is immediate; `@Roles(...)`; `StatusGuard` (`@RequireApproved()` metadata → 403 `ACCOUNT_NOT_APPROVED`).
- Login failures return the same `AUTH_INVALID_CREDENTIALS` for unknown ID and wrong password; 10 failed logins/15 min per IP+nationalId → 429 `LOGIN_LOCKED`.

- [ ] **Step 1:** Tests: login success/failure equivalence (same status, code, and comparable timing path — assert the same code/message for unknown ID vs wrong password); lockout; refresh rotation returns a new pair and the old refresh token then fails with `REFRESH_REUSED` and **all sessions of that family are revoked** (access tokens of that session rejected); logout invalidates; logout-all; suspended user's valid access token → 401/403 on the next request; cookie mode sets the cookies with the right attributes and omits tokens from the body, and a cookie-authenticated POST without `x-requested-with` → 403; expired access token → 401 `TOKEN_EXPIRED`.
- [ ] **Step 2:** Implement with `@nestjs/jwt` (HS256, separate secrets), session records in Redis (`sess:{id}` hash + `user_sessions:{userId}` set), TTL = refresh lifetime. Add a minimal `GET /api/auth/me`. Run the integration suite. Commit.

### Task 8: RBAC policy table, status gating, panel home endpoints

**Files:** Create `apps/api/src/rbac/{permissions.ts,policy.ts,rbac.module.ts}`, `src/panel/panel.controller.ts`; Test `test/policy.spec.ts` (matrix), `test/panel.int-spec.ts`.

**Interfaces:**
- Produces: `type Action = 'view_student_profile'|'log_training_session'|'request_certificate'|'issue_certificate'|'cast_referee_vote'|'view_student_identity_in_case'|'edit_club_finance'|'approve_documents'|'export_report'|'delete_account'`; `type Scope = 'self'|'own_students'|'club'|'organization'|'covered'|'all'|'none'`; `grant(role, action): Scope` — a single table encoding v1.1 `06` exactly (e.g. student: view_student_profile=self, request_certificate=all? → `self`; trainer: log_training_session; referee: cast_referee_vote and `view_student_identity_in_case='none'`; admin staff roles: per `docs/08` §38 with `super_admin` = all); `can(user, action, target?)`; `PoliciesGuard` + `@Can(action)` decorator. Panel endpoints (all `@RequireApproved` except where noted): `GET /api/panel/student/home`, `/trainer/home`, `/club/home`, `/org/home`, `/referee/home` — each `@Roles` for exactly one role, returning `{ role, profileSummary: {...real fields from the user}, sections: ['...menu keys from v1.1 02–05'] }`; plus `GET /api/panel/dashboard` and `GET /api/profile` allowed for `pending_review`.
- [ ] **Step 1:** `policy.spec`: one test per matrix cell (10 actions × 6 columns = 60 assertions generated from a literal copy of the v1.1 table in the test, so the table in code is compared to the document, not to itself). `panel.int-spec`: for each of the 5 homes × 5 wrong roles → 403 `FORBIDDEN_ROLE`; correct role + `approved` → 200 with the menu keys (student 11, club 9, org 9, referee 7, trainer ≥ 1 defined in `docs/04` §17); correct role + `pending_review` → 403 `ACCOUNT_NOT_APPROVED`; no token → 401.
- [ ] **Step 2:** Implement; make `can()` pure and exhaustively typed. Commit.

---

## PART B — Reference data, storage, documents, admin API

### Task 9: Settings module (typed, with defaults) and app version policy

**Files:** Create `apps/api/src/settings/*`; Test `test/settings.spec.ts`, `test/settings.int-spec.ts`.

**Interfaces:**
- Produces: `SettingsService.get<K extends SettingKey>(key): Promise<SettingValue<K>>` (DB value validated by a zod schema per key, else the default), `set(key, value, actor)` (audited), keys: `documents.limits` (per document type: `maxBytes`, `mime[]`; defaults from v1.1 §5-3), `otp.limits`, `sms.limits` (per template cap/enabled + quiet hours), `sms.templates` (15 templates, defaults from v1.1 `13`, with the SMS-07 correction), `contact.info` (address Shiraz-Sadra placeholder keys; empty strings not fake values), `app.versionPolicy` (`{android:{minSupported:'1.0.0'}, ios:{minSupported:'1.0.0'}}`). Endpoints: `GET /api/settings/public` (public subset: document limits, app version policy, contact info), `GET /api/app/version-policy?platform=android|ios` (public), `GET /api/admin/settings` and `PUT /api/admin/settings/:key` (`@Can('manage_settings')`-style permission for `super_admin`/`users_admin`; extend the policy table with `manage_settings`, `manage_catalog`).
- [ ] **Step 1:** Tests: default returned when DB empty; invalid value (`maxBytes: -1`, unknown mime) rejected with `VALIDATION_FAILED`; `set` writes an audit entry and invalidates the cache; public endpoint exposes no non-public keys; unauthorised role gets 403.
- [ ] **Step 2:** Implement with a 30 s in-process cache invalidated on `set`. Commit.

### Task 10: Geo (provinces/cities) and sports

**Files:** Create `apps/api/src/geo/*`, `apps/api/scripts/seed-geo.ts`, `apps/api/src/geo/seed/*.json` (generated data + `SOURCE.md`); Test `test/geo.int-spec.ts`, `test/geo-data.spec.ts`.

**Interfaces:**
- Produces: schemas `provinces {code, name, slug, order}`, `cities {provinceId, name, slug}`, `sports {name, slug, active, order}` (unique slugs); public endpoints `GET /api/geo/provinces` (31, alphabetical in Persian collation), `GET /api/geo/provinces/:id/cities?q=` (search), `GET /api/sports` (active only); admin: `POST/PUT /api/admin/sports`, `PUT /api/admin/sports/:id/active`, `POST/PUT /api/admin/cities` (permission `manage_catalog`); `pnpm --filter api seed:geo` idempotent (upsert by slug).
- **Data rule:** no invented data. The implementer researches a reputable open dataset reachable from this network (GitHub is reachable; pub.dev/Google are not), records source URL, license and commit in `SOURCE.md`, normalises Persian characters (ي→ی, ك→ک), and commits the generated JSON. If no trustworthy source with a compatible license is found, STOP and report BLOCKED with candidates — do not hand-type a list.
- [ ] **Step 1:** `geo-data.spec` (no DB): exactly 31 provinces; every city references an existing province; no duplicate slugs; no Arabic ي/ك; sports seed contains the 13 names of v1.1 §6-2. Int: seed twice → same counts; `GET cities?q=` finds a known city; sports admin CRUD audited and `active:false` hides from public list; non-admin → 403.
- [ ] **Step 2:** Implement and seed. Commit (data file + source note in the same commit).

### Task 11: Storage service (S3-compatible, presigned POST, content sniffing)

**Files:** Create `apps/api/src/storage/{storage.module.ts,storage.service.ts}`; Test `test/storage.spec.ts` (mocked S3 client), `test/storage.int-spec.ts` (real MinIO on override ports, skipped with a clear message if unreachable).

**Interfaces:**
- Produces: `StorageService.createUploadTarget(key: string, opts: {maxBytes: number; contentType: string; expiresSeconds?: number}): Promise<{url: string; fields: Record<string,string>}>` (presigned POST with `content-length-range` 1..maxBytes and exact content-type condition), `head(key): Promise<{size: number; contentType?: string} | null>`, `sniff(key): Promise<{mime: string; ext: string} | null>` (ranged GET of the first 4100 bytes + `file-type`), `createDownloadUrl(key, expiresSeconds = 300, filename?)`, `delete(key)`, `ensureBucket()` (private, no public policy). Keys are server-generated `docs/{userId}/{uuid}.{ext}` — never client-supplied names.
- [ ] **Step 1:** Unit with mocked client: key format; presign conditions contain size range and content type; download URL expiry ≤ 300; `sniff` returns `image/jpeg` for JPEG magic bytes and `null` for a text body; `delete` called with the key. Int: upload a real JPEG fixture through the presigned POST, `head` size matches, `sniff` → jpeg; upload a text file named `.jpg` → sniff `null`; oversize upload rejected by the presigned policy (HTTP 4xx).
- [ ] **Step 2:** Implement with `@aws-sdk/client-s3` and `@aws-sdk/s3-presigned-post`, `forcePathStyle` from env. Commit.

### Task 12: Documents module (user side)

**Files:** Create `apps/api/src/documents/{documents.module.ts,document.schema.ts,documents.service.ts,document-requirements.ts,documents.controller.ts}`; Test `test/document-requirements.spec.ts`, `test/documents.int-spec.ts`.

**Interfaces:**
- Produces: `DocumentType = 'profile_photo'|'national_card'|'coaching_certificate'|'education_certificate'|'club_license'|'club_stamp'|'establishment_notice'|'representative_letter'|'referee_certificate'|'other'`; `requiredDocuments(role): DocumentType[]` per v1.1 §5-3 (student: photo; trainer: photo, national_card, coaching_certificate; club_manager: photo, national_card, club_license, club_stamp; organization: national_card, establishment_notice, representative_letter; referee: photo, national_card, referee_certificate) and `optionalDocuments(role)`; `document` schema `{ownerId, type, objectKey, declaredMime, size, status: 'pending_upload'|'uploaded'|'rejected_content'|'approved'|'rejected', rejectReason?, reviewedBy?, reviewedAt?}`; endpoints (authenticated, owner only; allowed for `unverified`/`pending_review`/`rejected`): `POST /api/documents/upload-url {type, fileName, size, mime}` → `{documentId, upload: {url, fields}}` (validates type allowed for the role, size/mime against settings, replaces an existing non-approved document of the same type), `POST /api/documents/:id/complete` (HEAD size ≤ limit, sniff mime ∈ allowed and matches declared family, else delete object + mark `rejected_content` + 422 `DOCUMENT_CONTENT_INVALID`), `GET /api/documents` (mine, no URLs), `DELETE /api/documents/:id` (not when approved). Stale `pending_upload` documents older than 24 h are purged by a scheduled cleanup job (unit-tested function `purgeStaleUploads(now)`).
- [ ] **Step 1:** Tests: requirements table per role (exact lists above); limits come from settings (change the setting → new limit applies); wrong-type for role → 403 `DOCUMENT_TYPE_NOT_ALLOWED`; oversize declared → 422 `DOCUMENT_TOO_LARGE`; a text file uploaded as `.jpg` → `complete` returns 422 and the object no longer exists in storage (Review Focus 4); user B cannot `complete`/delete user A's document (404, not 403, to avoid enumeration); re-upload replaces and deletes the old object.
- [ ] **Step 2:** Implement. Commit.

### Task 13: Admin users API + staff seeding

**Files:** Create `apps/api/src/admin/admin-users.controller.ts`, `apps/api/scripts/seed-admin.ts`; Test `test/admin-users.int-spec.ts`.

**Interfaces:**
- Produces: `GET /api/admin/users?role=&status=&provinceId[]=&cityId[]=&sportId[]=&q=&page=&pageSize=` (filters AND together; multi-value arrays OR within a filter; `q` matches name/mobile/national ID prefix; response `{items:[{id, fullName, role, status, maskedNationalId, mobile, province, city, sport, createdAt}], total, page, pageSize}`; max pageSize 100), `GET /api/admin/users/:id` (full record incl. full national ID + profile + document list; writes audit `user.view_full`), `POST /api/admin/users/:id/status {to, reason}` (reason required for reject/suspend/block; uses the state machine; revokes sessions on suspend/block; audit), `PATCH /api/admin/users/:id` (edit allowed profile fields; audited with before/after keys only, not values of secrets). Permissions: `users_admin`, `super_admin` (policy table extended with `manage_users`). `pnpm --filter api seed:admin` creates/updates the initial `super_admin` from `INITIAL_ADMIN_*` env (refuses to run without a password ≥ 12 chars; idempotent; never logs the password).
- [ ] **Step 1:** Tests: filters AND semantics (province+sport+status combos with seeded users); pagination bounds; unauthorised roles 403; masked ID in list, full in detail + audit row; suspend revokes sessions (previously valid token → 401 next call); illegal transition → 409; `seed:admin` twice → one user; weak password refused.
- [ ] **Step 2:** Implement. Commit.

### Task 14: Admin documents review API and approval logic

**Files:** Create `apps/api/src/admin/admin-documents.controller.ts`; extend `documents.service.ts`, `users.service.ts`; Test `test/admin-documents.int-spec.ts`.

**Interfaces:**
- Produces: `GET /api/admin/documents?status=uploaded&role=&provinceId[]=&sportId[]=&page=` (queue), `GET /api/admin/documents/:id/url` (signed 5-minute URL; audit `document.view`), `POST /api/admin/documents/:id/approve`, `POST /api/admin/documents/:id/reject {reason}` (reason ≥ 5 chars). `DocumentsService.evaluateAccount(userId)`: when every `requiredDocuments(role)` is `approved` and the user is `pending_review` → `approved` (SMS-03 event emitted via an `AccountEvents` interface — no-op until Task 16); any rejection → user `rejected` with the reason copied to the history (SMS-04 event). Students auto-approve: when the student's profile photo passes `complete` validation and registration is submitted, status goes to `approved` immediately (v1.1 SLA "فوری"). Resubmission: `POST /api/registration/resubmit` (Task 15) moves `rejected` → `pending_review` only if all required docs are present and `uploaded`.
- [ ] **Step 1:** Tests: approving all required docs of a trainer flips `pending_review`→`approved` exactly once (concurrent approvals of the last two documents → one transition, no error); one rejection → `rejected` with reason visible to the user via `GET /api/auth/me` (`statusReason`); reject without reason → 400; wrong role → 403; the URL endpoint writes audit; student auto-approval.
- [ ] **Step 2:** Implement with an atomic conditional update for the status flip. Commit.

---

## PART C — Registration

### Task 15: Registration API

**Files:** Create `apps/api/src/registration/{registration.module.ts,registration.controller.ts,registration.service.ts,dto/*.ts}`; Test `test/registration.int-spec.ts`, `test/registration-dto.spec.ts`.

**Interfaces:**
- Produces (public, rate-limited per IP): `POST /api/registration/start` body `{role, firstName, lastName, nationalId, birthDate(ISO), gender, mobile, password, passwordConfirm, provinceId, cityId, sportId, acceptTerms: true, roleFields: {...}}` → creates the user in `unverified` (hash password, profile doc), sends the registration OTP (`purpose: 'registration'`), returns `{registrationToken, expiresInSeconds}` where the token is a JWT with `scope: 'registration'` (1 h) usable only for the document endpoints and the registration endpoints (the guard accepts `scope` tokens on routes marked `@RegistrationScope()`); `POST /api/registration/verify-otp {code}` (token) → marks mobile verified; `POST /api/registration/submit` (token) requires verified mobile + all required documents `uploaded` (content-validated) → `pending_review` (students → `approved`), returns `{status}`; `POST /api/registration/resubmit` (normal bearer, `rejected` users). Validation: digits normalised first; national ID checksum; mobile pattern; password strength + confirmation match; province exists, `cityId` belongs to `provinceId`, sport active; `roleFields` validated per role (required fields from v1.1 `10` §5-3; e.g. club license `expiresAt` must be in the future); role cannot be an admin role; duplicate national ID/mobile → 409; an `unverified` user with the same national ID older than 24 h is purged by the cleanup job.
- [ ] **Step 1:** Tests: happy path per role (5) using the fake SMS sender to read the OTP; Persian-digit input accepted and stored Latin; every validation failure returns the right `code` and field in `details`; **concurrent duplicate start (10 parallel) → exactly one 201 and nine 409** (Review Focus 1); city/province mismatch rejected; admin role rejected; `submit` before OTP → 409 `MOBILE_NOT_VERIFIED`; `submit` with a missing required document → 409 `DOCUMENTS_MISSING` listing the missing types; the registration token cannot call `GET /api/panel/*` (403); rate limit on `start`.
- [ ] **Step 2:** Implement. Commit.

---

## PART D — SMS

### Task 16: SMS module (queue, providers, quiet hours, caps, log) and event wiring

**Files:** Create `apps/api/src/sms/*`; modify `otp.service.ts` wiring, `documents.service.ts` (account events), registration; Test `test/sms-rules.spec.ts`, `test/sms.int-spec.ts`, `test/kavenegar.provider.spec.ts`.

**Interfaces:**
- Produces: `SmsProvider.send(msg: {to: string; templateCode: string; text: string; token?: string}): Promise<{providerMessageId?: string}>`; `KavenegarProvider` (HTTP `GET https://api.kavenegar.com/v1/{key}/verify/lookup.json` for OTP template and `sms/send.json` for plain text; injectable `fetch`; key from env, never logged); `FakeSmsProvider` (default when `SMS_PROVIDER=fake`; keeps messages in memory + `sms_log`); `SmsService.send(code: SmsEventCode, to: string, params: Record<string,string>, opts?: {userId?: string; dedupeKey?: string; now?: Date}): Promise<'queued'|'skipped_cap'|'skipped_opt_out'|'deduped'>`; `decideSchedule(code, now): {sendAt: Date}` (pure: OTP immediate; others inside 08:00–22:00 Tehran else next 08:00); BullMQ queue `sms` with attempts 3 + exponential backoff; `sms_log {eventCode, to, userId, status, dedupeKey, scheduledFor, sentAt, providerMessageId, attempts, error}` (unique sparse index on `dedupeKey`); per-recipient-per-code daily caps from settings (`SMS-01` 1, `SMS-02` 5, …). Wiring: SMS-01 after `submit`, SMS-02 for OTP (`OtpSender` implementation), SMS-03/04 on approve/reject events, template text from settings with `{param}` substitution (missing param → error, not blank).
- [ ] **Step 1:** Pure tests: `decideSchedule` for 07:59, 08:00, 21:59, 22:00 and 23:30 Tehran (fixed +03:30) and OTP always immediate; template substitution (missing param throws); SMS-07 default text is the corrected one. Int: cap enforced (2nd SMS-03 same day → `skipped_cap`, logged); user with `smsInformational=false` → `skipped_opt_out` except SMS-02 which is always sent; duplicate `dedupeKey` → `deduped`; provider failure retries 3 times then `failed` logged; after approving a trainer's last document the log has one SMS-03 row. Kavenegar provider test with injected fetch asserts URL/params and that the API key never appears in the thrown error text.
- [ ] **Step 2:** Implement; processor runs in the API process for now (separate worker later). Commit.

---

## PART E — Palette and admin web

### Task 17: v1.1 palette swap (tokens), contrast gate

**Files:** Modify `design/tokens.json`, `design/build-tokens.mjs` (if needed), generated `apps/admin/src/styles/tokens.css`, `apps/mobile/lib/core/design_tokens.dart`, `apps/admin/src/index.css`, `apps/admin/src/components/ui/badge.tsx`, `apps/mobile/lib/core/app_theme.dart`, `apps/admin/src/styles/tokens.test.ts`; update `design/reference/README.md` noting the palette change.

**Interfaces:** Tokens use the v1.1 palette: `primary #0B3D91`, `secondary #00A3A3`, `accent #F5A623`, `background #F7F9FC`, `surface #FFFFFF`, `foreground #1A1F36`, `muted-foreground #6B7280`, `success #1E9E5A`, `danger #D93025`, `warning #E8A317`, plus derived tokens required by the contrast rules in the integration spec §1B: `accent-foreground #1A1F36`, `warning-foreground #1A1F36`, `primary-foreground #FFFFFF`, `success-text` (darkest needed ≥ 4.5:1 on white and on background, derived by the implementer by darkening `#1E9E5A` until it passes and recording both values), `*-soft` fills with `*-soft-foreground`. Keep Claude Design's radii, spacing, font sizes and shadows unchanged.
- [ ] **Step 1:** Extend `tokens.test.ts` `$pairs` to cover every foreground/background pair the integration spec lists (including primary on background, white on primary, dark on accent, dark on warning, muted on background/surface, success-text on surface/background, danger on surface) at ≥ 4.5:1 and keep the CSS/Dart parity assertions. Run → FAIL (palette not swapped).
- [ ] **Step 2:** Swap values; regenerate (`pnpm tokens:build`); badge variants: warning = `bg-warning text-warning-foreground`, success = `bg-success text-success-foreground` only if ≥ 4.5:1 else the soft variant; never white text on teal/accent/warning. Fix any component using a failing pair. Run admin tests/build and Flutter tests/analyze. Commit `feat(design): v1.1 brand palette with contrast gate`.

### Task 18: Admin foundation — routing, API client, auth, layout, shared states

**Files:** Create under `apps/admin/src/`: `app/{router.tsx,providers.tsx,layout.tsx,nav.ts}`, `api/{client.ts,errors.ts}`, `features/auth/{AuthProvider.tsx,LoginPage.tsx,useAuth.ts}`, `components/{empty-state.tsx,error-state.tsx,forbidden.tsx,data-table.tsx}`; modify `App.tsx`/`main.tsx`; Test `features/auth/auth.test.tsx`, `app/router.test.tsx`, `components/states.test.tsx`.

**Interfaces:**
- Produces: `apiClient` (from `@sakko/contract`) configured with `credentials: 'include'`, header `x-sakko-client: admin-web` on every request and `x-requested-with: sakko-admin` on unsafe methods; `ApiError` (parses `{code,message,details}`); 401 → try one refresh then redirect to `/login`; `AuthProvider` (`user`, `login(nationalId, password)`, `logout()`), `RequireAuth`/`RequireRole` route wrappers (403 → `<Forbidden/>`), left (RTL start) sidebar from `nav.ts` filtered by role permissions; `<EmptyState title description actionLabel onAction/>` (text + one action, checklist #34), `<ErrorState onRetry/>`, `<Forbidden/>`; `<DataTable columns rows loading empty page pageSize total onPageChange/>` (RTL-correct, mobile-width scroll box); login page uses Persian copy, normalises digits on input, shows server error `message`.
- [ ] **Step 1:** Tests (Vitest + Testing Library, `fetch` stubbed): login success stores user and navigates; login failure shows the Persian `message`; unauthenticated visit to `/users` redirects to `/login`; a `support`-role user visiting `/settings` sees `<Forbidden/>`; `<DataTable>` with `rows=[]` renders `<EmptyState>` with an action (never an empty table); a 401 on a data call triggers exactly one refresh attempt; unsafe request carries both headers (inspect stub); physical-direction class lint test (grep) still passes.
- [ ] **Step 2:** Implement; use logical Tailwind utilities only. Commit.

### Task 19: Admin users screens

**Files:** Create `apps/admin/src/features/users/{UsersPage.tsx,UserDetailPage.tsx,filters.tsx,useUsers.ts}`; Test `features/users/users.test.tsx`.

**Interfaces:** Uses Task 13 endpoints. Users table columns: name, role, status badge, masked national ID, mobile, province, city, sport, created (Jalali via `toJalali`). Filters: role, status, province (multi), city (multi, enabled after province), sport (multi), search; filters sync to the URL query. Detail page: full record, documents summary, status history, actions (approve/reject/suspend/block/reactivate) with a reason dialog (required when needed) and confirmation.
- [ ] **Step 1:** Tests: filter changes call the API with the right query (province+sport arrays); city select disabled until a province is chosen and cleared when the province changes (checklist #16/#18); status action opens a dialog, blocks submit without reason, then posts and refreshes; masked ID in list, full ID only on detail; empty result shows `EmptyState`; error shows `ErrorState` with retry.
- [ ] **Step 2:** Implement. Commit.

### Task 20: Admin documents review screens

**Files:** Create `apps/admin/src/features/documents/{DocumentsQueuePage.tsx,DocumentViewer.tsx}`; Test `features/documents/documents.test.tsx`.

**Interfaces:** Queue (filters: role, province, sport, status), viewer fetches the 5-minute signed URL only when opened (never prefetched), renders images inline / PDFs in an `<object>`-free link opened in a new tab with `rel="noopener noreferrer"`, approve button, reject dialog with required reason ≥ 5 chars; shows the user's required-vs-submitted checklist.
- [ ] **Step 1:** Tests: viewer requests the URL on open only; reject without reason disabled; successful approve updates the row; expired-URL (403/410 on load) shows a "refresh link" action that refetches. **Step 2:** Implement. Commit.

### Task 21: Admin catalog and settings screens

**Files:** Create `apps/admin/src/features/catalog/{SportsPage.tsx,CitiesPage.tsx}`, `features/settings/{SettingsPage.tsx,DocumentLimitsForm.tsx,SmsTemplatesForm.tsx}`; Test `features/catalog/catalog.test.tsx`, `features/settings/settings.test.tsx`.

**Interfaces:** Sports list with add/edit/toggle active (no hard-coded list); cities editor per province; settings: document limits (per type MB and formats), OTP/SMS limits, SMS templates with live `{param}` validation (unknown params flagged), contact info fields (empty allowed), app minimum version per platform. Zod schemas mirror the server's.
- [ ] **Step 1:** Tests: toggling a sport calls the API and updates the row; invalid limit (0, negative, unknown mime) blocked client-side with Persian message; SMS template with unknown `{foo}` flagged; server 403 shows `Forbidden`. **Step 2:** Implement. Commit.

---

## PART F — Flutter app

### Task 22: Flutter foundations — API client, token store, router, shell, shared states

**Files:** Create under `apps/mobile/lib/`: `core/{api_client.dart,token_store.dart,errors.dart,env.dart}`, `app_router.dart`, `shared/{empty_state.dart,error_state.dart,forbidden_screen.dart,app_scaffold.dart}`, `features/legal/{about_screen.dart,terms_screen.dart}`, `features/version/version_policy.dart`; modify `app.dart`, `main.dart`, `pubspec.yaml`; Test `test/{api_client_test.dart,token_store_test.dart,router_test.dart,shared_states_test.dart,version_policy_test.dart}`.

**Interfaces:**
- Produces: `ApiClient` (Dio; base URL from `--dart-define=API_BASE_URL`, default `http://10.0.2.2:3000/api`; adds `Authorization: Bearer`; on 401 `TOKEN_EXPIRED` performs one refresh through `TokenStore` then retries, single-flight; maps `{code,message}` to `ApiException(code, message)` — Persian `message` shown to users); `TokenStore` interface with `FlutterSecureStorage` implementation + in-memory fake for tests; go_router with `redirect` based on session state (`unauthenticated → /login`, `unverified/pending_review → /status`, `approved → /home`); `AppScaffold` (app bar with logo placeholder text «سکو» + slogan «محل پرتاب به قله‌های قهرمانی» under it per v1.1, drawer: Home/Coaches/Clubs/Certificates/Club180/Shop/About/Contact entries — entries whose screens do not exist yet navigate to a `ComingSoon` placeholder that states the feature and phase, never fake content); `EmptyState`, `ErrorState(onRetry)`, `ForbiddenScreen` (403 with «بازگشت به داشبورد»); `VersionGate` wired inside `MaterialApp.router`'s builder (so `Directionality` exists), fetching `GET /api/app/version-policy` and failing open on error (Phase 0 rule); current version from `package_info_plus`.
- [ ] **Step 1:** Tests with a fake Dio adapter: bearer header attached; 401 `TOKEN_EXPIRED` → exactly one refresh then the original request retried and succeeds; refresh failing → tokens cleared and router goes to `/login`; concurrent 3 requests during refresh trigger only one refresh; `ApiException` carries code and Persian message; router redirects per session state; `EmptyState` shows text + one button, `ErrorState` calls retry, `ForbiddenScreen` shows the button; `VersionGate` inside the app shows the update screen RTL (assert `Directionality` rtl) when below min and passes when equal or on fetch error.
- [ ] **Step 2:** Add packages with `flutter pub add dio flutter_secure_storage package_info_plus` using the per-command mirror env vars from CLAUDE.md; keep `pubspec.lock` hosted urls at `https://pub.dev` after the add (rewrite and verify with `cmp`). Implement. `flutter test --no-pub`, `flutter analyze --no-pub`. Commit.

### Task 23: Flutter input rules, login, OTP

**Files:** Create `lib/core/input_rules.dart`, `lib/features/auth/{login_screen.dart,otp_screen.dart,auth_controller.dart}`; Test `test/input_rules_test.dart` (reads `packages/vectors/*.json` relative to the repo root), `test/login_test.dart`.

**Interfaces:** `normalizeDigits`, `isValidIranianNationalId`, `isValidIranMobile`, `isStrongPassword`, `maskNationalId` — identical behaviour to Task 3 and tested against the **same vector files**; `AuthController` (Riverpod `AsyncNotifier`) with `login(nationalId, password)`, `requestOtp(mobile)`, `verifyOtp(mobile, code)`, `logout()`, `restoreSession()` on app start. Login screen: two tabs (password / OTP), inputs normalise digits as typed, field errors in Persian, loading/disabled states, server `message` shown, resend countdown from `resendAfterSeconds`.
- [ ] **Step 1:** Vector-driven tests (every vector in both files) + widget tests: invalid national ID shows an inline Persian error without a network call; successful login stores tokens and routes by status; wrong password shows the server message; OTP resend button disabled during countdown (fake async). **Step 2:** Implement; commit.

### Task 24: Flutter registration wizard

**Files:** Create `lib/features/registration/{registration_flow.dart,role_picker_screen.dart,common_fields_screen.dart,role_fields/{student,trainer,club_manager,organization,referee}_form.dart,documents_screen.dart,otp_step.dart,terms_step.dart,submit_step.dart,geo_repository.dart,upload_service.dart,registration_state.dart}`; Test `test/registration_*_test.dart`.

**Interfaces:** Step 0 role cards (five cards with the one-line descriptions from v1.1 `10`; role locked after selection, back to step 0 allowed). Common fields with dependent province→city (city disabled until province; changing province clears city; searchable city picker; data from `GET /api/geo/*`, never hard-coded), sport dropdown from `GET /api/sports`. Role-specific forms per v1.1 `10` §5-3. Documents step: pick image/file, validate size/format against `GET /api/settings/public` limits **before** upload, request `upload-url`, POST multipart to the presigned target with progress, call `complete`, show server rejection messages; documents are uploaded in this flow, not later (checklist #14). Then OTP step, terms checkbox (terms text screen from `terms_screen.dart`), submit → status screen. State survives app backgrounding (persist draft without password or documents' bytes). Uses the registration token for the document/registration endpoints.
- [ ] **Step 1:** Widget tests with fake repositories: city picker disabled until province; province change clears city; each role form shows exactly its required fields and blocks "next" until valid; documents step rejects an oversize or wrong-format pick locally with the Persian message; missing required document blocks submit and names the missing types; upload failure shows retry; role cannot be changed after step 0 except via explicit back; a 409 `NATIONAL_ID_TAKEN` shows the inline message on the national-ID field.
- [ ] **Step 2:** Add `image_picker`/`file_picker` via the mirror procedure; implement; analyze/test; commit.

### Task 25: Flutter status screens and role homes

**Files:** Create `lib/features/home/{status_screen.dart,student_home.dart,trainer_home.dart,club_home.dart,org_home.dart,referee_home.dart,home_router.dart}`; Test `test/home_*_test.dart`.

**Interfaces:** `StatusScreen` for `unverified` (resume registration), `pending_review` («مدارک شما در حال بررسی است», expected SLA from v1.1 table, access limited to dashboard/profile), `rejected` (shows `statusReason`, button to fix and resubmit documents), `suspended`/`blocked` (message + support contact from settings, logout). Role homes call `GET /api/panel/<role>/home` and render `profileSummary` + section tiles from `sections` (each tile → `ComingSoon` stating its phase; student 11 tiles, club 9, org 9, referee 7); 403 → `ForbiddenScreen`; network error → `ErrorState`; empty sections never possible but handled.
- [ ] **Step 1:** Tests: each status renders its screen; rejected shows the reason and resubmit action; student home shows 11 tiles, referee 7, club 9, org 9 (counts from `sections`); wrong-role 403 shows `ForbiddenScreen`; logout clears tokens. **Step 2:** Implement; commit.

---

## PART G — Integration, CI, report

### Task 26: Integration CI, end-to-end smoke, docs, Phase 1 report

**Files:** Modify `.github/workflows/ci.yml`, `CLAUDE.md`, `scripts/check-claude-workspace.mjs` expectations, `docs/superpowers/specs/2026-11-13-v1.1-integration.md` (tracker statuses); Create `scripts/smoke-phase1.mjs`, `docs/reports/phase1.md`.

- [ ] **Step 1:** CI: add job `api-int` (services: `redis:7`; a Mongo container started with `--replSet rs0` and initiated in a step; MinIO via `docker run` with the pinned image if pullable on the runner, else the job runs integration tests with storage tests skipped and the report says so) running `pnpm --filter api test:int`; add `mobile` job unchanged; keep existing jobs green.
- [ ] **Step 2:** `scripts/smoke-phase1.mjs` (Node, no deps; needs infra + API running): seeds the admin, registers a trainer through the HTTP API (fake SMS provider exposes the OTP through a dev-only `GET /api/dev/last-sms` route enabled only when `NODE_ENV=development` and `SMS_PROVIDER=fake`), uploads three small generated image fixtures through the presigned flow, completes, submits, logs in as admin (cookie mode), approves the documents, and verifies the trainer then reaches `/api/panel/trainer/home` with 200 and `/api/panel/student/home` with 403. Prints PASS/FAIL per step.
- [ ] **Step 3:** Run the full verification set (all Phase 0 gates + `test:int` + smoke) fresh; update the tracker in the integration spec (items 3, 4, 5–9 where delivered in Flutter shell, 13–17, 20–22 shell-level only, 15, 16, 17, 29 partial (SMS-01..04), 30, 33, 34, 35 as actually achieved — mark honestly ◐ where partial); update `CLAUDE.md` (new commands: `test:int`, `seed:geo`, `seed:admin`, smoke); write `docs/reports/phase1.md` in the required report format with real outputs, remaining risks, deferred minors, and Phase 2 prerequisites. Do not start Phase 2 without user confirmation.
- [ ] **Step 4:** Commit `docs: phase 1 report`.
