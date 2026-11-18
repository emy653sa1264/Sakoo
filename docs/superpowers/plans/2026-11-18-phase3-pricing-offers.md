# Phase 3 — Pricing Engine and Discounted Offers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One server-side pricing function for every booking price, and discounted offers that owners publish for free slots, shown in a «پیشنهاد ویژه» marketplace section.

**Architecture:** Pure `computePrice` in `packages/shared/src/pricing.ts` (unit-tested, no I/O). Offers live in `apps/api/src/offers/` (schema, service, owner/public controllers, expiry job). The hookup into booking creation (Task 5) happens only after Phase 2 (bookings) is merged to main.

**Tech Stack:** NestJS ESM (`.js` suffixes), Mongoose, Zod, Vitest e2e, React/Vite/Tailwind/shadcn.

**Spec:** `docs/superpowers/specs/2026-11-18-training-space-marketplace-design.md`. **Visual spec (agreed):** `docs/design/training-spaces/01-marketplace.png` (special-offers strip), `03-owner.png` (discount-offer builder + offers table), `02-booking-mobile.png` (yellow discounted slots, price breakdown), `11-flow-pricing-coupons.png`.

**Parallel work note:** Phase 4 (coupons) runs at the same time in another worktree. Do not create coupon schemas or endpoints; the only contract between the phases is the `PricingCoupon` type below, defined by YOU in `pricing.ts`.

## Global Constraints
- Money = integer toman; discount amounts are rounded DOWN (`Math.floor`); final payable never below 0; engine never mutates its input.
- Discount order: club offer first; then coupon on the already-discounted price — but only if `allowCouponStacking` (setting from Phase 0) is true. With stacking off and both present, apply whichever alone gives the larger discount (tie → club offer) and report the other as skipped with reason `stacking_disabled`. Discounts are never applied recursively.
- Offer formula: `finalPrice = originalPrice × (1 − discountPercent/100)`, floored; `discountPercent` is an integer 1–90.
- Offer statuses: `active | paused | expired | booked` (`OfferStatus` in `@seko/shared`).
- Offers are per exact slot range (`date`, `start`, `end`) of one published space; an offer is only publishable if every slot in the range is currently free and inside the schedule; at most one non-expired offer per slot range; `expiresAt` must be before the slot start and in the future.
- Persian messages; additions only; existing suites stay green. API tests: `TEST_MONGO_DB=seko_p3 TEST_REDIS_DB=12`.

## Review Focus
- 100% / >90% / 0% / negative / fractional percent → 400; original price changed after publishing must be re-validated against the space's current base price rules (owner cannot set an offer original price different from the space price × units).
- Coupon fixed amount larger than the price → final 0 and never negative; maxDiscount caps percentage coupons; rounding with odd prices (e.g. 333 333 × 30%) is floored consistently.
- Offer on a booked/past/outside-schedule slot, or duplicate offer on the same range → 409/400.
- Owner A editing owner B's offer → 404; public list never shows paused/expired/booked offers, and drops an offer whose slot became booked.
- Expiry job: an offer past `expiresAt` flips to `expired` and disappears from the public list within one job run.

---

### Task 1: Pricing engine (shared)

**Files:** Create `packages/shared/src/pricing.ts`, `packages/shared/src/pricing.test.ts`; export from `index.ts`.

**Interfaces — Produces:**
- `PricingCoupon = { type: 'percentage' | 'fixed_amount'; value: number; maxDiscount?: number | null }`
- `PriceInput = { originalPrice: number; clubOfferPercent?: number | null; coupon?: PricingCoupon | null; allowStacking: boolean }`
- `PriceBreakdown = { originalPrice; clubDiscount; couponDiscount; totalDiscount; finalPayable; couponApplied: boolean; couponSkippedReason?: 'stacking_disabled' | 'no_effect' }`
- `computePrice(input: PriceInput): PriceBreakdown`; `offerFinalPrice(original: number, percent: number): number`.

- [ ] **Step 1: Failing tests** with exact numbers: 300 000 @30% → club 90 000, final 210 000; coupon 20% maxDiscount 50 000 on 300 000 alone → coupon 50 000, final 250 000; both present, stacking off → club (90 000) wins over coupon 50 000, coupon skipped `stacking_disabled`; coupon 100 000 fixed vs club 30% (90 000), stacking off → coupon wins (100 000); stacking on → club 90 000 then coupon 20% of 210 000 = 42 000 → total 132 000, final 168 000; fixed coupon 500 000 on 300 000 → final 0; 333 333 @30% floors; negative/NaN input throws.
- [ ] **Step 2: Run** `pnpm --filter @seko/shared test` — expect FAIL. **Step 3: Implement.** **Step 4: Run** — expect PASS; `pnpm --filter @seko/shared build`.
- [ ] **Step 5: Commit** `feat(pricing): central price computation`.

### Task 2: Offer model and owner API

**Files:** Create `apps/api/src/offers/offer.schema.ts`, `offers.service.ts`, `owner-offers.controller.ts`, `offers.module.ts`; shared `packages/shared/src/offer-input.ts` (`OfferInput`: `spaceId`, `date`, `start`, `units` 1–4, `discountPercent`, `expiresAt` ISO, `description?` ≤300; `OfferDto`); modify `app.module.ts`; test `apps/api/test/offers-owner.e2e-spec.ts`.

**Interfaces — Produces:** collection `space_offers` (`spaceId, ownerId, date, start, end, units, originalPrice, discountPercent, discountAmount, finalPrice, expiresAt, status, description, createdAt`; index `{spaceId:1,date:1,start:1,status:1}`); routes (roles `club_manager`,`coach`): `POST /offers/mine`, `GET /offers/mine`, `PATCH /offers/mine/:id` (percent, expiresAt, description only while `active`/`paused`), `POST /offers/mine/:id/pause`, `POST /offers/mine/:id/activate`. Slot freeness: until Phase 2 is merged, check against the space schedule only and expose a single method `OffersService.assertSlotFree(space, date, start, units)` that Task 5 re-implements with `SlotsService`.

- [ ] **Step 1: Failing e2e** per Review Focus (owner side) + happy path (300 000 / 30% → discountAmount 90 000, finalPrice 210 000).
- [ ] **Step 2–4:** red, implement, green. **Step 5: Commit** `feat(offers): offer model and owner API`.

### Task 3: Public offers, expiry job, marketplace strip

**Files:** Create `apps/api/src/offers/public-offers.controller.ts`, `offers.expiry.job.ts` (model on `apps/api/src/shop/expiry.job.ts`); test `apps/api/test/offers-public.e2e-spec.ts`.

**Interfaces — Produces:** `GET /offers?sportId=&cityId=&page=` public → `{ items: OfferCard[], total }` (`OfferCard`: offer id, spaceId, spaceName, clubName, sportId, cityId, imageUrl, date, start, end, originalPrice, discountPercent, finalPrice, expiresAt) — only `active`, `expiresAt > now`, space `published`; `GET /spaces/:id/offers` (active offers of one space, used by the detail page). Expiry job runs every minute.

- [ ] **Steps 1–5** per Review Focus (public side, expiry). Commit `feat(offers): public offers and auto-expiry`.

### Task 4: Web — offers builder and «پیشنهاد ویژه» strip

**Files:** Create `apps/web/src/features/offers/api.ts`, `apps/web/src/pages/spaces/owner/OffersPage.tsx`, `apps/web/src/pages/spaces/OffersStrip.tsx`; modify `SpacesPage.tsx` (strip above the list), `SpaceDetailPage.tsx` (discounted slots show strikethrough original price + percent badge), `lib/nav.ts` (owner «پیشنهادهای تخفیفی»), router; tests beside each.

- [ ] **Step 1: Failing tests**: builder shows a live preview «۳۰۰٬۰۰۰ ← ۲۱۰٬۰۰۰ (تخفیف ۹۰٬۰۰۰)» as percent changes; submit errors from the server appear in Persian; table has pause/activate; strip renders cards with strikethrough original price, percent badge and «⏱» remaining time, empty strip is hidden; detail page marks offer slots.
- [ ] **Step 2–4:** red, implement per designs 01 and 03 (offers part), green; screenshots at 1440/390 into `docs/design/training-spaces/phase3-shots/` compared with the PNGs. **Step 5: Commit** `feat(web): discount offers builder and special-offers strip`.

### Task 5: Integration with bookings — DO NOT START until told Phase 2 is merged

(The coordinating session will message you. Then `git merge main` first.)

- Add `PricingService.quote(input: { spaceId; date; start; units; couponCode?: string }, user): Promise<{ breakdown: PriceBreakdown; offerId?: string; couponId?: string }>` in `apps/api/src/pricing/`: loads the space price (`basePrice × units`), finds an active, unexpired offer for the exact slot range, reads `allowCouponStacking` from settings, and asks an optional injected `COUPON_RESOLVER` provider (`resolve(user, code, ctx) → PricingCoupon & { couponId } | null`; if no provider is registered the coupon is ignored) — then calls `computePrice`.
- `POST /bookings/quote` (signed-in) returns the breakdown; `BookingsService.create` uses `quote`, stores the full breakdown on the booking, marks the offer `booked` once the booking is `paid`, and returns the offer to `active` if the hold expires/cancels before payment (and the offer has not expired). Availability slots carry `offer: { percent, finalPrice }` when an active offer matches.
- Tests: booking an offer slot charges `finalPrice`; breakdown stored; offer becomes `booked` and leaves the public list; hold expiry restores it; the client cannot send a price (extra `price` field ignored/400); historical bookings keep their stored breakdown after the offer is edited.
- Commit `feat(pricing): bookings use the central pricing engine and offers`.

### Task 6: Verification

- [ ] `pnpm -r build`; `pnpm --filter @seko/shared test`; `TEST_MONGO_DB=seko_p3 TEST_REDIS_DB=12 pnpm --filter api test`; `pnpm --filter web test` — green.
- [ ] HANDOFF.md «Training spaces — Phase 3» + rulings in `docs/superpowers/decisions-phase5.md`; commit `docs: phase 3 handoff and decisions`.
