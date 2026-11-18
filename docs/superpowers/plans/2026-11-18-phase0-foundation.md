# Phase 0 — Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the shared enums/types, the rule settings and feature flag, and an audit log that every later phase builds on.

**Architecture:** Shared package gets `spaces.ts` (enums, settings types, defaults). The existing single-document `settings` store (`apps/api/src/settings/settings.module.ts`) gains a `spaces` block and `features.competitions`. A new global `audit` Nest module records admin/financial changes; settings updates write to it.

**Tech Stack:** NestJS (ESM, `.js` import suffixes), Mongoose, Zod, Vitest e2e specs in `apps/api/test`, pnpm monorepo.

**Spec:** `docs/superpowers/specs/2026-11-18-training-space-marketplace-design.md`

## Global Constraints
- Persian error messages, matching existing style in `settings.module.ts`.
- Additions only: do not change existing setting keys or their behavior; existing 388 api / 463 web / 32 shared tests stay green.
- Run api suites with their own `TEST_MONGO_DB` / `TEST_REDIS_DB` when running in parallel.
- Money values are integer toman.
- Commit message ends with the Co-Authored-By line given by the session.

## Review Focus
- PATCH with an unknown or out-of-range `spaces` value (commission 51, hold 0 minutes, negative refund hours) → 400, nothing stored.
- Partial `spaces` patch must merge, not wipe other `spaces` keys.
- Non-admin PATCH/GET on settings and audit endpoints → 403.
- Audit entry must never contain secrets; settings patches record only changed keys with before/after.
- A settings update that fails validation must write no audit entry.

---

### Task 1: Shared enums and spaces settings types

**Files:**
- Create: `packages/shared/src/spaces.ts`
- Modify: `packages/shared/src/index.ts` (add `export * from './spaces';`)
- Test: `packages/shared/src/spaces.test.ts`

**Interfaces:**
- Produces (all exported from `@seko/shared`):
  - `SpaceStatus` const + type: `pending | approved | rejected | published | inactive`
  - `PricingType`: `hourly | session`
  - `BookingStatus`: `pending | confirmed | rejected | cancelled | completed`
  - `BookingPaymentStatus`: `unpaid | paid | refunded | failed`
  - `OfferStatus`: `active | paused | expired | booked`
  - `CouponStatus`: `active | paused | expired`; `CouponDiscountType`: `percentage | fixed_amount`
  - `CommissionBasis`: `original_price | final_price`
  - `interface SpacesSettings { commissionPercent: number; commissionBasis: CommissionBasis; allowCouponStacking: boolean; holdMinutes: number; freeCancelHours: number; ownerConfirmation: boolean }`
  - `DEFAULT_SPACES_SETTINGS: SpacesSettings` = `{ commissionPercent: 10, commissionBasis: 'final_price', allowCouponStacking: false, holdMinutes: 15, freeCancelHours: 24, ownerConfirmation: false }`
  - `SpacesSettingsPatch` (Zod, partial strict): commissionPercent int 0–50; commissionBasis enum; allowCouponStacking boolean; holdMinutes int 5–120; freeCancelHours int 0–720; ownerConfirmation boolean.

- [ ] **Step 1: Write failing tests** in `spaces.test.ts`: defaults equal the values above; `SpacesSettingsPatch.parse({commissionPercent: 51})` throws; `{holdMinutes: 4}` throws; `{}` parses; `{unknown: 1}` throws (strict); `Object.values(BookingStatus)` equals the five statuses in order.
- [ ] **Step 2: Run** `pnpm --filter @seko/shared test` — expect FAIL (module missing).
- [ ] **Step 3: Implement** `spaces.ts` per the Interfaces block (const-object + type pattern from `enums.ts`).
- [ ] **Step 4: Run** the same command — expect PASS, and total shared tests ≥ 32 + new.
- [ ] **Step 5: Commit** `feat(shared): spaces enums and settings schema`.

### Task 2: Settings store — `spaces` block and competitions flag

**Files:**
- Modify: `apps/api/src/settings/settings.module.ts` (`PlatformSettings`, `DEFAULT_SETTINGS`, `SettingsPatch`, `SettingsService.get/update`)
- Test: `apps/api/test/spaces-settings.e2e-spec.ts` (model on `admin-settings.e2e-spec.ts`)

**Interfaces:**
- Consumes: `SpacesSettings`, `DEFAULT_SPACES_SETTINGS`, `SpacesSettingsPatch` from Task 1.
- Produces: `PlatformSettings.spaces: SpacesSettings` and `PlatformSettings.features: { competitions: boolean }` (default `false`), returned by `SettingsService.get()` and `GET /admin/settings`; `PATCH /admin/settings` accepts `{ spaces?: Partial<SpacesSettings>, features?: { competitions?: boolean } }`.

- [ ] **Step 1: Write failing e2e tests**: GET returns the defaults (`spaces.commissionPercent === 10`, `features.competitions === false`); PATCH `{spaces:{commissionPercent: 12}}` then GET shows 12 and other `spaces` keys unchanged (partial merge); PATCH `{spaces:{commissionPercent: 51}}` → 400 and GET still 10; PATCH `{features:{competitions:true}}` persists; unauthenticated and student tokens → 401/403.
- [ ] **Step 2: Run** `pnpm --filter @seko/api exec vitest run test/spaces-settings.e2e-spec.ts` — expect FAIL.
- [ ] **Step 3: Implement**: extend the interface/defaults; add `spaces: SpacesSettingsPatch` and `features: z.object({competitions: z.boolean()}).partial().strict()` to the patch schema; merge nested objects in `get()` like `coachShare`; in `update()` write dotted `$set` paths `value.spaces.<k>` / `value.features.<k>` as done for `registrationOpen`.
- [ ] **Step 4: Run** the new spec and `test/admin-settings.e2e-spec.ts` — expect PASS.
- [ ] **Step 5: Commit** `feat(settings): spaces rules and competitions feature flag`.

### Task 3: Audit log module

**Files:**
- Create: `apps/api/src/audit/audit.module.ts`, `apps/api/src/audit/audit.schema.ts`, `apps/api/src/audit/audit.service.ts`, `apps/api/src/audit/audit.controller.ts`
- Modify: `apps/api/src/app.module.ts` (import `AuditModule`), `apps/api/src/settings/settings.module.ts` (record on update)
- Test: `apps/api/test/audit.e2e-spec.ts`

**Interfaces:**
- Produces:
  - Collection `audit_logs`: `{ actorId: ObjectId|null, actorRole: string, action: string, entity: string, entityId: string, changes: Record<string,{before:unknown,after:unknown}>, createdAt }`, index `{ entity:1, createdAt:-1 }` and `{ actorId:1, createdAt:-1 }`.
  - `AuditService.record(entry: { actorId: string|null; actorRole: string; action: string; entity: string; entityId: string; changes?: Record<string,{before:unknown;after:unknown}> }): Promise<void>` — global provider (`@Global()` module).
  - `GET /admin/audit-logs?entity=&actorId=&limit=` (super_admin only, newest first, default limit 50, max 200).
- Consumes: the request user id/role as used by other controllers (follow `@Roles('super_admin')` and the current-user decorator already used in `AdminUsersController`).

- [ ] **Step 1: Write failing e2e tests**: after an admin PATCH `{spaces:{commissionPercent:12}}`, `GET /admin/audit-logs?entity=settings` returns one entry with `action: 'settings.update'` and `changes['spaces.commissionPercent'] = {before:10, after:12}` and the admin as actor; a rejected PATCH (51) adds no entry; a student gets 403; `limit=500` is clamped to 200.
- [ ] **Step 2: Run** `pnpm --filter @seko/api exec vitest run test/audit.e2e-spec.ts` — expect FAIL.
- [ ] **Step 3: Implement** schema, service, controller, module; in `SettingsService.update` compute before/after for each changed dotted key and call `AuditService.record` only after the write succeeds (pass the acting user through the controller).
- [ ] **Step 4: Run** the audit and settings specs — expect PASS.
- [ ] **Step 5: Commit** `feat(audit): audit log module and settings change logging`.

### Task 4: Phase 0 verification

- [ ] **Step 1:** Run `pnpm -r build` — expect no TypeScript errors.
- [ ] **Step 2:** Run `pnpm --filter @seko/shared test`, `pnpm --filter @seko/api test`, `pnpm --filter @seko/web test` — expect all green (known flaky: `trust-proxy`, `identity-sec-p25`; re-run alone if either fails).
- [ ] **Step 3:** Update `HANDOFF.md` with a «Training spaces — Phase 0» line and note the rulings (defaults above) in `docs/superpowers/decisions-phase5.md`.
- [ ] **Step 4: Commit** `docs: phase 0 handoff and decisions`; merge branch to `main`.
