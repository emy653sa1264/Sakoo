# Phase 5 (training spaces) - decisions log

**Phase 0 defaults (spaces settings, platform settings document)**
- `commissionPercent` 10 (integer 0-50), `commissionBasis` `final_price`, `allowCouponStacking` false.
- `holdMinutes` 15 (5-120), `freeCancelHours` 24 (0-720), `ownerConfirmation` false.
- `features.competitions` defaults to false.
- A partial `spaces` or `features` patch merges per key; unknown keys and out-of-range values return 400 and store nothing.
- Audit entries record only keys whose value changed (dotted path with before/after); a rejected patch writes no entry.

**Phase 1 (training spaces)**
- Owner kind: an approved club manager (needs a club profile, else 403) creates club spaces; any other approved coach creates personal spaces. A user holding both roles is treated as a club manager.
- Space images are the owner's own `photo` files; they are published (public file flag) when the space is saved so the token-free `/public/files/:id` route can serve them. Side effect: a pending space's image URLs are reachable by anyone who knows the file id.
- Admin edit leaves images untouched unless changed; new images must belong to the space owner (admin cannot attach own uploads).
- Admin edits never send a published space back to `pending`; owner edits of moderated fields do.
- Approve/reject only from `pending` (409 otherwise); activate only from `inactive`, deactivate only from `published` (409 otherwise).
- Public search: `q` is regex-escaped and matched case-insensitively against normalized name + club (or owner) name; `day` matches any weekly window on that day; sort newest published first.
- Owner notified on approve and reject (type `space_status_changed`).

**Phase 7 (competitions placeholder)**
- `/competitions` is public (inside the public layout); signed-in role menus link to the same page, including admin.
- The «به‌زودی» pill appears only in the public header (the sidebars have no badge slot); the page's heading is «به‌زودی», with «مسابقات» as a subtitle above the card.
- `/competitions/*` sub-paths fall through to the not-found page.

**Phase 2 (bookings)**
- Slots: hourly spaces give 60-minute slots from each window start (a trailing partial hour is not bookable); one booking covers 1-4 contiguous hours inside one window; session spaces give one booking per window. A booking occupies the whole space (capacity is not shared).
- Price = `basePrice x units` (session: `basePrice`), stored with the breakdown `{ originalPrice, clubDiscount: 0, couponDiscount: 0, totalDiscount: 0, finalPayable }`.
- Horizon today ... +60 days (Asia/Tehran); slots starting in less than 30 minutes are not bookable and are listed as `past`.
- Hold: `holdMinutes` from settings. An expired unswept hold never blocks the next customer (the create path releases expired holds of that space/date and retries once). Paying an expired hold is 409 `HOLD_EXPIRED` and releases only that booking's own keys.
- Customer cancellation (pending or confirmed, before start): full wallet refund if `now <= start - freeCancelHours`, otherwise no refund (booking stays `paid`, `refundAmount` 0). An unpaid hold just frees the slot.
- Owner reject (pending or confirmed, paid, before start) and admin cancel (pending or confirmed) always refund in full. Owners see only paid or refunded bookings (not unpaid holds).
- A gateway payment that arrives after the hold was released or the booking cancelled is credited to the wallet (`space_refund`), never lost.
- Extra: paid bookings still `pending` (owner confirmation) when the start passes are cancelled by the job with a full refund. Failed or expired gateway payments mark the released hold `failed`.
- New wallet entry kinds `space_booking` and `space_refund`; notification types `booking_created|confirmed|rejected|cancelled|completed`.
- No payout to owners and no commission in this phase (Phase 5). The checkout shows the price from the server's availability slots; the free-cancel and hold durations are described generically in the UI because the settings are admin-only.
**Phase 4 (coupons), Tasks 1-4**
- Codes: normalized to ASCII digits, whitespace removed, uppercase; 4-24 chars of A-Z, 0-9, `-`. Auto codes `XXXX-XXXX` (optionally `PREFIX-XXXX-XXXX`) from the look-alike-free alphabet; bulk prefix is normalized, invalid characters dropped, max 8.
- Redemption is three atomic single-document steps (no transactions): unique per-booking `coupon_redemptions` row (idempotency), guarded upsert on `coupon_usages` (per-customer limit), guarded `$inc` on `coupons.usedCount` (`$expr usedCount < totalUsageLimit`, status/window checked in the filter). A failed step undoes the earlier ones. A process crash between steps can leak one count (errs toward fewer redemptions, never more than the limit).
- `redeem` failures all return 409 `COUPON_EXHAUSTED` (limits, paused, expired, not started, unknown id). `redeem` takes an optional 4th arg `discount` (stored for revenue-impact stats) for Task 5.
- `release(bookingId)` is exactly-once via `releasedAt`; unknown bookings are a no-op. Refund after payment keeps the usage (not released); only unpaid cancel/expiry releases (Task 5).
- Editing: the code is immutable; `usedCount` is never touched; lowering `totalUsageLimit` below `usedCount` is 400, enforced with a guarded update so it also holds under a racing redemption. PATCH applies no create-time defaults. Activating an expired coupon is refused (400); extend `expiresAt` first.
- `eligibleCustomerIds` accept user ids or mobiles (Persian digits ok); unknown entries give a 400 listing them.
- Expiry job (`CouponsJob`, every minute, not scheduled under NODE_ENV=test) flips active coupons past `expiresAt` to `expired`; `resolve` also checks `expiresAt` directly so a stale status never lets one through.
- `POST /coupons/check` is for signed-in users only and rate-limited to 20 checks per user per minute (Redis); anonymous gets 401, so code existence is never revealed publicly.
- Extra route `GET /admin/coupons/generate-code` (used by «ساخت خودکار»).
- Web: native `datetime-local` inputs for start/expiry; «ذخیره پیش‌نویس» from the design is not built (no draft status; a coupon can be created then paused); space-specific targeting has no UI yet (API supports `applicableSpaceIds`).
**Phase 3 (pricing and offers, Tasks 1-4)**
- Stacking off with both a club offer and a coupon: the coupon is computed on the original price and wins only if strictly larger; on a tie the club offer wins. The losing discount is zeroed (`clubDiscount` 0 when the coupon wins) and `couponSkippedReason` is `stacking_disabled`. A coupon that discounts 0 reports `no_effect`.
- Percentage coupons: floor, then cap by `maxDiscount`; every coupon is clamped to the price it applies to. Invalid input (negative, NaN, fractional money, percent outside 0-100) throws `RangeError`.
- Offer `OfferInput` is `.strict()`: a client-sent `originalPrice`/`finalPrice` gets 400. The original price is always space `basePrice x units`; it is recomputed on percent edits and on activate, so a changed base price is picked up when an offer is re-activated.
- Slot model for offers follows the Phase 2 plan: hourly = 60-minute slots aligned to the window start, 1-4 contiguous slots inside one window; session = exactly the whole window, units 1. Dates are Tehran calendar days, slot start is Tehran time (+03:30).
- Duplicate rule is stricter than "exact range": any overlap with an `active`/`paused` (unexpired) or `booked` offer of the same space and date gives 409 `OFFER_EXISTS`. Not race-proof (no unique index); two simultaneous creates could both pass.
- Offers need a `published` space owned by the caller (other owner -> 404, unpublished -> 409). Expiry must be in the future and before the slot start.
- Public list: `active`, `expiresAt > now`, space `published`; sorted by soonest expiry. Expiry job also expires `paused` offers and offers whose slot already started.
- Owner UI: expiry is picked as «N ساعت دیگر» (1, 2, 6, 12, 24, 48) instead of a clock time; start times are generated from the space schedule for the chosen day.

**Phase 3 Task 5 (offers in bookings)**
- The offer is claimed (`active` -> `booked`) when the hold is created, not only on payment, so a held offer cannot be quoted or listed again; it is restored on hold expiry, unpaid cancellation or a failed first payment, but not when the offer has itself expired. If the claim loses a race the booking fails with 409 `PRICE_CHANGED` and the slot is released.
- An offer applies only when its `units` equal the booking's units and its start equals the slot start. A multi-hour offer therefore prices a booking of that exact length only; availability slots show offers only for one-slot offers.
- The offer percent is applied to the current base price at quote time (an offer whose space price changed still gives the stated percent off the new price). Stored breakdowns on past bookings never change.
- The client cannot send a price: `BookingCreateInput` strips unknown fields (so `price`/`finalPayable` are ignored, not 400).
- `PricingService` is in its own module to avoid a cycle (`OffersModule` -> `BookingsModule` -> `PricingModule`). Coupon redemption and `couponCode` on booking creation are left to Phase 4.

**Phase 5 (commission and owner earnings)**
- Percent resolution at payment time: space override > owner (club manager / coach user) override > platform `spaces.commissionPercent`. A "club override" is an override on the club manager's user id (one manager per club). Overrides are 0-100; the platform percent stays 0-50 (existing setting rule).
- Math: commission = `floor(basis x percent / 100)`, capped at the final payable; owner earning = final - commission (never negative). Basis is the stored final payable (`final_price`, default) or the original price when the setting is `original_price` (still capped at final).
- Commission, percent and owner earning are stored on the booking at payment time and copied to an immutable `space_earnings` row (unique `bookingId`); later percent changes never touch them.
- Settlement: after the session end (`endsAt`), by the minute job, in order: complete ended bookings, record any paid booking missing a ledger row, then credit the owner wallet (`space_earning`, key `earning:<bookingId>:settle`) and mark the row `settled`. Eligible: paid and not refunded (confirmed/completed, or a late customer cancellation that forfeited the money). Credit first, then flag; the idempotency key makes a crash retry safe.
- A refund (> 0) before settlement voids the row (status `void`, no credit, excluded from totals). Refunds only exist before the session start, so a settled row is never refunded; if one ever were, it is logged and left as is.
- Platform revenue = sum of `commissionAmount` of non-void rows (also reported for settled rows only). Admin overview filters by `paidAt` date range (Tehran day boundaries).
- Admin commission changes: the platform percent and basis go through the settings service (one audit row, entity `settings`, keys `spaces.commissionPercent|commissionBasis`); override set/clear write entity `commission` rows. History merges both. `PATCH /admin/commission` keeps the existing 0-50 platform limit; overrides allow 0-100.
- Legacy paid bookings (paid before Phase 5, no stored commission) are priced with the current rules the first time the job back-fills their ledger row, and the result is stored on the booking.
- Late customer cancellation (no refund, booking stays paid) still settles to the owner after the session end, because the customer forfeited the money; this refines the suggested "not for cancelled bookings".
- Owner earnings routes are `GET /earnings/mine` (club_manager, coach); web pages `/club/earnings` and `/coach/earnings` (nav «درآمد من»), admin page `/admin/commission` (nav «کارمزد و درآمد»). Overrides are entered by space or owner id in the admin UI (no picker yet).
**Phase 4 (coupons), Task 5 checkout**
- A coupon supplied at booking creation that cannot be used is a 409 with code `COUPON_<REASON>` and the Persian reason; a usable code that simply did not apply (club offer better, stacking off) books at the quoted price without redeeming.
- Order in `create`: reserve slot, quote, claim offer, redeem coupon (booking id as the idempotency key), create booking, pay. Each later failure undoes the earlier steps (slot, offer, coupon).
- A coupon use is released only when a booking ends unpaid (cancel, hold expiry, failed first payment, admin cancel before payment). After payment it stays used, also after a refund (user ruling).
- Final price 0: no `wallet.debit`, no gateway, no revert credit; the booking is marked paid with `payWith` wallet. The checkout button reads «ثبت رزرو رایگان».
- Resolver adapter returns null for unusable codes (the pricing engine then ignores the code); the customer-facing reason comes from `POST /coupons/check` and from the create error.

**Phase 6 (analytics and export)**
- Access: super admin only (401 anonymous, 403 other roles) on `GET /admin/analytics/{financial,marketing}` and the four export routes `.../export.xlsx|pdf`. Filters: `from`/`to` (Tehran days, inclusive; default last 30 days; max 731 days), `sportId`, `cityId`, `spaceId`, `ownerId`, booking `status`, `granularity` (`day` up to 92 days, else Jalali `month`; overridable).
- Base set: bookings with `paymentStatus` paid or refunded whose `paidAt` is in the range. Gross = sum of `finalPayable` (refunded ones included); refunds = sum of `refundAmount`; net revenue = gross - refunds.
- Platform commission = stored `commissionAmount` of paid bookings that were not refunded. Owner payouts settled / pending come from the `space_earnings` ledger (void rows count nowhere); a paid booking with no ledger row yet contributes 0 to payouts.
- Discount cost = club offer discount + coupon discount from the stored booking breakdown (works without coupon redemption rows). Net platform revenue = commission - coupon discount: coupons are treated as platform marketing cost for this view only (Phase 5 settlement itself charges owners the discounted price; club offer discounts are owner-funded and not deducted). Revisit if the platform starts funding coupons in settlement.
- Marketing: coupon rows come from unreleased `coupon_redemptions` created in the range joined to their booking (the booking filters apply); revenue impact = booking final - refund for paid bookings; usage rate = `usedCount / totalUsageLimit` (null when unlimited). Offers: offers created in the range (published) vs status `booked`; bookings with `offerId` give discount given and revenue. Conversion counts bookings created in the range (holds) vs paid/refunded and ignores the status filter. New customer = first paid booking ever falls inside the range. By sport / city / hour use booking `start` hour and revenue net of refunds.
- Export: xlsx with `exceljs` (RTL sheets, numeric cells, booking detail sheet capped at 5000 rows, header `X-Export-Truncated: true` when cut); PDF with `pdfkit` and Vazirmatn (from the `vazirmatn` package), landscape A4, tables capped at 60 rows. fontkit shapes Arabic script but reverses every Arabic-script run, so `analytics/rtl.ts` orders runs visually and pre-reverses Persian-digit runs. Verified by reading the PDF text layer with pdf.js in tests (no rasteriser was available, so no screenshot check).
- Web: `/admin/analytics/financial` and `/admin/analytics/marketing` (nav «تحلیل مالی», «تحلیل بازاریابی»); exports are fetched with the bearer token and saved as a blob. Space and owner filters are entered by id (no picker yet).

**Phase 8 (hardening)**
- Permission audit: every marketplace route (spaces, offers, bookings, coupons, earnings/commission, analytics, settings, audit logs) is covered by `permissions-matrix.e2e-spec.ts` (anonymous 401, wrong role 403, cross-owner / cross-customer 404). No guard gap was found: the global JWT guard is deny-by-default and each controller declares `@Roles`.
- A super admin calling a customer route (`POST /bookings`, `/bookings/quote`, `GET /bookings/mine`) is 403; on `GET|POST /bookings/:id[...]` it is 404 (admins have their own `/admin/bookings` routes, so the customer detail route behaves as "not yours").
- Mass assignment: Zod objects strip unknown keys everywhere (offers are strict); server-controlled fields (`status`, `ownerId`, price, commission, `usedCount`) sent by a client are ignored. Covered by a test.
- Query operators: the Express simple query parser never turns `a[$ne]=x` into an object, so such keys are ignored; operator objects in JSON bodies fail Zod string checks (400).
- Public lookups: `GET /spaces*` and `GET /offers`, `/spaces/:id/offers` are limited to 300 requests per minute per IP (Redis, fail-open on a Redis outage). Coupon check keeps its own 20/min per user limit and stays signed-in only.
- Digits: a query-string middleware converts Persian/Arabic digits to ASCII for every route (so `page=۲`, `from=۲۰۲۶-...` work); booking and offer `date` / `start` body fields accept Persian/Arabic digits (converted by the shared schemas). JSON numeric fields must still be numbers.
- Money: parallel pay, cancel / reject / admin cancel, gateway-callback replay, slot, coupon, offer-claim and settlement races were tested and held; no code change was needed. Known residual risk (not changed): a process crash between flipping a booking to `cancelled` and crediting the refund leaves a paid, cancelled booking with `refundAmount` unset and no automatic retry (the wallet idempotency key makes a manual retry safe).
- Startup integrity check (`IntegrityService`): at boot (not under NODE_ENV=test) it inserts the `platform` settings document if absent and fills only missing `spaces.*` and `features.*` keys (never overwrites), then ensures indexes of all models. Older keys keep falling back to code defaults on read, so a future change of those defaults still propagates.
- Navigation: every role except the super admin gets «رزرو فضای تمرین» (`/spaces`) and «رزروهای من» (`/bookings`) in the platform section (the student already had «رزروها»; coach / club «رزروها» stays the owner view). Club-manager and organisation placeholders that predate the marketplace are listed as legacy in `nav-links.test.ts`; new placeholders fail that test.
- Charts: a series of more than 12 points labels about six evenly spaced ticks in full (was every other label truncated, unreadable at 390px). The financial analytics date range is wrapped in `<bdi dir="ltr">` so ISO dates do not reverse in RTL.
