# SEKO Plan 1 — Foundation & Backend Core Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A running pnpm monorepo with Mongo + Redis in Docker, a shared validation package, and a NestJS API that supports account creation, password/OTP login, role-registration submission with document upload, and Super Admin approval/rejection/correction.

**Architecture:** pnpm workspace with `apps/api` (NestJS + Mongoose + ioredis), `packages/shared` (zod schemas/enums used by api now and web later). External services (SMS, storage) sit behind injectable adapter interfaces with mock/local implementations. Domain events via `@nestjs/event-emitter` so later plans (notifications) subscribe without touching these modules.

**Tech Stack:** Node 24, pnpm 11, TypeScript (strict), NestJS (latest), Mongoose, ioredis, zod, `@node-rs/argon2`, `@nestjs/jwt`, multer, `file-type`, Jest + supertest (api), Vitest (shared), Docker (mongo:8, redis:7-alpine).

**Spec:** `docs/superpowers/specs/2026-11-16-seko-platform-design.md` (read it, and `UXUI Images/Jp.txt` §registration_system, §main_administration).

## Global Constraints

- Install every dependency at `@latest`; TypeScript `strict: true` everywhere.
- All API routes under `/api/v1`. JSON errors: `{ statusCode, code, message }` where `message` is Persian user-facing text and `code` is a stable English SCREAMING_SNAKE id.
- Roles (exact): `coach`, `student`, `club_manager`, `parent`, `legal_entity`, `super_admin`.
- Registration statuses (exact): `pending`, `approved`, `rejected`, `correction_required`.
- Mobile numbers stored normalized as `09XXXXXXXXX` (11 ASCII digits). All incoming digits normalized from Persian (۰-۹) and Arabic-Indic (٠-٩) to ASCII before validation.
- Persian text stored normalized: Arabic `ي`→`ی`, `ك`→`ک`.
- Uploads: images JPG/PNG, documents PDF/JPG/PNG, max 5 MB; type checked by magic bytes, not extension.
- Tests run against Docker services: Mongo DB name `seko_test`, Redis logical DB 15. Each test file drops its collections in `beforeEach`.
- Not a git repo yet — Task 1 runs `git init`. Commit after every task.

## Review Focus

1. Persian/Arabic digits typed into mobile, national ID, coach code (`۰۹۱۲…`) → accepted and normalized, not "invalid". (Task 2 tests)
2. Searching coach name with Arabic `ي`/`ك` must find "علی رضایی". (Task 7 test)
3. Submitting a second application for the same role while one is `pending`/`correction_required` → 409 `APPLICATION_EXISTS`, not a duplicate. (Task 7 test)
4. A file renamed `virus.exe → doc.pdf` → 415 `UNSUPPORTED_FILE`. (Task 6 test)
5. OTP brute force: after 5 wrong codes the code is burned → 429 `OTP_LOCKED` even with the right code. (Task 4 test)

---

## File Structure

```
package.json, pnpm-workspace.yaml, docker-compose.yml, .gitignore, .env.example, tsconfig.base.json
packages/shared/src/
  index.ts            re-exports
  enums.ts            Role, RegistrationStatus, ClubStatus (all 10 from Jp.txt)
  normalize.ts        toAsciiDigits, toPersianDigits, normalizePersianText, normalizeMobile
  validators.ts       isValidIranNationalId, mobileSchema, nationalIdSchema
  registration.ts     per-role zod schemas + discriminated union RoleApplicationInput
apps/api/src/
  main.ts, app.module.ts
  config/env.ts                       zod-validated env
  common/errors.ts                    AppException(code, message, status)
  common/redis.module.ts              REDIS provider (ioredis)
  health/health.controller.ts
  users/user.schema.ts, users.service.ts
  auth/auth.module.ts, auth.controller.ts, auth.service.ts, otp.service.ts,
       jwt.guard.ts, roles.guard.ts, roles.decorator.ts, current-user.decorator.ts
  sms/sms.provider.ts (interface + SMS_PROVIDER token), mock-sms.provider.ts
  reference/reference.controller.ts, data/provinces.json, data/disciplines.json
  files/file.schema.ts, files.service.ts, files.controller.ts, storage.adapter.ts, local-storage.adapter.ts
  registrations/application.schema.ts, registrations.service.ts,
       registrations.controller.ts, admin-registrations.controller.ts, coaches.controller.ts
  seed/seed.ts
apps/api/test/  *.e2e-spec.ts, test-app.ts (bootstraps app against seko_test)
```

---

### Task 1: Monorepo, Docker services, API skeleton with health check

**Files:**
- Create: root files above, `apps/api` via `pnpm dlx @nestjs/cli@latest new api --package-manager pnpm --skip-git` inside `apps/`, `apps/api/src/config/env.ts`, `apps/api/src/common/redis.module.ts`, `apps/api/src/health/health.controller.ts`, `apps/api/test/test-app.ts`, `apps/api/test/health.e2e-spec.ts`

**Interfaces:**
- Produces: `createTestApp(): Promise<{ app: INestApplication; http: SuperTest; mongo: Connection; redis: Redis; close(): Promise<void> }>` in `test/test-app.ts`; injection token `REDIS` (ioredis instance); `env` object with `MONGO_URI, REDIS_URL, JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, UPLOAD_DIR, SUPER_ADMIN_MOBILE, SUPER_ADMIN_PASSWORD, NODE_ENV`.

- [ ] **Step 1:** `git init`; root `package.json` (private, scripts `dev`, `test`, `build` that run `pnpm -r`), `pnpm-workspace.yaml` (`apps/*`, `packages/*`), `.gitignore` (node_modules, dist, .env, uploads), `docker-compose.yml` with `mongo:8` (port 27017, volume `mongo-data`) and `redis:7-alpine` (port 6379). `docker compose up -d`.
- [ ] **Step 2:** Scaffold Nest app; set global prefix `api/v1`; `ValidationPipe` not used (zod validates). Write `test/health.e2e-spec.ts`: `GET /api/v1/health` → 200 `{ mongo: 'up', redis: 'up' }`.
- [ ] **Step 3:** Run `pnpm --filter api test:e2e` → FAIL (404).
- [ ] **Step 4:** Implement env (zod, fail fast on missing), Mongoose root connection, `RedisModule` (global), `HealthController` pinging both.
- [ ] **Step 5:** Run e2e → PASS. Commit `chore: monorepo, docker services, api health`.

### Task 2: `packages/shared` — enums, normalization, validators, registration schemas

**Files:** Create `packages/shared/*` (Vitest), test `packages/shared/src/*.test.ts`

**Interfaces:**
- Produces: `toAsciiDigits(s: string): string`, `toPersianDigits(s: string | number): string`, `normalizePersianText(s: string): string`, `normalizeMobile(s: string): string | null`, `isValidIranNationalId(s: string): boolean`, `mobileSchema`, `nationalIdSchema` (zod, preprocess with normalization), enums `Role`, `RegistrationStatus`, `ClubStatus`, and `RoleApplicationInput` = zod discriminated union on `role` with fields exactly per Jp.txt:
  - coach: firstName, lastName, nationalId, photoFileId, certificateFileId, disciplines (1–3 ids), provinceId, cityId, termsAccepted: literal(true)
  - student: firstName, lastName, nationalId, photoFileId, coachCode, termsAccepted
  - club_manager: firstName, lastName, nationalId, photoFileId, licenseFileId, provinceId, cityId, termsAccepted
  - parent: firstName, lastName, nationalId, relation: 'father'|'mother', studentName, disciplineId, provinceId, cityId, termsAccepted
  - legal_entity: firstName, lastName, nationalId, photoFileId, organizationName, position, appointmentFileId, provinceId, cityId, termsAccepted
  - optional for all: nationalCardFileId (board 03 "کارت ملی (اختیاری)")
- Package builds to `dist` (tsup) and is consumed as `@seko/shared`.

- [ ] **Step 1: Failing tests**
```ts
expect(toAsciiDigits('۰۹۱۲٣')).toBe('09123');
expect(normalizeMobile('۰۹۱۲ ۴۵۶ ۷۸۹۰')).toBe('09124567890');
expect(normalizeMobile('+989124567890')).toBe('09124567890');
expect(normalizeMobile('0912')).toBeNull();
expect(normalizePersianText('علي رضايي')).toBe('علی رضایی');
expect(isValidIranNationalId('0499370899')).toBe(true);   // valid checksum
expect(isValidIranNationalId('1111111111')).toBe(false);  // all-same rejected
expect(isValidIranNationalId('۰۴۹۹۳۷۰۸۹۹')).toBe(true);
expect(RoleApplicationInput.safeParse({ role: 'coach', ...validCoach, disciplines: ['a','b','c','d'] }).success).toBe(false);
expect(RoleApplicationInput.safeParse({ role: 'student', ...validStudent, termsAccepted: false }).success).toBe(false);
```
- [ ] **Step 2:** `pnpm --filter @seko/shared test` → FAIL.
- [ ] **Step 3:** Implement. National ID algorithm: 10 digits, not all equal, `s = Σ d[i]*(10-i) for i<9`, `r = s % 11`, valid iff `(r < 2 && d[9] == r) || (r >= 2 && d[9] == 11 - r)`.
- [ ] **Step 4:** Tests PASS. Commit `feat(shared): enums, normalization, validators, role schemas`.

### Task 3: Users + password auth + JWT refresh rotation + RBAC guards

**Files:** `users/*`, `auth/*` (except otp), `test/auth.e2e-spec.ts`

**Interfaces:**
- Produces:
  - `User` doc: `{ _id, mobile (unique), passwordHash?, firstName?, lastName?, roles: { role: Role; status: RegistrationStatus; applicationId?: ObjectId; coachCode?: string }[], activeRole?: Role, createdAt }`
  - `UsersService.findByMobile(mobile)`, `.create({ mobile, password? })`, `.addOrUpdateRole(userId, entry)`
  - Routes: `POST /auth/register {mobile,password}` → 201 tokens (requires prior OTP verification token — see Task 4; in this task accept and add the OTP check in Task 4), `POST /auth/login {mobile,password}`, `POST /auth/refresh` (cookie `seko_rt`), `POST /auth/logout`, `GET /auth/me`, `POST /auth/active-role {role}`
  - Token response: `{ accessToken: string; user: MeDto }`, refresh in httpOnly cookie `seko_rt` (path `/api/v1/auth`, SameSite=Lax). Access TTL 15m, refresh TTL 30d.
  - Refresh store: Redis key `rt:{userId}:{tokenId}` with TTL; rotation deletes old id; reuse of a deleted id deletes all `rt:{userId}:*` (theft detection).
  - `JwtAuthGuard` (global, `@Public()` to opt out), `@Roles(...roles)` + `RolesGuard` (passes only if user has that role with status `approved`), `@CurrentUser()`.
  - Seed of super admin from env on boot (idempotent) with role `super_admin` approved.

- [ ] **Step 1: Failing e2e tests:** login with wrong password → 401 `INVALID_CREDENTIALS`; login with `'۰۹۱۲۴۵۶۷۸۹۰'` works for user created as `09124567890`; refresh returns new access token and old refresh cookie then fails 401; reusing old refresh kills the new one too; `GET /admin/ping` (test-only route) → 403 for normal user, 200 for super admin.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement (argon2id via `@node-rs/argon2`).
- [ ] **Step 4:** PASS. Commit `feat(api): users, password auth, refresh rotation, RBAC`.

### Task 4: OTP via SMS adapter (signup verification + OTP login)

**Files:** `auth/otp.service.ts`, `sms/*`, `test/otp.e2e-spec.ts`

**Interfaces:**
- Produces: `interface SmsProvider { sendOtp(mobile: string, code: string): Promise<void> }`, token `SMS_PROVIDER`; `MockSmsProvider` logs to console and, when `NODE_ENV!=='production'`, stores `dev:last-otp:{mobile}` in Redis (tests read it).
- Routes: `POST /auth/otp/request {mobile, purpose: 'signup'|'login'}` → 204; `POST /auth/otp/verify {mobile, code, purpose}` → signup: `{ signupToken }` (JWT 10m) ; login: tokens like `/auth/login`. `POST /auth/register` now requires `signupToken` matching mobile.
- Rules: 6-digit code, TTL 2 min (`otp:{purpose}:{mobile}`), resend cooldown 60s (`otp:cd:{mobile}`) → 429 `OTP_COOLDOWN`, max 5 requests/hour, max 5 wrong attempts then code deleted → 429 `OTP_LOCKED`. `login` purpose for unknown mobile → 204 anyway (no account enumeration) but no SMS sent.

- [ ] **Step 1: Failing tests:** happy signup path (request → read dev code → verify → register); second request within 60s → 429 `OTP_COOLDOWN`; 5 wrong codes then correct → 429 `OTP_LOCKED`; OTP login returns tokens.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. Commit `feat(api): otp signup and login with sms adapter`.

### Task 5: Reference data — provinces, cities, sports disciplines

**Files:** `reference/*`, `reference/data/provinces.json` (all 31 Iranian provinces with their main cities; ids are slugs e.g. `fars`, `fars-shiraz`), `reference/data/disciplines.json` (at least: taekwondo تکواندو, wushu ووشو, kungfu کونگ‌فو, karate کاراته, judo جودو, gymnastics ژیمناستیک, kickboxing کیک‌بوکسینگ), `test/reference.e2e-spec.ts`

**Interfaces:**
- Produces (public): `GET /reference/provinces` → `{id,name}[]`, `GET /reference/provinces/:id/cities` → `{id,name}[]`, `GET /reference/disciplines` → `{id,name}[]`; `ReferenceService.isValidCity(provinceId, cityId): boolean`, `.isValidDiscipline(id): boolean`. Cached in memory (static JSON).

- [ ] Steps: test (31 provinces; `fars` cities include `{id:'fars-shiraz', name:'شیراز'}`, `fars-marvdasht` مرودشت, `fars-kazerun` کازرون; unknown province → 404) → FAIL → implement → PASS → commit `feat(api): reference data`.

### Task 6: File uploads with storage adapter

**Files:** `files/*`, `test/files.e2e-spec.ts`, fixtures `test/fixtures/{photo.jpg,cert.pdf,fake.pdf}`

**Interfaces:**
- Produces: `interface StorageAdapter { put(key: string, data: Buffer, mime: string): Promise<void>; get(key: string): Promise<Readable>; delete(key: string): Promise<void> }`, token `STORAGE`; `LocalStorageAdapter` under `UPLOAD_DIR`.
- `FileDoc { _id, ownerId, kind: 'photo'|'document', mime, size, originalName, key, createdAt }`
- `POST /files?kind=photo|document` multipart field `file` → `{ id, mime, size, originalName }`; `GET /files/:id` streams — allowed for owner or super_admin else 403. `FilesService.assertOwned(fileIds: string[], userId): Promise<void>` (throws 400 `FILE_NOT_OWNED`).
- photo: jpeg/png only; document: pdf/jpeg/png; ≤ 5 MB → else 413 `FILE_TOO_LARGE`; magic-byte mismatch → 415 `UNSUPPORTED_FILE`.

- [ ] Steps: tests (jpg ok; pdf as photo → 415; `fake.pdf` (text bytes) → 415; 6 MB → 413; other user GET → 403; admin GET → 200) → FAIL → implement → PASS → commit `feat(api): file uploads`.

### Task 7: Role registration — submit, status, correction, coach search

**Files:** `registrations/application.schema.ts`, `registrations.service.ts`, `registrations.controller.ts`, `coaches.controller.ts`, `test/registrations.e2e-spec.ts`

**Interfaces:**
- Consumes: `RoleApplicationInput` (Task 2), `FilesService.assertOwned` (Task 6), `ReferenceService` (Task 5), `UsersService.addOrUpdateRole` (Task 3).
- Produces:
  - `Application { _id, userId, role, status, trackingCode (unique 5-digit string, e.g. '84217'), data (validated input, Persian text normalized), items: { key: string /* 'personal'|'photo'|'certificate'|'license'|'appointment'|'nationalCard' */, status: 'ok'|'rejected'|'pending', note?: string }[], adminMessage?: string, history: { status, at: Date, by?: ObjectId, note?: string }[], submittedAt, decidedAt? }`
  - `POST /registrations` body `RoleApplicationInput` → 201 `{ id, trackingCode, status:'pending' }`; user role entry set to `pending`. Student: `coachCode` must belong to a user with approved coach role → else 422 `COACH_NOT_FOUND`. Existing pending/correction_required for same role → 409 `APPLICATION_EXISTS`; already approved → 409 `ROLE_ALREADY_APPROVED`.
  - `GET /registrations/mine` → list with history (for board 03 status timeline).
  - `PATCH /registrations/:id` (only when `correction_required`, only owner) with partial data for rejected items → status back to `pending`, history appended.
  - `GET /coaches/search?q=&disciplineId=&provinceId=&cityId=` (authenticated) → `{ userId, name, coachCode, disciplines, city, photoFileId, verified: true }[]`, approved coaches only, name match after `normalizePersianText`.
  - Emits `registration.status_changed` `{ applicationId, userId, role, status }` via EventEmitter2.

- [ ] **Step 1: Failing tests:** coach submit → 201 + trackingCode 5 digits; duplicate → 409 `APPLICATION_EXISTS`; file of another user → 400 `FILE_NOT_OWNED`; student with unknown coach code → 422; coach search `q='علي'` finds approved coach "علی رضایی" and does not return pending coaches; PATCH on a `pending` application → 409 `NOT_EDITABLE`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. Commit `feat(api): role registration and coach search`.

### Task 8: Super Admin review — queue, detail, approve / reject / request correction

**Files:** `registrations/admin-registrations.controller.ts`, service additions, `test/admin-registrations.e2e-spec.ts`

**Interfaces:**
- Consumes: Task 7 `Application`, Task 3 `@Roles('super_admin')`.
- Produces (all `@Roles('super_admin')`):
  - `GET /admin/registrations?status=&role=&provinceId=&disciplineId=&q=&sort=oldest|newest&page=&limit=` → `{ items: { id, name, trackingCode, role, city, docsProvided, docsRequired, waitingHours, status }[], total, counts: { pending, correction_required, approved, rejected } }`. `q` matches name, nationalId, trackingCode.
  - `GET /admin/registrations/stats` → `{ pending, pendingOver48h, approvedToday, avgReviewMinutes, awaitingCorrection, unreadableDocs, byRoleThisWeek: Record<Role, number> }` (board 06 KPI cards + weekly bars).
  - `GET /admin/registrations/:id` → full application + file metadata.
  - `POST /admin/registrations/:id/approve` → status approved; user role approved; coach gets unique 4-digit `coachCode`.
  - `POST /admin/registrations/:id/reject { message }` → message required (min 10 chars) else 400 `REASON_REQUIRED`.
  - `POST /admin/registrations/:id/request-correction { message, items: { key, note? }[] }` → those items `rejected`, others `ok`; requires ≥1 item.
  - Only `pending` applications can be decided → else 409 `NOT_PENDING`.

- [ ] **Step 1: Failing tests:** non-admin → 403; approve coach → user `/auth/me` shows coach approved with 4-digit coachCode; reject without message → 400; request-correction marks only `certificate` rejected and owner can PATCH then it returns to queue; counts in list reflect each status; deciding twice → 409.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. Commit `feat(api): super admin registration review`.

### Task 9: Dev seed + README run instructions

**Files:** `apps/api/src/seed/seed.ts` (script `pnpm --filter api seed`), `README.md`

**Interfaces:** Produces seed data used by later UI plans: super admin; approved coach "علی رضایی" (mobile 09120000001, coachCode `4218`, taekwondo+wushu, fars-shiraz); approved students "سارا محمدی", "امیرعلی کاظمی", "محمد صادقی", "نیایش احمدی", "پارسا نوری" linked by coachCode; pending applications matching board 06 rows (باشگاه آرین/اصفهان club_manager, هیئت ووشو استان legal_entity/تهران, نرگس توکلی coach/مشهد 1 of 2 docs, مهدی کریمی parent, کیان مرادی student). All passwords `Seko@1234` (dev only).

- [ ] **Step 1:** Implement seed (idempotent: upsert by mobile).
- [ ] **Step 2:** Run `pnpm --filter api seed` twice → no duplicate errors; `GET /admin/registrations?status=pending` as admin returns ≥5 items.
- [ ] **Step 3:** README: prerequisites, `docker compose up -d`, `cp .env.example apps/api/.env`, `pnpm i`, `pnpm --filter api seed`, `pnpm dev`, test commands, dev OTP note.
- [ ] **Step 4:** Full suite `pnpm test` → all PASS. Commit `chore(api): dev seed and readme`.

---

## Later plans (one per phase, written when this one is done)

P2 Design system + app shells (board 01) · P3 Public site + auth/registration UI (02, 03) · P4 Super Admin UI (06) ·
P5 Coach (04, 05) · P6 Student & Parent · P7 Club Manager & Legal Entity · P8 Professional clubs, video review, certificates, verification (07) ·
P9 Wallet, shop, Zibal adapter, blog · P10 PWA install/offline/push, notifications center.
