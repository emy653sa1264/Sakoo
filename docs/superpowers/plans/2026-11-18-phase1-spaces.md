# Phase 1 — Training Spaces Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Club managers and coaches can create and submit training spaces; Super Admin approves/rejects/deactivates them; customers can search and view published spaces.

**Architecture:** New API module `apps/api/src/spaces/` (schema, service, owner + admin + public controllers), new web feature `apps/web/src/features/spaces/` with pages for the public marketplace, owner management and the admin queue. Images reuse the existing `/files` upload (kind `photo`) and are stored as file ids. Bookings, offers and prices beyond the base price come in later phases.

**Tech Stack:** NestJS ESM (`.js` import suffixes), Mongoose, Zod, Vitest e2e (`apps/api/test`), React + Vite + Tailwind + shadcn, TanStack Query as used by `apps/web/src/features/seller/api.ts`.

**Spec:** `docs/superpowers/specs/2026-11-18-training-space-marketplace-design.md`. **Visual spec (agreed by the product owner):** `docs/design/training-spaces/01-marketplace.png`, `02-booking-mobile.png` (list + detail phones only), `03-owner.png` (spaces list + form only), `04-admin-spaces-coupons.png` (approval queue only). Match SEKO's existing components and Vazirmatn; Persian RTL.

**Depends on:** Phase 0 Task 1 (`SpaceStatus`, `PricingType` from `@seko/shared`) and, when available, `AuditService.record` (Phase 0 Task 3). If `AuditService` is not on your branch yet, leave a single clearly marked `// TODO(audit)` call site in the admin service and add it after Phase 0 merges.

## Global Constraints
- Persian user-facing messages; Mongo collection name `spaces`; money = integer toman; additions only, existing suites stay green.
- Roles: owners are `club_manager` (space belongs to their sport club) and `coach` (personal space). Admin = `super_admin`. Customers = any signed-in role; the public list/detail need no sign-in.
- Status flow: `pending → published` (admin approve), `pending → rejected` (reason required), `published ⇄ inactive`. `approved` stays in the enum but is not produced in this phase (approve publishes directly).
- Edit rules (builder's call): changing name, description, images, address, sport or equipment sends a published space back to `pending`; changing schedule, base price, pricing type or capacity does not.

## Review Focus
- Owner A reading/editing owner B's space → 404/403 (not 200).
- Schedule with overlapping or reversed windows (`end <= start`) or a day outside 0–6 → 400.
- Public list never returns `pending`, `rejected` or `inactive` spaces, and never returns owner phone or internal fields.
- Reject without a reason → 400; base price 0, negative or non-integer → 400; capacity < 1 → 400.
- Search with regex metacharacters (`(`, `[`, `.*`) must not error or match everything.

---

### Task 1: Shared space input schemas

**Files:** Create `packages/shared/src/space-input.ts`; modify `packages/shared/src/index.ts`; test `packages/shared/src/space-input.test.ts`.

**Interfaces — Produces (exported from `@seko/shared`):**
- `WeeklyWindow = { day: 0..6 (0 = Saturday), start: 'HH:mm', end: 'HH:mm' }`
- `SpaceInput` (Zod): `name` (2–80), `sportId` string, `description` (≤2000, optional), `address` (3–200), `provinceId`, `cityId`, `location?: { lat: number; lng: number }`, `imageFileIds: string[]` (1–10), `equipment: string[]` (≤30 items, each ≤40), `capacity` int ≥1, `pricingType: PricingType`, `basePrice` int ≥1000 (toman), `schedule: WeeklyWindow[]` (≥1; windows on the same day must not overlap; `end > start`).
- `SpaceDto` (type only): `{ id; ownerKind: 'club' | 'coach'; ownerName; clubName?; status: SpaceStatus; rejectionReason?; …SpaceInput fields with images as urls: imageUrls: string[]; createdAt; updatedAt }`.
- `SpaceSearchQuery` (Zod): `q?`, `sportId?`, `cityId?`, `minPrice?`, `maxPrice?`, `pricingType?`, `day?` 0–6, `page` (default 1), `pageSize` (default 12, max 50).

- [ ] **Step 1: Failing tests** — valid input parses; overlapping windows same day throw; `end <= start` throws; day 7 throws; `basePrice: 500` throws; empty `imageFileIds` throws; `SpaceSearchQuery.parse({})` yields page 1, pageSize 12; `pageSize: 100` throws.
- [ ] **Step 2: Run** `pnpm --filter @seko/shared test` — expect FAIL.
- [ ] **Step 3: Implement** per Interfaces (Persian messages).
- [ ] **Step 4: Run** — expect PASS.
- [ ] **Step 5: Commit** `feat(shared): space input and search schemas`.

### Task 2: Space schema and owner API

**Files:** Create `apps/api/src/spaces/space.schema.ts`, `spaces.service.ts`, `owner-spaces.controller.ts`, `spaces.module.ts`; modify `apps/api/src/app.module.ts`; test `apps/api/test/spaces-owner.e2e-spec.ts`.

**Interfaces — Produces:**
- Collection `spaces`: `{ ownerId, ownerKind, clubId?, …SpaceInput fields, status, rejectionReason?, publishedAt?, searchName, createdAt, updatedAt }`; indexes `{ status:1, sportId:1, cityId:1 }`, `{ ownerId:1 }`, `{ searchName: 1 }`.
- `SpacesService`: `create(user, input: SpaceInput): Promise<SpaceDto>` (status `pending`; club managers need an existing sport club, coaches need to be approved — reuse the checks other modules use; else 403), `update(user, id, patch: Partial<SpaceInput>)` (edit rules above), `listMine(user)`, `getMine(user, id)`, `setActive(user, id, active: boolean)` (owner toggles `published ⇄ inactive`; cannot activate a `pending`/`rejected` space → 409).
- Routes (roles `club_manager`, `coach`): `POST /spaces/mine`, `GET /spaces/mine`, `GET /spaces/mine/:id`, `PATCH /spaces/mine/:id`, `POST /spaces/mine/:id/active` body `{ active: boolean }`.
- Image ids must belong to the caller (same ownership check `files` uses) and be `photo` kind → else 400.

- [ ] **Step 1: Failing e2e tests** (helpers from `test/helpers.ts` / `club-helpers.ts`): club manager creates a space → 201, status `pending`; coach creates one; the other owner `GET /spaces/mine/:id` → 404; invalid schedule → 400; editing a published space's description sets `pending`, editing its basePrice keeps `published`; student creating → 403; `setActive` on a pending space → 409.
- [ ] **Step 2: Run** `TEST_MONGO_DB=seko_p1 TEST_REDIS_DB=8 pnpm --filter @seko/api exec vitest run test/spaces-owner.e2e-spec.ts` — expect FAIL.
- [ ] **Step 3: Implement** schema, service, controller, module; register in `app.module.ts`. `searchName` = normalized lower-case name+club name (use the normalizer in `@seko/shared` `normalize.ts`).
- [ ] **Step 4: Run** the spec — expect PASS.
- [ ] **Step 5: Commit** `feat(spaces): space model and owner API`.

### Task 3: Admin moderation and public marketplace API

**Files:** Create `apps/api/src/spaces/admin-spaces.controller.ts`, `public-spaces.controller.ts`; modify `spaces.service.ts`, `spaces.module.ts`; test `apps/api/test/spaces-admin-public.e2e-spec.ts`.

**Interfaces — Produces:**
- Admin (`super_admin`): `GET /admin/spaces?status=&q=&page=`, `GET /admin/spaces/:id`, `POST /admin/spaces/:id/approve` (→ `published`, sets `publishedAt`, notifies owner using the notifications service the same way other modules do), `POST /admin/spaces/:id/reject` body `{ reason: string (3–500) }`, `POST /admin/spaces/:id/active` body `{ active }`, `PATCH /admin/spaces/:id` (edit any `SpaceInput` field). Every action writes an audit entry (`entity: 'space'`, action `space.approve|reject|activate|deactivate|edit`).
- Public (no auth): `GET /spaces` (query `SpaceSearchQuery`; only `published`; `{ items: SpaceCard[], total, page, pageSize }`, `SpaceCard` = id, name, clubName, sportId, cityId, imageUrls[0], pricingType, basePrice, capacity), `GET /spaces/:id` (published only, full public `SpaceDto` without owner contact). Search `q` is escaped before any regex use; filter `day` keeps spaces with a schedule window on that day; price range filters `basePrice`.

- [ ] **Step 1: Failing e2e tests**: approve → published and visible in `GET /spaces`; pending/rejected/inactive not in list or detail (404); reject without reason → 400, with reason → status `rejected` and reason visible to owner; owner gets a notification on approve/reject; `q=(` returns 200; sport/city/price/day filters narrow results; pagination `total` correct; non-admin on admin routes → 403; audit entries exist (skip this assertion if `AuditService` not yet on the branch).
- [ ] **Step 2: Run** the spec — expect FAIL.
- [ ] **Step 3: Implement** controllers and service methods; escape regex with a small helper (reuse an existing one if the codebase has it).
- [ ] **Step 4: Run** the spec and `test/spaces-owner.e2e-spec.ts` — expect PASS.
- [ ] **Step 5: Commit** `feat(spaces): admin moderation and public marketplace API`.

### Task 4: Web — public marketplace and detail

**Files:** Create `apps/web/src/features/spaces/api.ts`, `apps/web/src/pages/spaces/SpacesPage.tsx`, `SpaceDetailPage.tsx`, `parts.tsx`; modify `apps/web/src/routes/router.tsx` (new `spaces` routes file like `routes/commerce.tsx`), `apps/web/src/lib/nav.ts` (public nav item «فضاهای تمرینی»); tests `apps/web/src/pages/spaces/Spaces.test.tsx`.

**Interfaces:** Consumes the Task 3 public API. Produces query-key helpers `spaceKeys` and fetchers `fetchSpaces(q: SpaceSearchQuery)`, `fetchSpace(id)` in `features/spaces/api.ts`. Routes `/spaces` and `/spaces/:id` (public, inside the public layout).

- [ ] **Step 1: Failing tests** (mock fetch like `Shop.test.tsx`): list renders cards from the mock with name, club, price «تومان»; typing in search and choosing a sport chip changes the request query; empty result shows an empty-state message; detail page shows images, equipment chips and the weekly schedule; a disabled «رزرو» button with the note «به‌زودی» (booking arrives in Phase 2).
- [ ] **Step 2: Run** `pnpm --filter @seko/web exec vitest run src/pages/spaces` — expect FAIL.
- [ ] **Step 3: Implement** pages per designs 01 (filters row, chips, grid) and 02 (detail phone layout, responsive). Do not render the «پیشنهاد ویژه» strip yet (Phase 3).
- [ ] **Step 4: Run** the tests — expect PASS; take desktop and 390px screenshots with `apps/web/scripts/shot.mjs` and compare with the PNGs.
- [ ] **Step 5: Commit** `feat(web): training space marketplace and detail pages`.

### Task 5: Web — owner and admin screens

**Files:** Create `apps/web/src/pages/spaces/owner/MySpacesPage.tsx`, `SpaceFormPage.tsx` (shared by club-manager and coach panels), `apps/web/src/pages/admin/spaces/AdminSpacesPage.tsx`; modify `apps/web/src/lib/nav.ts` (club_manager and coach nav: «فضاهای تمرینی»; admin nav item with pending-count badge), `apps/web/src/routes/router.tsx`, `apps/web/src/features/spaces/api.ts`; tests `apps/web/src/pages/spaces/owner/Owner.test.tsx`, `apps/web/src/pages/admin/spaces/AdminSpaces.test.tsx`.

**Interfaces:** Consumes Task 2/3 owner and admin APIs. Adds fetchers `fetchMySpaces`, `createSpace`, `updateSpace`, `toggleMySpace`, `fetchAdminSpaces`, `approveSpace`, `rejectSpace`.

- [ ] **Step 1: Failing tests**: owner list shows each space with its status pill (منتشرشده / در انتظار تأیید / ردشده + reason / غیرفعال); the form blocks submit until required fields (red asterisk, `aria-required`) are valid and shows the server's Persian error; weekly schedule editor adds/removes windows; image upload uses the existing photo upload flow; admin queue lists pending spaces, approve calls the endpoint and removes the row, reject requires a reason before enabling the button.
- [ ] **Step 2: Run** the two specs — expect FAIL.
- [ ] **Step 3: Implement** per designs 03 (list + «فضای جدید» form, without the earnings KPIs and the offer builder — later phases) and 04 (queue + detail card with approve/edit/reject).
- [ ] **Step 4: Run** the specs — expect PASS; screenshot owner and admin pages and compare with the PNGs.
- [ ] **Step 5: Commit** `feat(web): owner space management and admin approval queue`.

### Task 6: Verification

- [ ] Run `pnpm -r build`; `pnpm --filter @seko/shared test`; `TEST_MONGO_DB=seko_p1 TEST_REDIS_DB=8 pnpm --filter @seko/api test`; `pnpm --filter @seko/web test` — all green (known flaky: `trust-proxy`, `identity-sec-p25`; re-run alone).
- [ ] Add a «Training spaces — Phase 1» section to `HANDOFF.md` and rulings to `docs/superpowers/decisions-phase5.md`; commit `docs: phase 1 handoff and decisions`.
