# Phase 2 — Bookings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Customers can see real-time free slots of a published space, book and pay (wallet or Zibal), cancel with refund rules, and owners can see and confirm/reject bookings — with no double booking even under concurrent requests.

**Architecture:** New API module `apps/api/src/bookings/` next to `spaces/`. Slot exclusivity uses a `booking_slots` collection with a unique `key` (`<spaceId>|<YYYY-MM-DD>|<HH:mm>`) — inserting the slot keys IS the reservation (MongoDB here is standalone, so do NOT rely on multi-document transactions; compensate by deleting inserted keys on partial failure). Payment follows the shop-order pattern (`apps/api/src/shop/orders.service.ts`: `wallet.debit` with an idempotency key, or `payments.start` + `registerHandler`). A periodic job releases expired holds (model on `apps/api/src/shop/expiry.job.ts`).

**Tech Stack:** NestJS ESM (`.js` suffixes), Mongoose, Zod, Vitest e2e (`apps/api/test`, helpers in `space-helpers.ts`), React/Vite/Tailwind/shadcn + TanStack Query.

**Spec:** `docs/superpowers/specs/2026-11-18-training-space-marketplace-design.md`. **Visual spec (agreed):** `docs/design/training-spaces/02-booking-mobile.png` (detail with slot picker, checkout, my bookings), `03-owner.png` (owner nav «رزروها»), `10-flow-spaces-booking.png` (flow/states). Match SEKO components, Vazirmatn, Persian RTL; Jalali dates in the UI (reuse the Jalali picker used by attendance).

**Depends on:** Phases 0–1 (on main): `SpacesSettings` (`holdMinutes`, `freeCancelHours`, `ownerConfirmation`), `BookingStatus`, `BookingPaymentStatus`, `AuditService`, spaces.

## Global Constraints
- Money = integer toman, computed only on the server. Phase 2 price = `basePrice × units` (hourly: 1 unit per hour; session: 1 unit per schedule window). Store the breakdown on the booking as `{ originalPrice, clubDiscount: 0, couponDiscount: 0, totalDiscount: 0, finalPayable }` so Phases 3–4 only fill it in.
- Days: schedule `day` 0 = Saturday … 6 = Friday (Jalali week, same helper as `apps/api/src/training/tehran.ts`). Dates are Gregorian `YYYY-MM-DD` evaluated in Asia/Tehran.
- Slots: hourly spaces → 60-minute slots aligned to the window start, a booking may cover 1–4 contiguous slots inside one window; session spaces → exactly one booking per schedule window per date. One booking occupies the whole space for its slots.
- Booking horizon: today … +60 days; slots in the past or less than 30 minutes from now are not bookable.
- Hold: a new booking is `pending/unpaid` with `holdExpiresAt = now + holdMinutes`; unpaid expired holds are marked `cancelled` and their slot keys deleted.
- Add `PaymentPurpose.SpaceBooking = 'space_booking'` in `packages/shared/src/wallet.ts`.
- Cancellation (customer): allowed while `pending` or `confirmed` and before start; refund the full paid amount to the wallet if `now <= start − freeCancelHours`, otherwise no refund (builder's call, logged in decisions). Owner reject/cancel → always full refund. Refund = wallet credit with an idempotency key; payment status `refunded`.
- Payout to the owner is NOT in this phase (Phase 5). A job marks `confirmed` bookings `completed` after their end time.
- Notifications via the existing notifications service for: booking created/paid (customer + owner), confirmed, rejected, cancelled, completed. Audit-log owner/admin state changes.
- Persian messages; additions only; existing suites stay green. API tests: `TEST_MONGO_DB=seko_p2 TEST_REDIS_DB=11`.

## Review Focus
- 10 parallel `POST /bookings` for the same slot → exactly one 201, nine 409; DB has exactly one active booking and one set of slot keys.
- Overlapping ranges (booking 18–20 vs existing 19–20) conflict; adjacent ranges (18–19 vs 19–20) do not.
- Booking outside the schedule, on a closed weekday, in the past, > 60 days ahead, on an unpublished/inactive space → 400/404, never a hold.
- Wallet pay with insufficient balance leaves no pending hold or slot keys; double-clicking pay (same booking, two requests) debits once.
- Expired hold frees the slot so the next customer can book it; paying an expired hold → 409 with the slot untouched.
- Customer/owner cross-access: user A reading/cancelling user B's booking, owner of space X confirming a booking of space Y → 404/403.
- Cancelling after the start time → 409; cancelling twice refunds once.
- Gateway payment callback arriving twice marks paid once (idempotent handler).

---

### Task 1: Shared types and booking schema

**Files:** Modify `packages/shared/src/wallet.ts` (add `SpaceBooking` to `PaymentPurpose`), create `packages/shared/src/booking.ts` (+ export in `index.ts`), `packages/shared/src/booking.test.ts`; create `apps/api/src/bookings/booking.schema.ts`.

**Interfaces — Produces:**
- Shared: `BookingCreateInput` (Zod: `spaceId`, `date` `YYYY-MM-DD`, `start` `HH:mm`, `units` int 1–4 default 1, `payWith: 'wallet' | 'gateway'`), `BookingCancelInput` (`reason?` ≤200), `BookingDto` (`id, spaceId, spaceName, clubName?, customerId, customerName, date, start, end, durationMinutes, price: {originalPrice, clubDiscount, couponDiscount, totalDiscount, finalPayable}, status: BookingStatus, paymentStatus: BookingPaymentStatus, holdExpiresAt?, refundAmount?, createdAt`), `AvailabilityDto` (`{ date, slots: { start, end, price, state: 'free' | 'booked' | 'past' }[] }[]`), `slotKey(spaceId, date, start)` helper.
- API collection `bookings` (indexes `{customerId:1,createdAt:-1}`, `{ownerId:1,createdAt:-1}`, `{spaceId:1,date:1}`, `{status:1,holdExpiresAt:1}`) and `booking_slots` `{ key (unique), bookingId, spaceId, date, start }`.

- [ ] **Step 1: Failing tests** (shared): `BookingCreateInput` rejects `units: 5`, bad date, bad payWith; `slotKey('s1','2026-11-25','18:00') === 's1|2026-11-25|18:00'`; `PaymentPurpose.SpaceBooking === 'space_booking'`.
- [ ] **Step 2: Run** `pnpm --filter @seko/shared test` — expect FAIL.
- [ ] **Step 3: Implement** shared + schema.
- [ ] **Step 4: Run** — expect PASS; run `pnpm --filter @seko/shared build`.
- [ ] **Step 5: Commit** `feat(bookings): shared booking types and schema`.

### Task 2: Availability and slot reservation core

**Files:** Create `apps/api/src/bookings/slots.service.ts`, `bookings.module.ts`; modify `apps/api/src/app.module.ts`; add `GET /spaces/:id/availability` in `apps/api/src/spaces/public-spaces.controller.ts` (delegating to the slots service); test `apps/api/test/booking-slots.e2e-spec.ts`.

**Interfaces — Produces:**
- `SlotsService.availability(spaceId, from: string, days: number): Promise<AvailabilityDto[]>` (days 1–14; marks `booked` where a `booking_slots` key exists, `past` for elapsed slots).
- `SlotsService.reserve(space, date, start, units, bookingId): Promise<{ end: string; durationMinutes: number }>` — validates window/horizon/lead time, inserts the keys (ordered), on duplicate key deletes what it inserted and throws `AppException('SLOT_TAKEN', 'این ساعت قبلاً رزرو شده است.', 409)`.
- `SlotsService.release(bookingId)` deletes that booking's keys.
- `GET /spaces/:id/availability?from=&days=` public, published spaces only.

- [ ] **Step 1: Failing e2e**: availability shows generated hourly slots for a Saturday window 14–18 as 4 free slots; session space shows one slot per window; `reserve` twice on the same slot → second throws 409; overlapping multi-unit ranges conflict, adjacent do not; reserve in the past / outside schedule → 400; `Promise.all` of 10 `reserve` calls for one slot → exactly one success and exactly one key set remains.
- [ ] **Step 2: Run** `TEST_MONGO_DB=seko_p2 TEST_REDIS_DB=11 pnpm --filter api exec vitest run test/booking-slots.e2e-spec.ts` — expect FAIL.
- [ ] **Step 3: Implement.** Compute slots from `space.schedule` for each date via the Jalali-weekday helper; ensure the `booking_slots.key` unique index exists (Mongoose `autoIndex` as used elsewhere; `await model.init()` in the test setup).
- [ ] **Step 4: Run** — expect PASS.
- [ ] **Step 5: Commit** `feat(bookings): availability and atomic slot reservation`.

### Task 3: Create booking, pay, cancel, expire

**Files:** Create `apps/api/src/bookings/bookings.service.ts`, `bookings.controller.ts`, `bookings.expiry.job.ts`; modify `bookings.module.ts` (register payment handler `space_booking` like `shop.module.ts:39`); test `apps/api/test/bookings.e2e-spec.ts`.

**Interfaces — Produces:**
- `BookingsService.create(user, input: BookingCreateInput): Promise<BookingDto | { booking: BookingDto; redirectUrl: string }>` — validates the space is `published`, user is not the owner, reserves slots, creates the booking `pending/unpaid` with hold, then pays: wallet → `wallet.debit` (idempotency key `booking:<id>:pay`; on insufficient balance release slots, delete the booking, 402); gateway → `payments.start` purpose `space_booking`, `refId` = booking id, returns `redirectUrl`. After payment: `paymentStatus = paid`, `status = ownerConfirmation ? 'pending' : 'confirmed'`, hold cleared.
- `BookingsService.pay(user, id, payWith)` resumes payment of a still-held booking (409 if hold expired).
- `BookingsService.cancel(user, id)` per Global Constraints.
- `BookingsService.onPaymentPaid(payment)` idempotent.
- `ExpiryJob`: every minute, release holds past `holdExpiresAt` (status `cancelled`, `paymentStatus` `unpaid`/`failed` for failed gateway payments), and mark ended `confirmed` bookings `completed`.
- Routes (any signed-in role except `super_admin`): `POST /bookings`, `GET /bookings/mine?status=`, `GET /bookings/:id`, `POST /bookings/:id/pay`, `POST /bookings/:id/cancel`.

- [ ] **Step 1: Failing e2e** covering every Review Focus bullet above that concerns create/pay/cancel/expire (use the mock gateway helpers other specs use for Zibal callbacks; control time with the same technique `expiry.e2e-spec.ts` uses).
- [ ] **Step 2: Run** the spec — expect FAIL.
- [ ] **Step 3: Implement** service, controller, job, handler registration; notifications and audit entries as in Global Constraints.
- [ ] **Step 4: Run** the spec plus `booking-slots` — expect PASS.
- [ ] **Step 5: Commit** `feat(bookings): create, pay, cancel and expire bookings`.

### Task 4: Owner and admin booking management

**Files:** Create `apps/api/src/bookings/owner-bookings.controller.ts`, `admin-bookings.controller.ts`; modify `bookings.service.ts`; test `apps/api/test/bookings-owner-admin.e2e-spec.ts`.

**Interfaces — Produces:**
- Owner (`club_manager`, `coach`): `GET /bookings/owner?status=&spaceId=`, `POST /bookings/owner/:id/confirm` (only `pending/paid` when `ownerConfirmation`), `POST /bookings/owner/:id/reject` body `{ reason }` (full refund, slot released) — only for spaces the caller owns.
- Admin (`super_admin`): `GET /admin/bookings?status=&q=&page=`, `POST /admin/bookings/:id/cancel` (full refund, audited).

- [ ] **Step 1: Failing e2e**: owner sees only own spaces' bookings; confirm moves to `confirmed`; reject refunds and frees the slot; another owner → 404; confirm on an already confirmed booking → 409; admin list and cancel with audit entry; students → 403.
- [ ] **Step 2: Run** — expect FAIL. **Step 3: Implement.** **Step 4: Run** — expect PASS.
- [ ] **Step 5: Commit** `feat(bookings): owner and admin booking management`.

### Task 5: Web — slot picker, checkout, my bookings, owner bookings

**Files:** Create `apps/web/src/features/bookings/api.ts`, `apps/web/src/pages/spaces/BookingPanel.tsx` (used by `SpaceDetailPage`), `apps/web/src/pages/bookings/CheckoutPage.tsx`, `MyBookingsPage.tsx`, `apps/web/src/pages/bookings/owner/OwnerBookingsPage.tsx`, `apps/web/src/pages/admin/bookings/AdminBookingsPage.tsx`; modify `SpaceDetailPage.tsx` (replace the disabled «رزرو — به‌زودی» button), `routes`, `lib/nav.ts` (student/coach/club_manager «رزروها»; admin «رزروها»), tests next to each page.

**Interfaces:** Consumes the Task 2–4 APIs. Routes: `/spaces/:id/book` (checkout, signed-in), `/bookings` (mine), `/club/bookings` and `/coach/bookings` (owner), `/admin/bookings`.

- [ ] **Step 1: Failing tests** (mock fetch): detail page renders date chips (Jalali) and slot grid with booked slots disabled and selected slot highlighted; choosing a slot enables «ادامه و پرداخت»; checkout shows the price breakdown from the server and pays by wallet (shows balance) or gateway (redirect); 409 «ساعت رزروشده» shows the Persian message and refreshes slots; my-bookings tabs (پیش‌رو / گذشته / لغوشده) with status pills and a cancel button that shows the refund rule; owner list confirm/reject with a reason; admin list.
- [ ] **Step 2: Run** `pnpm --filter web exec vitest run src/pages/bookings src/pages/spaces src/pages/admin/bookings` — expect FAIL.
- [ ] **Step 3: Implement** per designs 02 and 03; screenshots at 1440 and 390 with `apps/web/scripts/shot.mjs`, saved under `docs/design/training-spaces/phase2-shots/` and compared with the PNGs.
- [ ] **Step 4: Run** the tests — expect PASS. **Step 5: Commit** `feat(web): booking flow, my bookings and owner/admin booking screens`.

### Task 6: Verification

- [ ] Run `pnpm -r build`; `pnpm --filter @seko/shared test`; `TEST_MONGO_DB=seko_p2 TEST_REDIS_DB=11 pnpm --filter api test`; `pnpm --filter web test` — all green (known flaky: `trust-proxy`, `identity-sec-p25`; re-run alone).
- [ ] Add a «Training spaces — Phase 2» section to `HANDOFF.md` and rulings (cancel/refund rule, horizon, slot model, no payout yet) to `docs/superpowers/decisions-phase5.md`; commit `docs: phase 2 handoff and decisions`.
