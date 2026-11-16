# P16 — Remaining super-admin pages (users, reports, settings) + admin list limits

Branch `p16-admin-pages` (from main acece62). Board 06 look. All endpoints `@Roles('super_admin')`.

## API (new `apps/api/src/admin/` module, TDD with e2e specs)
1. **Suspension in auth** — `User.suspended/suspendedAt/suspendReason/lastLoginAt`. `AuthService.issue()` refuses suspended users (403 `ACCOUNT_SUSPENDED`) so password login, OTP login and refresh are all blocked; `JwtAuthGuard` rejects a suspended user's access token (403). `issue()` stamps `lastLoginAt`.
2. **Users** — `GET /admin/users?q&role&status&page&limit` (name / mobile / national id partial; role = approved-or-not role entry; status `active|suspended`), `GET /admin/users/:id` (roles, registrations, wallet balance, recent wallet entries, orders, last login), `PATCH /admin/users/:id/status {suspended, reason?}` (not self, not another super admin; revokes refresh tokens). Never returns `passwordHash` or OTP data.
3. **Reports** — `GET /admin/reports?from&to` (Tehran dates, max 24 months, default last 6 Jalali months): registrations by role × status, active users (lastLoginAt in range), new users, tuition volume, shop sales, wallet top-ups, withdrawals (requested/approved), club 180 memberships + certificates; `series[]` per Jalali month.
4. **Settings** — `settings` collection (single `platform` doc). `GET/PATCH /admin/settings` (zod). Enforced: withdrawal minimum (wallet withdrawal request), registration open flags per role (`POST /registrations`). Stored only: platform fee %, tuition due day, support phone.
5. **Badges** — `pendingWithdrawals` added to `GET /admin/registrations/stats`; `approvedToday` counts from Tehran midnight; `reviewedThisWeek` added so the overview copy can't contradict its number.

## Web
6. `features/admin/{users,reports,settings}-api.ts` + types.
7. `/admin/users` — search, role/status filters, paged table (cards < md), row → `/admin/users/:id` detail page with suspend/reactivate + confirm.
8. `/admin/reports` — date range (Jalali month presets), KPI cards, bar charts (CSS/SVG like WeeklyBars), CSV export via `features/admin/csv.ts`.
9. `/admin/settings` — form, zod validation, Persian digits accepted.
10. Nav badge `pendingWithdrawals` on «برداشت‌ها»; AdminShell feeds it.
11. Load-more (useInfiniteQuery + `LoadMore` in `parts.tsx`) for withdrawals, shop products/orders, blog posts, per-user ledger dialog (wallets and platform ledger already page).
12. Overview «تأییدشدهٔ امروز» note fixed.

## Verify
API tests (`TEST_MONGO_DB=seko_test_admin TEST_REDIS_DB=13`), web test + build, screenshots 1440/390/360 on ports 5308/3108.

## Rulings
- Ruling: suspension is checked in `AuthService.issue()` (password login, OTP login, refresh) and in `JwtAuthGuard` (403 `ACCOUNT_SUSPENDED`); a wrong password still answers 401 first — every sign-in path funnels through these two places and the account state is not leaked before the password is proven — cost if wrong: one extra check per path.
- Ruling: super admins (including yourself) cannot be suspended (400 `CANNOT_SUSPEND_ADMIN`) — avoids locking the platform out — cost if wrong: one condition.
- Ruling: "active users" = users whose `lastLoginAt` (new field, stamped on every token issue) falls in the range; there is no per-request activity log, so the monthly series has no active-users line — cost if wrong: an activity log.
- Ruling: report ranges are Jalali-month presets (3/6/12/24) via a new `months` query param; `from`/`to` (Tehran dates) also work but the page has no Jalali date picker — cost if wrong: a date-picker component.
- Ruling: shop sales count orders with `paidAt` in range and status paid/processing/shipped/delivered; tuition counts paid `tuition_payments` by `paidAt`; withdrawals report both requested (createdAt) and paid (approved, decidedAt) — cost if wrong: one match each.
- Ruling: settings enforced now: withdrawal minimum (wallet withdrawal request, never below the shared 50 000 floor) and per-role registration open flags (`POST /registrations` → 403 `REGISTRATION_CLOSED`; resubmissions still allowed). Stored only: platform fee percent, tuition due day, support phone — no fee or due-date logic exists to wire them into — cost if wrong: wire each where it lands.
- Ruling: the user-facing withdrawal form still shows the shared 50 000 minimum; a higher admin minimum is reported by the API error — cost if wrong: expose a public settings endpoint.
- Ruling: `pendingWithdrawals` and `reviewedThisWeek` are added to `GET /admin/registrations/stats` (the endpoint that already feeds the admin badges); the count reads the `withdrawals` collection directly to avoid a module dependency — cost if wrong: renaming the collection breaks it (tested).
- Ruling: «تأییدشدهٔ امروز» counted from server-local midnight and its note said «هنوز بررسی‌ای در این هفته ثبت نشده» whenever the weekly average rounded to 0 minutes (seed data: 9 approved, avg 0). Now Tehran midnight, and the note says «میانگین بررسی کمتر از ۱ دقیقه» when reviews exist; board copy «میانگین بررسی N دقیقه» kept — cost if wrong: copy only.
- Ruling: charts are hand-built CSS bars like the existing board 04/06 charts (recharts is installed but unused) — keeps the admin chunks small — cost if wrong: swap to recharts.
- Ruling: admin lists use «نمایش بیشتر» (useInfiniteQuery, 50 rows a page) for withdrawals, the per-user ledger dialog, shop products/orders and blog; wallets and the platform ledger already had page buttons and keep them — cost if wrong: one component.
- Ruling: user detail is a page (`/admin/users/:id`), not a drawer — linkable from other admin screens, and works the same at 360px — cost if wrong: wrap in a Sheet.
