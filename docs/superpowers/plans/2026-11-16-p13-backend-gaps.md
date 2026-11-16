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
6. **Expiry job.** `ExpiryService.run(now)` cancels shop orders pending_payment older than 30 min (restock) and marks pending
   payments older than 30 min `expired`. setInterval every 5 min, not started when NODE_ENV=test.
7. **Phase-1 minors.** OTP hourly counter via MULTI INCR + EXPIRE NX; concurrent register with same signupToken → 409.
