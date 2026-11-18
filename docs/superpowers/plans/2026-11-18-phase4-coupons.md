# Phase 4 — Promotional Coupons Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Super Admin creates and manages promotional coupons (manual, auto-generated, bulk, customer-specific, public), customers apply them at booking checkout, and redemption is enforced atomically.

**Architecture:** New API module `apps/api/src/coupons/` (schemas, service, admin controller) exposing `CouponsService.resolve/redeem/release`. Discount math is NOT done here — Phase 3's `computePrice` does it; this phase decides eligibility and tracks usage. The checkout hookup (Task 5) happens only after Phases 2 and 3 are merged.

**Tech Stack:** NestJS ESM (`.js` suffixes), Mongoose, Zod, Vitest e2e, React/Vite/Tailwind/shadcn.

**Spec:** `docs/superpowers/specs/2026-11-18-training-space-marketplace-design.md`. **Visual spec (agreed):** `docs/design/training-spaces/04-admin-spaces-coupons.png` (coupon form + list), `02-booking-mobile.png` (checkout phone: coupon box and breakdown), `11-flow-pricing-coupons.png`.

**Parallel work note:** Phase 3 (pricing + offers) runs at the same time in another worktree and defines `PricingCoupon = { type: 'percentage'|'fixed_amount'; value: number; maxDiscount?: number|null }` in `packages/shared/src/pricing.ts`. Do not implement discount math or touch pricing/offers/bookings files. Use the `CouponDiscountType` and `CouponStatus` enums already in `@seko/shared` (Phase 0).

## Global Constraints
- Code format: uppercase A–Z, 0–9, `-`; 4–24 chars; stored normalized (Persian/Arabic digits → ASCII, trimmed, uppercased); codes are globally unique. Auto-generated codes: `XXXX-XXXX` from the alphabet `ABCDEFGHJKMNPQRSTUVWXYZ23456789` (no look-alikes), retried on collision.
- Fields (from the product spec): `campaignName`, `code`, `discountType` (`percentage` 1–100 | `fixed_amount` ≥1 toman), `discountValue`, `minimumBookingAmount?`, `maximumDiscountAmount?`, `startAt`, `expiresAt`, `totalUsageLimit?` (null = unlimited), `perCustomerLimit` (≥1, default 1), `applicableServices` (`['space_booking']` for now; empty = all), `applicableSportIds`, `applicableSpaceIds` (empty = all), `eligibleCustomerIds` (empty = public), `allowStacking` (informational; the platform setting decides), `status` (`active|paused|expired`), `usedCount`.
- Validation order and Persian messages for `resolve`: exists → active → within window → customer eligible → total limit → per-customer limit → minimum amount (vs the ORIGINAL price) → service/sport/space match. First failure wins; response includes a machine `reason`.
- Redemption must be atomic and never exceed limits under concurrency; usage is reserved when a booking is created, released if the booking is cancelled/expired before payment, kept after payment (and kept on refund — builder's call, log it).
- Admin actions (create/edit/pause/activate/bulk) are audited with `AuditService`.
- Persian messages; additions only; existing suites stay green. API tests: `TEST_MONGO_DB=seko_p4 TEST_REDIS_DB=13`.

## Review Focus
- 20 parallel redemptions of a coupon with `totalUsageLimit: 5` → exactly 5 succeed; 10 parallel redemptions by one customer with `perCustomerLimit: 1` → exactly 1.
- Expired just now / not started yet / paused / wrong sport / wrong space / customer not in the eligible list / below minimum amount → each rejected with the right reason; lowercase, spaced or Persian-digit input of a valid code still resolves.
- Bulk generation of 500 codes yields 500 unique codes; asking for 501 → 400; a prefix is normalized and capped at 8 chars.
- Editing a coupon after redemptions: `usedCount` and past redemptions are untouched; lowering `totalUsageLimit` below `usedCount` → 400.
- Non-admin access to admin routes → 403; coupon code lookup endpoint must not reveal whether a code exists to unauthenticated users and must be rate-limited (reuse `common/rate-limit.ts`).

---

### Task 1: Shared coupon schemas

**Files:** Create `packages/shared/src/coupon.ts`, `packages/shared/src/coupon.test.ts`; export from `index.ts`.

**Interfaces — Produces:** `normalizeCouponCode(raw: string): string`; `CouponInput` (Zod, all fields above, with cross-field checks: `expiresAt > startAt`, percentage ≤ 100); `CouponBulkInput` (`CouponInput` minus `code`, plus `count` 1–500, `prefix?` ≤8, `eligibleCustomerIds` ignored); `CouponDto` (all fields + `id`, `usedCount`, `createdAt`); `CouponResolveResult = { ok: true; couponId; discountType; discountValue; maximumDiscountAmount: number | null } | { ok: false; reason: CouponRejectReason; message: string }` with `CouponRejectReason = 'not_found'|'inactive'|'not_started'|'expired'|'not_eligible'|'usage_limit'|'customer_limit'|'min_amount'|'not_applicable'`.

- [ ] **Step 1: Failing tests**: `normalizeCouponCode(' ۱ab-۲c ')` → `'1AB-2C'`; reject code length 3 and 25; percentage 101 and fixed 0 rejected; `expiresAt <= startAt` rejected; bulk `count: 501` rejected.
- [ ] **Step 2–4:** red, implement, green (`pnpm --filter @seko/shared test`, then `build`). **Step 5: Commit** `feat(coupons): shared coupon schemas`.

### Task 2: Coupon model, admin API, bulk and stats

**Files:** Create `apps/api/src/coupons/coupon.schema.ts` (collections `coupons`, `coupon_usages` `{couponId, customerId, count}` unique on the pair), `coupons.service.ts`, `admin-coupons.controller.ts`, `coupons.module.ts`; modify `app.module.ts`; test `apps/api/test/coupons-admin.e2e-spec.ts`.

**Interfaces — Produces (super_admin):** `POST /admin/coupons`, `POST /admin/coupons/bulk`, `GET /admin/coupons?status=&q=&page=`, `GET /admin/coupons/:id`, `PATCH /admin/coupons/:id`, `POST /admin/coupons/:id/pause|activate`, `GET /admin/coupons/:id/stats` (`{ usedCount, remaining, redemptions: last 50 with customer/booking refs, revenueImpact: sum of couponDiscount }` — redemptions list is empty until Task 5). A job (every minute) flips `active` coupons past `expiresAt` to `expired`. `eligibleCustomerIds` may be supplied as user ids or mobile numbers (resolve mobiles to ids; unknown → 400 listing them).

- [ ] **Step 1: Failing e2e** per Review Focus (admin side: bulk uniqueness, edit rules, 403, audit entries, expiry flip).
- [ ] **Step 2–4:** red, implement, green. **Step 5: Commit** `feat(coupons): coupon model, admin API, bulk generation`.

### Task 3: Resolve, redeem, release (atomic)

**Files:** Modify `coupons.service.ts`; add `apps/api/src/coupons/coupons.controller.ts` (`POST /coupons/check` body `{ code, spaceId, originalPrice }`, any signed-in user, rate-limited; returns `CouponResolveResult` without side effects — used by the checkout box); test `apps/api/test/coupons-redeem.e2e-spec.ts`.

**Interfaces — Produces:** `CouponsService.resolve(user, code, ctx: { service: 'space_booking'; spaceId: string; sportId: string; originalPrice: number }): Promise<CouponResolveResult>`; `redeem(user, couponId, bookingId): Promise<void>` (atomic `findOneAndUpdate` with `$lt` guards on `usedCount` and on the `coupon_usages` count; on failure throws 409 `COUPON_EXHAUSTED`; idempotent per `bookingId` via a `redemptions` array/set or unique `{couponId, bookingId}` collection); `release(bookingId): Promise<void>` (decrement exactly once, idempotent).

- [ ] **Step 1: Failing e2e**: the concurrency tests in Review Focus; resolve reasons table; redeem twice with the same bookingId counts once; release restores the count once; release of an unknown booking is a no-op.
- [ ] **Step 2–4:** red, implement, green. **Step 5: Commit** `feat(coupons): resolve, atomic redeem and release`.

### Task 4: Web — admin coupons screen

**Files:** Create `apps/web/src/features/coupons/api.ts`, `apps/web/src/pages/admin/coupons/AdminCouponsPage.tsx`, `CouponForm.tsx`; modify `lib/nav.ts` (admin «کوپن‌ها»), router; tests beside.

- [ ] **Step 1: Failing tests**: form validation (required asterisks, percentage ≤100, expiry after start), «ساخت خودکار» fills a code, bulk dialog (count/prefix) shows the generated codes with «کپی همه», list shows usage bar «۱۸۴ / ۵۰۰», status pills, pause/activate, per-row copy-code button copies to the clipboard, expired/exhausted rows are visibly dimmed.
- [ ] **Step 2–4:** red, implement per design 04 (coupon part), green; screenshots into `docs/design/training-spaces/phase4-shots/`. **Step 5: Commit** `feat(web): admin coupon management`.

### Task 5: Checkout hookup — DO NOT START until told Phases 2 and 3 are merged

(The coordinating session will message you. Then `git merge main` first.)

- Register the `COUPON_RESOLVER` provider that Phase 3's `PricingService` injects (it adapts `CouponsService.resolve` to `PricingCoupon & { couponId }`).
- `BookingCreateInput` gains optional `couponCode`; `BookingsService.create` redeems the coupon after the slot is reserved and before payment, releases it when the booking is cancelled/expired unpaid (extend the expiry job and cancel paths), stores `couponId` and the breakdown on the booking.
- Web checkout (`apps/web/src/pages/bookings/CheckoutPage.tsx`): coupon input with «اعمال», success/failed message from `POST /coupons/check` (Persian reason), and the live breakdown via `POST /bookings/quote`; stacking-skipped note «با تخفیف باشگاه قابل ترکیب نیست؛ تخفیف بهتر اعمال شد».
- Tests: booking with a valid coupon pays the discounted amount; second booking over the per-customer limit fails with a clear message and leaves no hold; cancelling an unpaid booking restores the usage; stats endpoint lists the redemption.
- Commit `feat(coupons): coupons at booking checkout`.

### Task 6: Verification

- [ ] `pnpm -r build`; `pnpm --filter @seko/shared test`; `TEST_MONGO_DB=seko_p4 TEST_REDIS_DB=13 pnpm --filter api test`; `pnpm --filter web test` — green.
- [ ] HANDOFF.md «Training spaces — Phase 4» + rulings in `docs/superpowers/decisions-phase5.md`; commit `docs: phase 4 handoff and decisions`.
