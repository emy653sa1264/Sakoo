# SEKO — handoff

State of the project for whoever picks it up next. Last updated 2026-12-23.

## Resume here (last session, 2026-12-23)

**Last requests:** review the whole project, fix bugs and logic, bring it in line with the owner's revenue / league / gamification spec, then walk through it as every kind of user and report; then push to GitHub.

**Done:**
- One central revenue engine and ledger, with an admin report by date range in «کارمزد و درآمد».
- Free gamification (`/game`, `/admin/game`): points, levels, missions, streaks, personal and team boards, sponsor slot.
- Parents section (`/parent/services`, 85 / 15), league entry fee, parent-confirmed league missions, coach 15% on platform competitions.
- Payment fixes: settlement and refund jobs that could get stuck or lose a refund, interrupted paid joins, payouts above 100% of a club fee.
- Phone menu for students and parents, wallet width on phones, no phone tab leads to an unbuilt page.
- Rulings: last section of `docs/superpowers/decisions-phase5.md`.

**Test results:** INCOMPLETE. The API suite was stopped by low memory after 16 of 87 files (see the numbers in the commit message); the web and shared suites have not been run in full since the last changes. Finish them before merging to `main` and pushing.

**Found in the walkthrough, not built (owner to choose):**
1. No birth date on accounts, so no age rules: a child can spend from their own wallet and register without a parent's consent.
2. Club manager and legal entity menus still have «به‌زودی» pages: club classes, programs, attendance, progress, finance, registrations, announcements; org profile, members, coaches, classes, programs, performance, finance, access.
3. Date fields are Gregorian (mm/dd/yyyy) in a Jalali app.
4. `/game`, `/courses` and `/challenges` use the public layout: the bottom tabs disappear there and «پنل من» is the way back.
5. At 200% text size, the wallet, income dashboard and game pages scroll sideways.
6. The referee page `/competitions/refereeing` is in no menu.
7. «کارمزد پلتفرم» in settings is stored but used nowhere.

**Not deployed:** no server yet (see «Before going live»).

**Local demo:** start the Docker Mongo / Redis containers; API `node dist/main.js` in `apps/api` with `MONGO_URI=mongodb://localhost:27017/seko_demo REDIS_URL=redis://localhost:6379/8 PORT=3077 WEB_ORIGIN=http://localhost:5301`; web `VITE_API_TARGET=http://localhost:3077 npx vite --port 5301` in `apps/web`.
This machine's disk is full: run one test suite at a time (API in groups of about 8 files, web with `--maxWorkers=2`).

## Where things are

- **Code:** `main` on GitHub `emy653sa1264/Sakoo`. That repository was emptied and replaced with this one on
  2026-11-16; a full backup of its previous history (all 7 branches) is the git bundle
  `C:\Users\emy65\Sakoo-github-backup-2026-11-16.bundle` on the original developer's machine.
- **How to run it:** [`README.md`](README.md). **How to deploy it:** [`DEPLOY.md`](DEPLOY.md).
- **Why things are the way they are:** every non-obvious decision is recorded as a «Ruling» with what it costs if
  wrong, in `docs/superpowers/decisions-phase2.md`, `-phase3.md` and `-phase4.md` (phase 4 runs to p25).
- **Plans for each phase:** `docs/superpowers/plans/`. **Spec:** `UXUI Images/Jp.txt` + boards 01–07.

## Status

Feature-complete against the original plan, plus the follow-up requests below. All suites green at the last
merge: API 388 e2e tests, web 463, shared 32; web build within the 500 kB per-chunk budget.

| Area | State |
|---|---|
| Accounts, roles, registration + admin review | Done. Role chosen first on `/register`; «ورود به‌عنوان» on login; role switcher in every panel. |
| One person = one account = one national ID | Done (p25). ID binds on admin approval; identity locked once verified; coach-typed IDs are unverified and never block the real owner. |
| Coaches ↔ students | Done. Several coaches per student (`coach_links`); add by coach code; coach invitations need the student's national ID; 30-day block after a decline. |
| Coach: classes, attendance, programs, progress, badges, finance, reminders, messages | Done. |
| Student / parent panels | Done. |
| Professional clubs, video review, certificates, QR verification | Done; admin can create/edit/publish clubs. |
| Wallet, Zibal payments, withdrawals | Done; real Zibal adapter implemented, **never called live**. |
| SMS (OTP, reminders) via Kavenegar | Done; real adapter implemented, **never called live**; reminders go through a durable Redis queue. |
| Shop, blog, admin reports/users/settings | Done. |
| Sellers («فروشنده») / marketplace | Done (p26): seller role and store, own products, orders split per seller, ship/cancel, buyer «دریافت کردم» or 10-day auto-settlement minus `sellerCommissionPercent`; buyer «گزارش مشکل» holds the payout until the admin resolves it; suspending a seller closes their store. |
| Content pages (terms, privacy, FAQ, about) | Done; wording is a sensible draft, **not legal advice** — have it reviewed. |
| Required-field marks | Done (red asterisk via CSS + `aria-required`). |
| User-suggested sports | Done; published when the suggester's application is approved. |
| Deployment | Done and verified locally (Caddy + api + mongo + redis, backups, smoke test, rollback). **No server yet.** |

## Phase 4 additions (latest)

- **Coach revenue share** (settings `coachShare`): per purchase kind (shop order, club fee), percent or fixed, edited in admin settings. Base is what SEKO keeps; link must be 7+ days active; approved coaches only; split equally. Ledger kind `coach_share`.
- **Revenue-share beneficiaries** (`/admin/revenue-shares`): business owner or other parties with their own wallet, percent or fixed per purchase kind. Percent total (coach + beneficiaries) is capped at 100% per kind. Ledger kind `revenue_share`.
- **Judges**: admin keeps a judges list, assigns exactly 3 per video, records and approves/rejects each evaluation; 2+ approvals approve, 2+ rejections reject, otherwise correction. Optional: with no panel the old direct review still works.
- **Judge fee**: platform default plus per-judge override; credited to the judge's wallet (`judge_fee`) on admin approval of an evaluation; owed-only when the judge has no linked account.
- **Appeals**: after rejection the student can file one appeal per attempt; admin upholds (approved) or denies (one more upload, then final).
- **Certificate templates** per club and discipline, with editable indicators.
- Rulings: see p27, p28, p29 in `docs/superpowers/decisions-phase4.md`.
- Known: the full API suite had one failure in `trust-proxy.e2e-spec.ts` on an earlier run and `identity-sec-p25` is flaky under load; both pass alone when re-run. Verify before release.
- **Training spaces - Phase 0** (branch `phase0-foundation`): shared `spaces.ts` enums and `SpacesSettings`; `spaces` block and `features.competitions` flag in platform settings; global audit log (`GET /admin/audit-logs`, settings changes recorded). Rulings: `docs/superpowers/decisions-phase5.md`.

## Training spaces - Phase 1 (branch `phase1-spaces`)

- **API** (`apps/api/src/spaces/`, collection `spaces`): owner routes `/spaces/mine` (club managers with a club profile, approved coaches), admin queue `/admin/spaces` (approve, reject with reason, activate/deactivate, edit; each writes an audit entry `space.*`), public `GET /spaces` and `/spaces/:id` (published only, no owner contact).
- **Status flow**: `pending -> published` or `rejected`; `published <-> inactive`. Owner edits of name, description, images, address, sport or equipment send a published space back to `pending`; schedule, price, pricing type and capacity do not. `approved` is unused in this phase.
- **Web**: public `/spaces` and `/spaces/:id` («رزرو» disabled, «به‌زودی»); owner pages `/club/spaces` and `/coach/spaces` (list, new, edit); admin `/admin/spaces` (queue with pending badge) and `/admin/spaces/:id/edit`.
- **Shared**: `space-input.ts` (SpaceInput, SpacePatch, SpaceSearchQuery, DTO types), notification type `space_status_changed`.
- Not yet: bookings, offers, coupons, earnings KPIs, ratings, city name on cards (Phases 2-3). Screenshots: `docs/design/training-spaces/phase1-shots/`.
- Rulings: see Phase 1 in `docs/superpowers/decisions-phase5.md`.

## Training spaces - Phase 2 (branch `phase2-bookings`)

- **API** (`apps/api/src/bookings/`, collections `bookings` and `booking_slots`): `GET /spaces/:id/availability?from=&days=` (public, published only), customer `POST /bookings`, `GET /bookings/mine?tab=|status=`, `GET /bookings/:id`, `POST /bookings/:id/pay|cancel`, owner `GET /bookings/owner`, `POST /bookings/owner/:id/confirm|reject`, admin `GET /admin/bookings`, `POST /admin/bookings/:id/cancel` (audited `booking.*`).
- **No double booking**: each booked hour is a row in `booking_slots` with a unique `key` (`spaceId|date|HH:mm`); inserting the keys is the reservation (standalone Mongo, no transactions; a partial insert is rolled back). Covered by the 10-parallel-requests test.
- **Payment**: wallet (`wallet.debit`, key `booking:<id>:pay`) or Zibal (`payments.start`, purpose `space_booking`, idempotent handler). A booking is `pending/unpaid` with `holdExpiresAt` until paid; `BookingsExpiryJob` (every minute) releases expired holds, completes ended bookings, and cancels paid bookings the owner never confirmed before the start (full refund).
- **Web**: booking panel on `/spaces/:id`, checkout `/spaces/:id/book`, `/bookings` (mine), owner `/club/bookings` and `/coach/bookings`, admin `/admin/bookings`. Screenshots: `docs/design/training-spaces/phase2-shots/`.
- Not yet: payout to owners and commission (Phase 5), club discounts and coupons (the price breakdown fields exist and are 0), offers, ratings. Rulings: Phase 2 in `docs/superpowers/decisions-phase5.md`.

## Before going live

1. Get a server (ideally in Iran) and a domain; follow `DEPLOY.md`.
2. Fill `deploy/.env.prod`: Zibal live merchant, Kavenegar API key + a verify/lookup OTP template, strong secrets.
3. Do the manual live checks in `DEPLOY.md`: a real OTP, a small real payment, a cancelled payment.
4. Have the terms and privacy text reviewed (Iranian e-commerce and consumer law; consider eNamad).
5. Add a support contact (there is none in the app yet; the content pages refer to «پشتیبانی»).
6. Schedule `deploy/backup.sh` in cron and copy backups off the server, encrypted.

## Not done / next candidates

- **A student / child without their own phone**: an account belongs to a person and a mobile; a parent and child
  sharing one phone need separate numbers today.
- **Admin tool to resolve national-ID conflicts** (e.g. a typo bound by a coach, or duplicates the startup backfill
  skipped — it logs a warning each boot).
- **Club-manager rosters** show one row per (student, coach) pair, so a student with two of the club's coaches
  appears twice.
- Pending invitations cannot be withdrawn by the coach (only declined by the student).

## Working notes

- Never commit `deploy/.env.prod`; it is gitignored. `apps/api/.env` is for development only.
- The demo seed refuses to run unless both drivers are mock; it is idempotent.
- On a machine that cannot reach Docker Hub, use the ArvanCloud mirror images (see `DEPLOY.md`).
- Tests: run API suites with distinct `TEST_MONGO_DB` / `TEST_REDIS_DB` when running several at once.

## Competitions placeholder — Phase 7

- Exists: public route `/competitions` (page `apps/web/src/pages/competitions/CompetitionsComingSoonPage.tsx`, copy «به‌زودی»), a «مسابقات» item (Trophy icon) in every role menu in `apps/web/src/lib/nav.ts`, and in the public header with a small «به‌زودی» pill. Sidebars show no pill.
- Not built: no API, database, competition roles, registration, scoring or cards. The `features.competitions` flag is not read yet.
- The competition engine (auto categories, bracket generation, referee results) is design-only: `docs/design/training-spaces/` boards 07-09 and 12.
- Screenshots: `docs/design/training-spaces/phase7-shots/`.

## Training spaces — Phase 4 (coupons, branch `phase4-coupons`)

- Exists: shared schemas (`packages/shared/src/coupon.ts`), API module `apps/api/src/coupons/` (admin CRUD, bulk up to 500, pause/activate, stats with redemptions and revenue impact, expiry job, `resolve` / atomic `redeem` / `release`, `POST /coupons/check` rate-limited 20/min per user), admin page `/admin/coupons`, and the checkout hookup.
- Checkout: `BookingCreateInput.couponCode` (also `couponCode` on `POST /bookings/quote`). `couponResolverProvider` registers `COUPON_RESOLVER` in `PricingModule`. `BookingsService.create` redeems after the slot is reserved and before payment; any failure (bad code, last use taken, no funds) leaves no hold, no offer claim and no coupon use. `Booking.couponId` records the redemption.
- Release rules: given back when a booking is cancelled or expires unpaid (also first-payment failure); kept when a paid booking is refunded.
- Free bookings: a final price of 0 (100% coupon) is settled without wallet debit or gateway, even when `payWith` is gateway; cancelling it credits nothing.
- Web: checkout coupon box (`/coupons/check`, live `/bookings/quote`, Persian reason, stacking note) in `apps/web/src/pages/bookings/CheckoutPage.tsx`; admin page `apps/web/src/pages/admin/coupons/`.
- Screenshots: `docs/design/training-spaces/phase4-shots/`.
- Tests: `TEST_MONGO_DB=seko_p4 TEST_REDIS_DB=13 pnpm --filter api test`; coupon suites are `coupons-admin`, `coupons-redeem` (the two concurrency tests) and `coupons-booking`.

## Training spaces — Phase 3 (pricing engine and offers, Tasks 1-4)

- Exists: `computePrice` / `offerFinalPrice` and the `PricingCoupon` type in `packages/shared/src/pricing.ts` (the only price arithmetic; integer toman, discounts floored, never below 0). Offers API in `apps/api/src/offers/`: owner `POST/GET /offers/mine`, `PATCH /offers/mine/:id`, `POST /offers/mine/:id/pause|activate`; public `GET /offers?sportId=&cityId=&page=` and `GET /spaces/:id/offers`; `OffersExpiryJob` (every minute, expires overdue offers and offers whose slot has started). Web: owner page «پیشنهادهای تخفیفی» (`/club/offers`, `/coach/offers`), «پیشنهادهای ویژه» strip on `/spaces`, offer slots on the space detail page.
- Not done (Task 5, waits for Phase 2 bookings): `PricingService.quote`, `POST /bookings/quote`, bookings charging the offer price, offer -> `booked` on payment and back to `active` when a hold expires, `offer` on availability slots. Until then `OffersService.assertSlotFree` only checks the weekly schedule and the future, not existing bookings.
- Screenshots: `docs/design/training-spaces/phase3-shots/` (1440 and 390).

### Phase 3, Task 5 — bookings use the pricing engine and offers

- `apps/api/src/pricing/`: `PricingService.quote` (base price x units, the slot's active offer, optional coupon through `computePrice`), `claimOffer` / `restoreOffer`, `PricingModule` (imported by `BookingsModule`). The coupon hook is the optional `COUPON_RESOLVER` provider (token and `CouponResolver` type in `pricing.tokens.ts`); register it in `PricingModule`. With no provider, coupon codes are ignored.
- `POST /bookings/quote` (signed in) returns `{ breakdown, offerId?, couponId? }`. `BookingsService.create` ignores any client price, quotes on the server, stores the full breakdown (plus `offerId`) on the booking. Booking create does not take a coupon code yet and does not redeem coupons: that is the Phase 4 hookup.
- The offer turns `booked` when its booking is created (atomic claim), so a held slot's offer leaves the public list; it returns to `active` when the unpaid hold expires, is cancelled, or the first payment fails (unless the offer itself expired). After payment it stays `booked`.
- `OffersService.assertSlotFree` now delegates to `SlotsService.assertFree` (schedule, horizon, lead time, and slots booked or held). Availability slots carry `offer: { percent, finalPrice }` for a free slot with an active offer on exactly that slot.
- Web: `BookingPanel` shows offer slots (yellow, old price, percent) and totals the offer price for a one-hour pick; `CheckoutPage` shows the server quote (breakdown with «تخفیف ویژه» / «کد تخفیف») and pays the quoted amount.

## Training spaces — Phase 5 (commission and owner earnings, branch `phase5-commission`)

- Exists: shared `packages/shared/src/earnings.ts` (`computeCommission`, `resolveCommissionPercent`, DTOs, schemas) and wallet kind `space_earning`. API module `apps/api/src/earnings/`: ledger `space_earnings` (unique `bookingId`, immutable amounts), `commission_overrides` (scope `space` or `owner`), `EarningsService` (quote, record, voidForBooking, recordMissing, settleDue, mine, overview), `CommissionService`.
- Flow: `BookingsService.markPaid` stores `commissionPercent / commissionAmount / ownerEarning` on the booking and writes the ledger row; a refund > 0 voids a pending row; `BookingsExpiryJob` (every minute) back-fills missing rows and credits owners after the session end (idempotency key `earning:<bookingId>:settle`).
- Endpoints: `GET /earnings/mine` (club_manager, coach; `from`, `to`, `page`, `pageSize`); super admin `GET|PATCH /admin/commission`, `PUT|DELETE /admin/commission/overrides/:scope/:id`, `GET /admin/commission/history`, `GET /admin/earnings/overview` (Phase 6 analytics can reuse it).
- Web: «درآمد من» (`/club/earnings`, `/coach/earnings`), admin «کارمزد و درآمد» (`/admin/commission`).
- Tests: `apps/api/test/earnings.e2e-spec.ts`, `packages/shared/src/earnings.test.ts`, web `MyEarnings.test.tsx` and `AdminCommission.test.tsx`. Decisions: `docs/superpowers/decisions-phase5.md`.
- Not done: refunds after settlement are not supported (logged only); admin override entry is by id (no picker); no payout export.

## Training spaces — Phase 6 (analytics and export, branch `phase6-analytics`)

- Exists: API module `apps/api/src/analytics/` (service, controller, `xlsx.ts`, `pdf.ts`, `rtl.ts`), shared `packages/shared/src/analytics.ts` (`AnalyticsQuery`, DTOs, `EXPORT_ROW_CAP`). New deps in `apps/api`: `exceljs`, `pdfkit`, `vazirmatn` (font), dev `@types/pdfkit`, `pdfjs-dist` (tests read the PDF text layer).
- Endpoints (super admin): `GET /admin/analytics/financial`, `GET /admin/analytics/marketing`, and `.../financial|marketing/export.xlsx|pdf` with the same query (`from`, `to`, `sportId`, `cityId`, `spaceId`, `ownerId`, `status`, `granularity`).
- Web: `/admin/analytics/financial` («تحلیل مالی») and `/admin/analytics/marketing` («تحلیل بازاریابی») in the admin nav: filter bar, KPI cards, CSS bar charts, tables, «خروجی Excel» / «خروجی PDF».
- Tests: `apps/api/test/analytics.e2e-spec.ts`, `analytics-rtl.e2e-spec.ts`, web `pages/admin/analytics/Analytics.test.tsx`. Definitions and rulings: `docs/superpowers/decisions-phase5.md` (Phase 6).
- Not done: PDF was not rasterised for a visual check (only text-layer order verified); space / owner filters take ids; coupon analytics depend on Phase 4 checkout writing `coupon_redemptions` (stored booking `couponDiscount` is used meanwhile); refunds after settlement are not modelled (Phase 5 limitation).

## Training spaces — Phase 8 hardening (branch `phase8-hardening`)

- Checked: (1) permissions of every route from phases 1-7 in one table-driven spec (`apps/api/test/permissions-matrix.e2e-spec.ts`: 401 anonymous, 403 wrong role, 404 cross-owner / cross-customer, public routes open), hostile query strings / ids / bodies over all list and detail routes (no 5xx), mass assignment and operator injection (`robustness.e2e-spec.ts`); (2) money consistency under concurrency (`money-consistency.e2e-spec.ts`): wallet idempotency, parallel pay, cancel/reject/admin-cancel races, gateway callback replay, slot double-booking (single and overlapping ranges), coupon total and per-customer limits, offer double-claim, hold release and settlement run concurrently / twice; (3) startup `IntegrityService` (`apps/api/src/settings/integrity.service.ts`, test `integrity.e2e-spec.ts`); (4) input robustness (Persian/Arabic digits, pagination caps, invalid ids); (5) web navigation and 390px screenshots (`docs/design/training-spaces/phase8-shots/`, 15 pages, 0 px horizontal overflow).
- Defects fixed: public marketplace search endpoints had no rate limit (now 300/min per IP, `common/public-rate-limit.guard.ts`); Persian/Arabic digits in numeric query params and in booking / offer dates and times gave 400 (now accepted); non-student roles had no «رزرو فضای تمرین» / «رزروهای من» entry in their menus (customer bookings were unreachable for coach, club, parent, org, seller); dense analytics charts showed unreadable truncated axis labels; the financial analytics date range reversed in RTL. Everything else tested held without code changes.
- Tests added: API permissions-matrix (6), robustness (7), money-consistency (14), integrity (5); web `nav-links.test.ts` (15) and `charts.test.tsx` (2); shared booking digits test. Final counts: API 78 files / 660 tests, web 108 files / 586 tests, shared 83, `pnpm -r build` ok.
- Remaining risks: a crash between a booking turning `cancelled` and the refund credit leaves a paid, cancelled booking with no refund until someone retries (no reconciliation job; the idempotency key makes a retry safe); coupon redemption is three atomic steps without a transaction (a crash can leak one use, never over-redeem); offer duplicate check is not race-proof (no unique index); the per-IP public limit depends on `TRUST_PROXY` being set correctly behind a reverse proxy (otherwise all visitors share the proxy IP); club-manager and organisation dashboards still have placeholder pages from earlier phases; analytics date inputs are native browser date pickers (Gregorian).
- Run: `TEST_MONGO_DB=seko_p8 TEST_REDIS_DB=11 pnpm --filter api test`; rulings in `docs/superpowers/decisions-phase5.md` (Phase 8).
## Training spaces — Phase 9 (competitions API, branch `phase9-competitions`)

- Exists: shared `competition-engine.ts` (age, gender, four weight models, `categorize`), `competition-bracket.ts` (single elimination with byes and club separation, round robin, standings with configurable tie-breakers, elimination placements), `competition.ts` (zod schemas, DTOs, statuses); API module `apps/api/src/competitions/` (schemas, `competitions` / `registrations` / `brackets` / `cards` / `competition-earnings` services, controllers, minute job). Collections: `competitions`, `competition_categories`, `competition_registrations`, `competition_brackets`, `competition_matches`, `athlete_cards`, `competition_earnings`.
- Contract (every route, request and response shape): `docs/superpowers/plans/2026-11-19-phase9-competitions.md`, section "API contract". Rulings: `docs/superpowers/decisions-phase5.md` (Phase 9). Routes live under `/competitions` (public list/detail/brackets/standings), `/competitions/manage/...` (organizer), `/competitions/registrations|cards|my-schedule|:id/register` (student/parent), `/competitions/refereeing` and `/competitions/matches/:id/result|confirm|correct` (referee), `/admin/competitions` (approval queue), `/public/competition-cards/:code` (verify).
- Tests: `apps/api/test/competitions-lifecycle|registration|brackets.e2e-spec.ts`, `competition-helpers.ts`; shared `competition.test.ts`.
- Web: not built (the `/competitions` page is still the Phase 7 placeholder). The web agent should add the new `CompetitionNotificationType` values to the notification icon map, use `categorize` from shared for the eligibility preview, render the card QR from `qrPayload`, and add admin/organizer pages per designs 07-09 and 12.
- Not done: group stage and double elimination formats, third-place match, club bulk registration, document uploads, competition revenue in analytics (see the Phase 9 gaps in the decisions file).

## Training spaces — Phase 9 (competitions web, branch `phase9-web`)
- Built on `phase9-competitions` (shared + API). Web only: `features/competitions/api.ts` (typed client for every contract route), `pages/competitions/*` (public list/detail/register/my/cards/verify/referee, `manage/*` organizer + admin), `routes/competitions.tsx`, nav entries «مسابقات من» (club, coach) and «مدیریت مسابقات» (admin).
- Tests: `pages/competitions/Competitions.test.tsx` (17) and `manage/Manage.test.tsx` (9); full web suite 107 files / 590 tests green before the referee page, `pnpm -r build` green.
- Screenshots (API fixtures, no backend) in `docs/design/training-spaces/phase9-shots/`, 390 and 1280 px, zero horizontal overflow. Rulings and gaps: `docs/superpowers/decisions-phase5.md` (Phase 9 web).

## Revenue split, challenges, ads, courses, coach income, onboarding (2026-12)

- **Split arithmetic:** `packages/shared/src/revenue.ts` (`percentOf`, `splitGross`). Admin rules in settings `revenue` (screen «کارمزد و درآمد»): competition organizer % (empty = booking commission), challenge coach % (0), platform course teaching-coach % (5), coach course % (85). Percent of gross.
- **Challenges** (`/challenges`, admin `/admin/challenges`): wallet payment, one self-reported check-in per Tehran day, no refunds.
- **Coach ad box:** one per coach (text + https link), shown to their students and parents; admin hides at `/admin/coach-ads`.
- **Courses** (`/courses`, `/coach/courses`, `/admin/courses`): lessons with text / video (100 MB); coach courses need approval, admin courses publish at once and name a teaching coach; wallet or gateway; videos are downloaded whole before playing.
- **Coach income dashboard** (`/coach/analytics`): by source and Jalali month, per-transaction coach / platform split where the purchase is known (not for store orders or challenge shares).
- **Onboarding:** «شروع کار» checklist on coach, student, parent, club and seller homes (`GET /onboarding/:role`, derived from data); progress bars on courses and challenges; stage bars on course approval and bookings.
- **Store links:** a coach is paid on a store order only when their own student (or a student's parent) bought through the coach's link (`?ref=<code>`, kept 7 days; the link must also be over 7 days old, as before). Rule «سهم مربی از خرید» (default 10% of the full price, never above what SEKO keeps). This also fixed: orders with seller parts never paid any coach / beneficiary share.
- **Store contracts:** admin «فروشگاه‌ها» records each store's commission %, contract number, date and signed copy; the rate is fixed on each order when paid. Contracts are recorded, not signed in the platform.
- **Tuition cut:** coach keeps 100% by default; admin sets the coach percent in «کارمزد و درآمد» (`revenue.tuitionCoachPercent`). Fixed per payment, new payments only.
- **Leagues** (`/student/leagues`, `/coach/leagues`, `/admin/leagues`): up to 16 stages, default 30 days, 1-3 missions each. Attendance, challenge check-ins and course lessons count automatically from the day of joining (each activity once, in stage order); other missions are approved by the student's coach for the current stage. 100 points per stage, a league badge every 4, ranking shows first name + initial. No money or discount value. A league cannot be edited after creation (stop it and make a new one).
- **Pro club fee split:** coach 10% («تنظیمات» → «سهم مربی از خرید», on by default), judges 30% split in three (`revenue.clubJudgesPercent`, fixed when the panel is assigned; each is paid when their evaluation is approved), platform the rest. At 0% the old flat judge fees apply. A second panel after an appeal is paid again.
- **Tidy-up:** sidebar menus are collapsible groups (`section` in `lib/nav.ts` starts one); «کارمزد و درآمد» is one split table (also edits the coach club share); leagues open on the current stage with a dot path; coach home has one «ابزارهای رشد» card. Screenshots: `docs/design/tidy-shots/`.
