# P14 — Coach finance + payment reminders (plan)

Branch `p14-coach-finance` (from main acece62). Closes the phase-3 gaps: `/coach/finance` placeholder and the missing «ارسال یادآور پرداخت».

## API (new module `apps/api/src/finance/`)
1. **Shared**: add `NotificationType.TuitionReminder = 'tuition_reminder'` (packages/shared/src/training.ts).
2. **`GET /coach/finance?period=YYYY-MM`** (`@Roles('coach')`), default = current Jalali month; allowed = the last 12 Jalali months (else 400 `INVALID_PERIOD`).
   - `months[12]`: `{ period, periodName, toman }` — wallet `tuition_income` per Jalali month (oldest first), same rule as the dashboard.
   - `summary`: `{ period, periodName, received, expected, outstanding, overdueStudents, current }`.
   - `classes[]`: active classes that existed by the end of the period: `{ classId, title, feeToman, enrolled, paidCount, unpaidCount, received }` (paid = `tuition_payments` status paid for class+period).
   - `unpaid[]`: previous + current month, each enrolled student without a paid record: `{ classId, classTitle, studentId, studentName, period, periodName, amount, status: 'due'|'overdue', dueDate, remindedAt? }`. Overdue after day `TUITION_DUE_DAY`; classes created after the month's due date are skipped for that month (dashboard rule).
   - `recent[]`: last 10 `tuition_income` entries.
3. **`POST /coach/finance/reminders`** body `{ classId, studentId, period }` or `{ all: true }`.
   - Only the class's coach (class must be his, active, student enrolled, period in prev/current and unpaid) → else 404.
   - Rate limit per class+student+period / 24 h in `tuition_reminders` (unique key, conditional upsert). Single → 409 `REMINDER_TOO_SOON`; bulk → counted in `skipped`.
   - Bulk = all **overdue** rows from the unpaid list.
   - Effect: notification `tuition_reminder` to the student and linked parents (link `/payments`, data `{studentId, classId, period}`), plus SMS via new `SmsProvider.sendText` (mock logs + Redis `dev:last-sms:<mobile>`).
   - Response `{ sent, skipped }` (201).
4. e2e tests: shape/numbers, period validation, authz (student/parent 403, other coach 404, class not mine 404), rate limit single/bulk, notifications to student+parent, SMS stored.

## Web
5. `features/finance/api.ts` (types + fetch/remind), `resolveNotificationLink('/payments')` → `<base>/payments` (+ `?child=` for parents), icon for `tuition_reminder`.
6. `pages/coach/finance/FinancePage.tsx`: header + wallet link, month switcher (select of the 12 months), KPI cards (received, outstanding, overdue students), per-class table (cards on mobile), unpaid list with per-row «ارسال یادآور» + bulk button, recent transactions. Register in `COACH_PAGES` as `finance`.
7. Dashboard overdue KPI: «ارسال یادآور پرداخت» button → bulk endpoint, toast with sent/skipped.
8. Tests (vitest) for each; `pnpm --filter web build`; screenshots 1440 / 390 / 360 with seeded data.
