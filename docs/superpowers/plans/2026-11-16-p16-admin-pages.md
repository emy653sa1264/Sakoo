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
