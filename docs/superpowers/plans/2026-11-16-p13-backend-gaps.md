# P13 — backend integration gaps (plan)

Branch `p13-backend-gaps`. Backend only (apps/api, packages/shared). Closes the open items in
`docs/superpowers/decisions-phase2.md` (gap 6 plus the deferred minors). Every task: failing e2e test first.

Tests: `TEST_MONGO_DB=seko_test_gaps TEST_REDIS_DB=12 pnpm --filter api test`.

## Tasks

1. **Club fee on PaymentsService.**
   - `POST /professional-clubs/:slug/membership/payment` now calls `PaymentsService.start({purpose:'club_fee', refId: membershipId})`.
     Response keeps `amount`, `trackId`, `payUrl` and adds `paymentId`, `redirectUrl` (= `payUrl`, the mock gateway page).
   - `club_fee` handler (registered in ProClubsModule.onModuleInit) moves payment_pending → payment_completed → video_pending
     when the payment's trackId is the membership's current one (idempotent).
   - `POST .../payment/verify {trackId}` stays: runs `PaymentsService.handleCallback(trackId)` for the caller's own payment,
     then returns the membership (402 PAYMENT_FAILED if not paid).
   - Delete `club-payment.gateway.ts` and its test; update club tests/helpers to pay through the mock Zibal page.
2. **Tuition.** New `src/tuition/` module, collection `tuition_payments` (one doc per class × student × Jalali month).
   - `POST /tuition/pay {classId, studentId?, period?, payWith}` for student (self) / parent (linked child).
     Wallet: claim-then-transfer payer → coach (`tuition_payment`/`tuition_income`). Gateway: `PaymentsService.start('tuition')`,
     handler credits the coach. Idempotent per class × student × period. `GET /tuition?studentId=` lists dues/payments.
   - Coach dashboard: revenue from paid tuition (by paidAt Jalali month), `estimated:false` when the coach has any;
     `overdueTuition` from unpaid fees (rule below).
3. **Notifications.** Listener for `club.membership_status_changed`, `club.certificate_issued`, new events
   `wallet.withdrawal_decided`, `shop.order_status_changed`, `sportclub.coach_invited`. New NotificationType values in shared.
4. **Verify rate limit.** Redis INCR + EXPIRE NX per IP: 30/min, then 429 TOO_MANY_REQUESTS.
5. **Public files.** `@Public() GET /public/files/:id` → only `public:true` files; nosniff + `Cache-Control: public, max-age=86400`.
6. **Expiry job.** `ExpiryJob.run(now)` (src/shop/expiry.job.ts) cancels shop orders pending_payment older than 30 min (restock) and marks pending
   payments older than 30 min `expired`. setInterval every 5 min, not started when NODE_ENV=test.
7. **Phase-1 minors.** OTP hourly counter via MULTI INCR + EXPIRE NX; concurrent register with same signupToken → 409.

## Outcome — API contract notes for web tracks

- `POST /api/v1/professional-clubs/:slug/membership/payment` → 201, membership DTO plus `amount`, `trackId`, `paymentId`,
  `redirectUrl` and `payUrl` (same value as `redirectUrl`: the mock Zibal page `/api/v1/payments/mock-gateway/:trackId`,
  previously `${WEB_ORIGIN}/mock-pay/:trackId`, which had no route). Navigate the browser to it. After paying, the gateway
  callback advances the membership and redirects to `/payments/result?paymentId=&status=&purpose=club_fee`.
  `POST .../payment/verify {trackId}` still works (200 membership / 402 PAYMENT_FAILED / 400 PAYMENT_MISMATCH) but is optional.
- `POST /api/v1/tuition/pay {classId, studentId?, period?, payWith: 'wallet'|'gateway'}` (student or parent). Wallet → 201
  `{tuition, balance}`; gateway → 201 `{tuition, paymentId, redirectUrl}` (result page purpose=tuition); already paid → 200
  `{alreadyPaid: true, tuition}`. Errors: 402 INSUFFICIENT_BALANCE, 404 CHILD_NOT_FOUND / CLASS_NOT_FOUND, 400 INVALID_PERIOD.
- `GET /api/v1/tuition?studentId=` → rows `{classId, classTitle, coachId, coachName, studentId, period, periodName, current,
  amount, status: 'paid'|'unpaid', method?, paidAt?}` for the previous and current Jalali month.
- Coach dashboard: `stats.revenue.estimated` is false once the coach has received tuition; `stats.overdueTuition` is
  `{estimated: false, students, toman}`.
- `GET /api/v1/public/files/:id` (no token) for public files; 404 otherwise. Use it for `<img src>`.
- `GET /api/v1/verify/:code`: 429 TOO_MANY_REQUESTS with `Retry-After` after 30 lookups/min per IP.
- Payment status gains `expired`.
- New notification types: club_membership_status, club_video_submitted, club_certificate_issued, withdrawal_decided,
  order_status_changed, club_invite, tuition_received. Links are role-neutral: `/clubs/:slug`, `/certificates/:code`,
  `/wallet`, `/shop/orders/:id`, `/coach/club-invites`, `/coach/finance`, `/admin/clubs?membership=:id`.

## Rulings

- Ruling: the club-fee endpoint keeps its route and fields and adds `paymentId`/`redirectUrl`; `payUrl` now points at the mock gateway page — the old URL had no web route, so no web code depends on it — cost if wrong: a web track that hard-coded `/mock-pay` must use `payUrl` as given.
- Ruling: a paid club fee whose trackId is no longer the membership's current one (the user restarted payment) is credited to the payer's wallet as an `adjustment` — money must never be lost and the membership can only consume one payment — cost if wrong: support refunds manually.
- Ruling: tuition is one record per class × student × Jalali month (`tuition_payments`, unique), paid by claim-then-transfer; payable months are previous, current and next — simple, idempotent without an Idempotency-Key header — cost if wrong: add invoices later; the record maps 1:1 to an invoice line.
- Ruling: tuition rule — the fee for month M is due on day 10 of M and overdue from day 11; overdueTuition counts the previous and current month for students enrolled now in active classes that existed by the due date — enrolment dates are not stored — cost if wrong: a student added late in a month shows as owing that month; constant `TUITION_DUE_DAY`.
- Ruling: dashboard revenue = wallet `tuition_income` entries per Jalali month (so the older `/wallet/tuition` payee transfers also count); the estimate is kept only while the coach has none — "real transfers" — cost if wrong: revenue by fee period instead of payment date is a query change.
- Ruling: gateway money for a fee already paid by wallet goes to the payer's wallet as `adjustment` — same rule as shop orders — cost if wrong: none.
- Ruling: the notification listener reads club titles and admin ids straight from the `proclubs`/`users` collections — keeps NotificationsModule free of feature-module imports (no cycles) — cost if wrong: renaming a collection breaks it (tests cover it).
- Ruling: members are notified when payment is confirmed (video_pending) and on approved/rejected/correction_required, not for their own actions; admins get `club_video_submitted` on under_review — cost if wrong: one condition.
- Ruling: verify rate limit keys on `req.ip` with trust proxy off — spoofed X-Forwarded-For cannot bypass it — cost if wrong: behind a reverse proxy every client shares one bucket until `trust proxy` is configured (see gaps).
- Ruling: public files send `Cache-Control: public, max-age=86400`, `Cross-Origin-Resource-Policy: same-site`, no filename — photos are immutable by id; names may be personal — cost if wrong: a cross-site embed is blocked.
- Ruling: the expiry job is a setInterval provider in ShopModule (every 5 min, 30-min window), not @nestjs/schedule — no new dependency, and every step is a conditional update so multiple instances are safe — cost if wrong: swap for a cron library.
- Ruling: expired payments are still verified on a late callback (expired → paid/failed) — the user may have paid just before expiry — cost if wrong: none; cancelled orders refund to the wallet.
