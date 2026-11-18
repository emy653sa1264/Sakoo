# Phase 4 parallel tracks — decisions log (2026-11-16)

Branch `p5-integration` merges, with `--no-ff` and in this order: p17-hardening, p14-coach-finance, p15-student-parent, p16-admin-pages. It then wires the tracks together: the admin due day, the message notifications and the shared number parser.

**Merge notes**
- p14, p16 and p17 committed many files with CRLF line endings, some of which were already CRLF on main. This caused whole-file conflicts, for example `CoachDashboardPage.tsx`. The merges used `-X ignore-space-at-eol`, and commit `d444dce` then converted the 67 affected files to LF with no content change.
- The real conflicts were:
  - `CoachDashboardPage.tsx`: the overdue card foot (p17 vs p14);
  - `app.module.ts`: module lists (p14, p15, p16);
  - `NotificationsPage.tsx`: icons (p14 and p15);
  - `pages/coach/pages.tsx`: routes (p14 and p15);
  - `packages/shared/src/training.ts`: `NotificationType` (p14 and p15);
  - `wallet.controller.ts`: p17 removed `/wallet/tuition` while p16 added the settings minimum.

  All of these were resolved by keeping both sides, except where a ruling below says otherwise.
- `pnpm-lock.yaml` and `package.json` had no conflicts. `pnpm install` reported "Already up to date".

**Verification on p5-integration**
- shared: 32/32 tests in 4 files.
- API: 313/313 tests in 44 files, run with `TEST_MONGO_DB=seko_test_p5int TEST_REDIS_DB=14`. Before the integration fixes the merged suite was 307/307 in 43 files.
- web: 419/419 tests in 78 files.
- `pnpm --filter web build` passes. check-bundle reports 200 chunks, all ≤ 500 kB; the largest is vendor-react at 218.8 kB.
- `pnpm --filter api build` passes.
- The seed was run twice against a freshly dropped `seko_p5int`. Both runs exit 0, the second creates 0 personas, and the collection counts are identical after each run.

**Rulings (integration)**
- Ruling: the coach dashboard «شهریهٔ معوق» card keeps p17's board-04 layout (owing students as the big number, «شاگرد · N میلیون» as the unit) and uses p14's «ارسال یادآور پرداخت» action as its red foot in place of p17's «پیگیری شاگردان بدهکار» link — p17 chose the link only because no reminder endpoint existed, and board 04 shows the reminder action — cost if wrong: swap the foot back to the link (one JSX branch).
- Ruling: `wallet.controller.ts` drops the `UsersService` dependency that p16's side still injected — it served only the removed `POST /wallet/tuition` (p17) — cost if wrong: none.
- Ruling: track branches that committed CRLF files were converted to LF in one separate content-neutral commit — this stops more whole-file conflicts on later merges — cost if wrong: one commit to revert; there is still no `.gitattributes`, so a Windows editor can add CRLF again.
- Ruling: the admin «روز سررسید شهریه» (p16) is now the source of the tuition due day. Its default is changed from 5 to `TUITION_DUE_DAY` (10). It is read by the p14 finance report (`summary.dueDay` and the due/overdue status of unpaid rows), by the coach dashboard overdue count, and by `GET /tuition`, which gains a `dueDay` field on every row. The p15 parent tuition card shows `dueDay`, with 10 as the fallback. The settings hint now reads «شهریهٔ پرداخت‌نشده پس از این روز معوق می‌شود» — p16 stored the value with nothing to wire it into, while p14 and p15 had each hard-coded 10. With a default of 5, the admin page would have contradicted every other screen — cost if wrong: revert to the constant in three services; an admin who changes it moves overdue status for all coaches at once.
- Ruling: opening or answering a message thread marks that thread's `message_received` notifications (matched by `data.senderId`) read, through the new `NotificationsService.markReadWhere`. The web inbox invalidates the notification bell queries when a thread loads and after a send. This closes p15's gap where the bell count stayed separate from the «پیام‌ها» badge — cost if wrong: one extra `updateMany` per thread open.
- Ruling: the p16 settings form now parses numbers with p17's shared `parseFaNumber`. It still also accepts «/» and «،» as the decimal separator, as p16 did — this keeps one digit-normalising helper across forms without changing what the admin may type — cost if wrong: none. The other new forms from p14, p15 and p16 take no numeric input (the messages composer and user search are text, and the API normalises search digits), so nothing else needed wiring.
- Ruling: reminders reaching parents needed no change. p14's `tuition_reminder` notification carries `data.studentId`, `resolveNotificationLink` sends parents to `/parent/payments?child=<id>`, and the p15 `ParentShell` still renders `DashboardLayout` with the bell and the notification centre route — this was checked in `links.test.ts` and the router — cost if wrong: none.

**Integration gaps**
- There is no `.gitattributes`, so CRLF can come back from Windows editors.
- `apps/web/scripts/shot.mjs` still ignores `--token`. All four tracks noted this.
- There is no public settings endpoint. The support phone and a higher withdrawal minimum are still not shown to users (p16). The due day reaches users only through `GET /tuition`.
- The platform fee percentage is stored only.
- Message thread avatars are still initials. p17's `photoFileId` avatars are not used by p15's inbox because the thread DTO has no photo id.
- The `pendingCertificates` nav badge still has no count (p16).

**Track rulings, copied verbatim**

p14-coach-finance:
- Ruling: the SMS adapter had no template helper, so `sendText` was added to the `SmsProvider` port and the mock — the task asks for SMS, and adding the method is cheap — cost if wrong: drop one method and the SMS loop.
- Ruling: rate limit is 409 `REMINDER_TOO_SOON` for a single reminder and a `skipped` count for bulk, stored in Mongo `tuition_reminders` (not Redis) — the page can show «آخرین یادآور» and it survives Redis flushes — cost if wrong: one collection.
- Ruling: bulk reminds only **overdue** fees; a single reminder may also target a fee still «due» (before day 10) — bulk is the "collect debts" action, single is the coach's own choice — cost if wrong: one filter.
- Ruling: bulk sends one notification and one SMS per student (and their parents), listing all of that student's fees, while `sent` counts fees — the seed showed 4 separate messages per student — cost if wrong: grouping code in `remind()`.
- Ruling: a reminder goes to the student and every linked parent, with the role-neutral link `/payments` — the payer can be either — cost if wrong: drop the parents from the recipients.
- Ruling: unpaid rows use the dashboard's existing rule (previous and current month, students enrolled now, classes created by the due date, `TUITION_DUE_DAY` 10) — consistent with p13's `overdueTuition` — cost if wrong: same gap as p13, no enrolment dates.
- Ruling: per-class figures for a past month use the classes active now that existed by that month's end, and the unpaid count is based on current enrolment — no enrolment history exists — cost if wrong: past months can be slightly off.
- Ruling: «دریافتی» per class comes from paid `tuition_payments`, while the monthly total comes from wallet `tuition_income` (so it includes older `/wallet/tuition` transfers) — same source as the dashboard revenue — cost if wrong: the class sum can be less than the month total.
- Ruling: `/coach/finance` notification links now open the finance page instead of `/coach/wallet` — the page is real now — cost if wrong: one line in `links.ts`.
- Ruling: the month switcher offers 12 months, held in `?period=` — the page stays linkable and the dashboard's 6 months were too short for a report — cost if wrong: one constant (`FINANCE_MONTHS`).

p15-student-parent:
- Ruling: messages are one thread per parent × coach, allowed only while the parent is linked to a student of that coach; otherwise 404 `THREAD_NOT_FOUND` — matches board 05 and the existing link authorization — cost if wrong: add `studentId` to the thread key.
- Ruling: a notification is sent only for the first unread message in a thread, and opening or replying to a thread marks incoming messages read — avoids flooding the bell — cost if wrong: one condition.
- Ruling: the unread count includes only threads the user can still open — an unlinked child's coach cannot leave a badge that never clears — cost if wrong: a slightly heavier query.
- Ruling: the coach inbox gets a nav item «پیام‌ها» plus a dashboard banner when messages are unread — a coach must be able to start a conversation, not only answer — cost if wrong: one extra sidebar row compared with board 04; remove one nav line.
- Ruling: the parent home tuition card uses the existing `GET /tuition?studentId=`. It shows the oldest unpaid month with all classes summed and «معوق» for a past month, or «پرداخت شده» — the smaller change — cost if wrong: one extra request per child view.
- Ruling: the due date shown is day 10 (the API's `TUITION_DUE_DAY`), not board 05's «۱ آذر» — the API rule is the authority — cost if wrong: one constant.
- Ruling: student class fee status comes from `GET /tuition` (current month), and `nextSession` was added to the existing endpoint — reuse rather than a new endpoint — cost if wrong: none.
- Ruling: the mobile title comes from `pageTitle()`: extra pages have their own titles, and role-home items match only exactly — fixes «خانه» on the link pages — cost if wrong: one map.
- Ruling: messages are sent with the button or Ctrl/⌘+Enter, and Enter adds a new line — phones have no modifier keys and messages are often multi-line — cost if wrong: one key handler.

p16-admin-pages:
- Ruling: suspension is checked in `AuthService.issue()` and `JwtAuthGuard`, and a wrong password still answers 401 — every sign-in path goes through these two places, and account state is not revealed before the password is proven — cost if wrong: one extra check per path.
- Ruling: super admins cannot be suspended — avoids locking the platform out — cost if wrong: one condition.
- Ruling: "active users" means `lastLoginAt` falls in the range — there is no activity log — cost if wrong: an activity log; the monthly series has no active-users line.
- Ruling: reports use Jalali-month presets through a new `months` parameter; `from`/`to` also work but there is no Jalali date picker — cost if wrong: a date-picker component.
- Ruling: shop sales are orders with `paidAt` set and status paid, processing, shipped or delivered; tuition is paid fees by `paidAt`; withdrawals are reported as requested (by request date) and paid (approved, by decision date) — cost if wrong: one query condition each.
- Ruling: the withdrawal minimum and the per-role registration flags are enforced now; platform fee, tuition due day and support phone are stored only — no fee or due-date logic exists to wire them into — cost if wrong: wire each one in where it is needed.
- Ruling: the user-facing withdrawal form still shows the fixed 50,000-toman minimum; a higher admin minimum surfaces as the API error — cost if wrong: a public settings endpoint.
- Ruling: the withdrawal badge count is added to the existing stats endpoint and reads the `withdrawals` collection directly — avoids a module dependency — cost if wrong: renaming that collection breaks it (it is tested).
- Ruling: «تأییدشدهٔ امروز» counts from Tehran midnight and keeps the board copy — cost if wrong: copy only.
- Ruling: charts are hand-built CSS bars like the existing ones (recharts is installed but unused) — keeps the admin chunks small — cost if wrong: switch to recharts.
- Ruling: «نمایش بیشتر» instead of page numbers on the listed admin lists — cost if wrong: one component.
- Ruling: user detail is a page, not a drawer — linkable and the same at 360px — cost if wrong: wrap it in a Sheet.

p17-hardening:
- Ruling: TRUST_PROXY follows Express semantics and defaults to off — keeps the secure default — cost if wrong: one parser.
- Ruling: `/wallet/tuition` is removed rather than locked — nothing calls it and `/tuition/pay` already charges the real fee — cost if wrong: an external client gets 404.
- Ruling: an expired club-fee payment resets the membership to registered; a late payment advances it if no newer attempt exists, otherwise it is refunded — no lost money or lost place — cost if wrong: one filter.
- Ruling: when a fee changes during a pending payment, the amount paid wins (club fee and tuition) — the payer agreed to it at the gateway — cost if wrong: refund or top-up the difference.
- Ruling: tuition needs no expiry reset — its gateway path never claims the fee; paying again after expiry is tested — cost if wrong: none.
- Ruling: reconciliation runs in ExpiryJob for payments paid more than 5 minutes ago, at most 200 per run — callbacks get time to finish, and handlers are idempotent — cost if wrong: one constant.
- Ruling: the club slug is stored on the Payment and the result page links to the join step, which resumes at whichever step is open — cost if wrong: one link.
- Ruling: refunds get the new `refund` kind; old entries stay `adjustment` with no migration — cost if wrong: history shows two kinds for the same thing.
- Ruling: `ProClubPatch` is built from fields without defaults, because zod applies `.default()` even inside `.partial()` — cost if wrong: none.
- Ruling: tuition period names use Persian digits on the API, and the web passes notification bodies through `faNum` so older rows also show Persian digits — cost if wrong: none.
- Ruling: the Stepper caption separator is a drawn 1 px bar (screen readers hear «،») instead of «·», which reads as a zero next to a digit — cost if wrong: one span.
- Ruling: the board 04 overdue card shows the number of owing students as the big number, «شاگرد · N میلیون» as the unit, and a red link «پیگیری شاگردان بدهکار» to /coach/students in place of «ارسال یادآور پرداخت» (no reminder endpoint). The hero «ثبت حضور و غیاب» button is solid white with navy text and «برنامهٔ جلسه» is an outline button — cost if wrong: copy/CSS only.
- Ruling: coach avatars (registration coach search, student «مربی من», parent «مربی») use `publicFileUrl(photoFileId)` and fall back to initials or the gradient if the image fails; student photos stay as initials because they are private — cost if wrong: one prop each.
- Ruling: the coach-step hint is now a white card with a dashed border, so it stands out on the grey phone background as board 03's white cards do — cost if wrong: CSS only.
- Ruling: one `parseFaNumber` helper now parses every numeric input (program minutes, new program, class form, review scores, money) and accepts Persian, Arabic-Indic and Latin digits. The class form shows capacity and fee in Persian digits — cost if wrong: none.
- Ruling: on phones, the public header shows «پنل من» (the dashboard link) to signed-in users instead of «ثبت‌نام» — cost if wrong: none.

**Superseded track rulings**
- p14 and p15 «due day 10» and p16 «tuition due day … stored only»: superseded by the integration due-day ruling. The due day is now the admin setting, which defaults to 10.
- p17 «پیگیری شاگردان بدهکار» link: superseded by p14's reminder action on the overdue card.

**Track known gaps (carried forward)**
- p14:
  - No pagination or CSV export on the finance page. Recent transactions show the last 10; the full list is in the wallet.
  - No production Kavenegar adapter, so `sendText` exists only in the mock.
  - No enrolment dates, so a student added late shows as owing (carried over from p13).
  - On the 360 px dashboard, the next-class card's «برنامهٔ جلسه» button is slightly clipped.
- p15:
  - Messages update by polling (30 s for a thread, 60 s for the list and badge); there is no realtime push.
  - The coach's mobile «بیشتر» tab shows no badge; the dashboard banner covers unread messages there.
  - No attachments or message deletion.
  - Avatars in the inbox are still coloured initials.
  - (Closed at integration: opening a thread now marks its `message_received` notifications read.)
- p16:
  - The `pendingCertificates` nav badge still gets no count.
  - There is no public settings endpoint, so users don't see the support phone or a raised withdrawal minimum.
  - The reports page has no custom Jalali date range.
  - No active-users-by-month series.
  - `lastLoginAt` is empty for accounts until their next sign-in.
- p17:
  - The seeded coach photos are fake 534-byte JPEGs that do not decode, so the avatars show the initials fallback in the browser.
  - When the next class is not today, the disabled hero «ثبت حضور و غیاب» button looks grey-lavender rather than white.
  - The «پرداخت دوباره» label for failed or expired club fees has a unit test but no screenshot.
  - Still open from phase 3: the own avatar in the sidebar user card, and an invoice model. (The reminder endpoint now exists through p14.)
- All tracks: `apps/web/scripts/shot.mjs` ignores `--token`.

## Whole-branch review (p5 review pass)

Fresh review of `git diff main...p5-integration`: authz on every new endpoint, suspension, admin PII, money paths, trust proxy, message XSS, digit parsing, web-to-API route wiring; then a visual spot check (Vite 5399, API 3199, `seko_dev_review5`, Redis db 4).

**Fixed (Important):**
- A gateway callback that raced the expiry job lost a verified payment. The callback flips pending to paid only if the status is still the one it read. If the expiry job marked the payment `expired` while the gateway was verifying, the write missed: the payer's money was confirmed but the payment stayed `expired`, never fulfilled, and reconciliation (which only looks at `paid`) never saw it. The flip now matches any undecided status (`pending` or `expired`). Test: `payment-races.e2e-spec.ts` › "a callback whose payment expires while the gateway is verifying still records the money (review p5)". RED: `expected 'expired' to be 'paid'`; GREEN after the fix.

**Checked and found sound:**
- Every new controller has role checks and tests for wrong role and wrong owner: admin users, reports and settings (`super_admin`), coach finance and reminders (own classes only), parent and coach messages (linked parent and that child's coach only), and the parent child program (`assertChild`).
- Suspension blocks password login, OTP login and refresh (all go through `issue()`) and existing access tokens (`JwtGuard`).
- Admin user responses use a whitelist projection with no password hash or OTP fields.
- Reminders write only `tuition_reminders`. `POST /wallet/tuition` is gone.
- Reconciliation is idempotent: there is a conditional `fulfilledAt` and the handlers are idempotent.
- `TRUST_PROXY` defaults to off.
- Message bodies render as React text, with no `dangerouslySetInnerHTML` anywhere.
- New numeric inputs go through `parseFaNumber` or `toAsciiDigits`.
- Every new web API function matches a controller route.

**Deferred minors:**
- A suspended user who is already signed in sees 403 error states on every page until a reload. On reload the refresh fails and they land on login, which shows the message. The web does not treat `ACCOUNT_SUSPENDED` as a session end.
- Coach finance amounts use the Latin «,» thousands separator, for example «۳۲,۸۰۰,۰۰۰», where other screens use «٬».
- Bidi glitch in the finance overdue-card foot: «مهلت پرداخت: ۱۰ام هر ماه» renders with «ام» before the number.
- The admin report's «شهریهٔ پرداخت‌شده» is 0 on seed data, while the coach finance page shows 3.69M. The report counts `tuition_payments`, finance counts `tuition_income` ledger entries, and the seed writes only ledger entries. The two are consistent for real payments, but the report is empty in the demo.
- `activeUsers` counts users whose *latest* login falls in the range, so past ranges undercount (related to the p16 gap).
- Settings registration toggles: it is unclear whether a knob on the left means on in RTL. This needs a check against board 01.
- `shot.mjs` still ignores `--token`. The review used a scratch script that signs in through the Vite proxy.

**Rulings:**
- Ruling: a gateway answer may flip `expired` to `paid` even when the callback started while the payment was `pending` — the gateway, not our timer, is the authority on money, and `expired` only means we stopped waiting — cost if wrong: an order the expiry job already cancelled gets a late paid payment, and its existing late-payment handling (refund or advance) runs, as it already did for callbacks arriving after expiry.
- Ruling: the web's handling of `ACCOUNT_SUSPENDED` on a live session is graded Minor — the server already refuses every request, so this is UX only — cost if wrong: a few confused suspended users until they reload.

## p18 — real Zibal and Kavenegar adapters (2026-11-16)
- Ruling: the adapters are chosen by `PAYMENT_DRIVER` (mock|zibal) and `SMS_DRIVER` (mock|kavenegar), default mock; env validation refuses to start in production with a mock driver or missing keys — the mocks were already guarded at call time, failing at boot is safer — cost if wrong: one env flag.
- Ruling: Zibal verify result 201 (already verified) falls back to `/v1/inquiry` (status 1 or 2 = paid) — the port promises an idempotent verify, and 201 carries no amount — cost if wrong: a repeated callback could mark a paid payment failed.
- Ruling: OTP uses Kavenegar `verify/lookup` with a panel template (`KAVENEGAR_OTP_TEMPLATE`, %token% = code); plain messages use `sms/send` with optional `KAVENEGAR_SENDER` — Iranian operators require templates for OTP delivery speed — cost if wrong: register a different template.
- Ruling: when the SMS gateway fails, OTP request answers 502 SMS_UNAVAILABLE, deletes the undelivered code and lifts the 60 s cooldown; the hourly cap (5) still counts — the user never got a code — cost if wrong: a failing gateway lets a user retry up to 5 times an hour.
- Ruling: the demo seed refuses to run unless both drivers are mock — it pays club fees on the mock gateway page — cost if wrong: none.
- Ruling: a live session that receives ACCOUNT_SUSPENDED (non-auth path) fires the session-expired listeners → sign-out → login, where the suspension message shows on the next attempt — review p5 minor 1 — cost if wrong: none.
- Ruling: review p5 minor 2 (finance Latin «,») is not a bug — every amount goes through faInt, which groups with «٬»; Vazirmatn draws «٬» like a comma — cost if wrong: none.
- Ruling: `shot.mjs --token` is replaced by `--login=<mobile>:<password>` — the app keeps the access token in memory and boots from the refresh cookie, so a token flag could never work — cost if wrong: none.
- Not done: no live call to the Zibal sandbox or Kavenegar was made; first deploy must set the env vars in `.env.example` and run one sandbox payment (merchant `zibal`) and one OTP end to end.
- Final (p18 review): fixed Important — the expiry job re-verifies a stale pending payment with the gateway first; paid → recorded and fulfilled, gateway unreachable → left pending for the next run — tests "review p18: the expiry job re-verifies first…" and "…leaves a payment pending when the gateway cannot be reached" RED→GREEN.
- Final (p18 review): fixed Important — the public callback no longer fails an unfinished payment: the port's `final:false` (Zibal inquiry -1/-2/unknown; mock session still pending) keeps it pending; only inquiry 3–12 fails it — tests "review p18: a callback for a payment the user has not finished leaves it pending" and the two Zibal inquiry tests RED→GREEN.
- Final (p18 review): fixed Important — production refuses the sandbox merchant `zibal` and a non-https or localhost WEB_ORIGIN; empty optional env values count as unset — env tests RED→GREEN.
- Ruling: an expired payment whose gateway session is still waiting stays `expired` on a late callback instead of `failed` — nothing is credited either way, and a late real payment is still recorded — cost if wrong: status label only.
- Final: minor (deferred): OTP lifts the cooldown on any SMS error, including a timeout where the SMS did go out (up to 5 quick paid SMS); a 502 for a known login number is a small enumeration signal while the gateway is down.
- Final: minor (deferred): reminder SMS are sent in one unbounded parallel burst; batch them if Kavenegar rate-limits.

## p20 — deferred minors closed (2026-11-16)
- Already fixed earlier: suspended live session → sign-out (p18), `shot.mjs --login` (p18), finance overdue-card bidi («روز ۱۰ هر ماه», 681bcce). Latin «,» was ruled not a bug (p18).
- Fixed: an SMS gateway **timeout** no longer lifts the OTP cooldown or drops the code — the SMS may have gone out, so it is treated as sent (204); only a definite gateway error answers 502 and lifts the cooldown — test "a gateway timeout may still have delivered the SMS…" RED→GREEN.
- Fixed: login OTP requests for numbers with no account now pass through the same cooldown and hourly cap (an unknown number used to answer 204 forever, a known one 429), and answer 502 too while a definite SMS failure was seen in the last 5 minutes (`sms:down`, cleared by the next success) — tests "…same cooldown…" and "…unknown login numbers also answer 502" RED→GREEN.
- Fixed: reminder SMS are sent in the background at most `REMINDER_SMS_CONCURRENCY` (2) at a time — test "reminder SMS go out at most 2 at a time" RED→GREEN.
- Fixed: the admin report's paid tuition reads `tuition_income` ledger entries, the coach finance page's source; every paid fee (wallet or gateway) writes exactly one, so real data is unchanged and the demo seed now shows its 3.69M — test "paid tuition is read from the same ledger…" RED→GREEN.
- Fixed: «کاربران فعال» counts distinct users with a sign-in day (new `login_days`, one row per user per Tehran day, written on password/OTP/refresh sign-in) in the range, so later sign-ins no longer hide earlier activity — tests "active users counts everyone who signed in during the range…" and "signing in records the day" RED→GREEN.
- Ruling: no backfill of `login_days` from `lastLoginAt` — nothing is deployed yet, so there is no history to lose — cost if wrong: an existing install undercounts ranges before the upgrade.
- Ruling: the settings switch stays as built (off = knob on the right, on = knob on the left in brand blue) — board 01 has no switch, but its progress bar fills right→left, and mirrored switches are the RTL platform convention — cost if wrong: a CSS flip of `start-1`/`start-6`.

## p21 — independent review of 79bf032..main (2026-11-16)
Fresh reviewer: no Critical, five Important, five Minor.
- Final: fixed Important — Caddy set cache headers on the request path, so an old `/assets/*.js` got the shell back marked immutable for a year and deep links had no Cache-Control. `/assets/*` is now its own block (immutable, no SPA fallback → 404), everything else is `no-cache` — new smoke checks "shell and deep links revalidate", "hashed assets are long-lived", "a missing asset is 404" (13/13 on the local prod stack).
- Final: fixed Important — `restore.sh deploy/backups/<ts>` (as documented) resolved the path after `cd deploy/` and failed; the path is now resolved first — verified from the repo root.
- Final: fixed Important — the documented cron line logged into `deploy/backups/`, which doesn't exist on a fresh server, so cron never ran the backup; the log is now `deploy/backup.log` (gitignored).
- Final: fixed Important — the scripts sourced `.env.prod` with bash and the exported values overrode compose's own parsing, so a password with `$`/`!`/spaces was mangled. The scripts now read only `WEB_ORIGIN` with grep; values containing `$` must be single-quoted (documented) — verified with `'smoke$admin pass!'`.
- Final: fixed Important — a gateway that only ever times out (blackholed network) looked healthy forever; 3 timeouts in a row within 5 min now set `sms:down` and log an error — test "repeated gateway timeouts count as an outage" RED→GREEN.
- Final: fixed Minor — a failing `login_days` write no longer fails sign-in (logged instead) — test "a failing login-day write never blocks sign-in" RED→GREEN.
- Final: fixed Minor — `deploy.sh` stops when the API never becomes healthy and lists a release only after its smoke test passes.
- Final: fixed Minor — `restore.sh` stops web and api during the restore and clears Redis afterwards (everyone signs in again).
- Final: minor (deferred): login OTP timing still differs between known numbers (waits for Kavenegar) and unknown ones (answers at once); this predates p20.
- Final: minor (deferred): reminder SMS still queued in memory when the API restarts are lost (the fees stay marked reminded for 24 h); the concurrency cap of 2 is per request, not global.

## p22 — the last two minors (2026-11-16)
- Fixed: login OTP no longer reveals accounts through response time — the outage check runs first for every number and delivery runs in the background, so known and unknown numbers answer equally fast; a background definite failure drops the code, lifts the cooldown and sets `sms:down`, so the user's next request (and everyone's) answers 502 — tests "a known number answers without waiting for the SMS gateway" and "a background delivery failure…" RED→GREEN; the p20 outage test now expects the first login to answer 204.
- Fixed: plain SMS (reminders) go through `SmsQueue`, a Redis outbox (`sms:queue` → `sms:queue:processing`) drained by at most 2 senders per API process; startup moves interrupted sends back into the queue, so a restart loses nothing — tests "is shared by every caller…" and "messages left in flight by a restart are sent…" RED→GREEN.
- Ruling: signup OTP still waits for the gateway and answers 502 at once — its response never depends on whether an account exists — cost if wrong: none.
- Ruling: while `sms:down` is set (5 min), login requests answer 502 without trying the gateway; it clears on any successful send (signup still tries) or by expiry — cost if wrong: up to 5 min of 502 for login after the gateway recovers.
- Ruling: the SMS queue is at-least-once and assumes one API process (as deployed): a crash mid-send may repeat that one message — cost if wrong: a duplicate reminder.

## p22b — security review of p22 (2026-11-16)
- Fixed: a background login delivery failure lifted the cooldown only for registered numbers, so an immediate retry answered 502 for them and 429 for unknown numbers. The background path now keeps the cooldown — test "after a background login failure, known and unknown numbers both keep the cooldown" RED→GREEN.
- Fixed: one failed send (even to a number anyone can type) set `sms:down` and blocked OTP login for everyone for 5 min. Kavenegar status 411 (invalid receptor) is now `SmsRecipientError` (signup answers 422 SMS_RECIPIENT_REJECTED, never an outage), and gateway-level failures need two distinct numbers within 5 min (`sms:failures`) — tests "a failure caused by one number…", "one gateway failure is not an outage…", "Kavenegar status 411…" RED→GREEN.
- Ruling: only 411 is treated as recipient-specific; other Kavenegar statuses (credit, key, template, 5xx) are gateway-level — cost if wrong: another per-number status counts toward an outage and needs adding to RECIPIENT_STATUSES.

## p23 — content pages, club management, role-first register, coach-added students, required marks (2026-11-16)
- Ruling: `/register` shows the five roles first for visitors (board 03: «اول نقش، بعد فقط فرم همان نقش»), then account creation for that role; a role passed in `?role=` skips the wizard's role step — cost if wrong: one extra screen.
- Ruling: a coach may add a student only by creating a NEW account (password-less, approved at once, linked to the coach, sign-in SMS, 50 attempts/day per coach counted before the lookup so it is not an unlimited existence check). A number that already has an account is never changed by a coach (security review: no consent, and an admin may have rejected that person); the coach is told to have them apply with the coach code (409 HAS_ACCOUNT) — tests in `coach-add-student.e2e-spec.ts` — cost if wrong: coaches of existing users need one extra step from the student.
- Ruling: concurrent adds of the same new number are settled by the unique mobile index; the loser gets HAS_ACCOUNT — test "two coaches adding the same new number at once…".
- Ruling (club agent): a club's certificate prefix is editable until its first certificate, then locked (409 CERTIFICATE_PREFIX_LOCKED) — one club must not span two prefixes, and a freed prefix must not pass to another club — cost if wrong: one check.
- Ruling: required fields get a red asterisk drawn with CSS (not part of the label text) plus `aria-required`; optional fields keep «(اختیاری)»; one- or two-field forms (login, OTP) get neither.

## p25 — one person = one account = one national ID; several coaches per student; role switcher (2026-11-17)
- Identity (agent A): the national ID binds to the account on admin approval (unique), submit refuses another account's bound ID (masked mobile) and a different ID on a verified account (422); verified identity is locked and prefilled in every role form; startup backfill from approved applications. Rulings in the agent report: approval with a mismatching stored ID stays pending (422); coach-typed IDs are stored unverified.
- Coach links (agent B): `coach_links` (active|invited), backfilled once; students add coaches by code (10 attempts/day); coaches invite existing students (accept/decline); coach removal unenrolls only from that coach's classes/programs; APIs keep the first coach in `coach` plus `coaches[]`.
- Security review fixes (tests in `identity-sec-p25.e2e-spec.ts`, RED→GREEN):
  - invitations echo only the name the coach typed and require the national ID the student registered with (else HAS_ACCOUNT); a decline blocks that coach for 30 days (409 INVITE_DECLINED);
  - coach-typed (unverified) IDs never block self-registration, and a document-checked approval takes the ID from them;
  - NATIONAL_ID_IN_USE answers are capped at 5 per user per day.
- Ruling: the in-use message keeps the masked mobile (helps a real person find their old account) but is rate-limited — cost if wrong: drop the mask for a generic message.
- Role switcher: pill in every panel header (switch / under review / «افزودن نقش»); in the admin panel only when the admin holds another role.

## p26 — sellers («فروشنده») and the marketplace (2026-11-17)
- New applicant role `seller`: common fields + province/city + `storeName` (2–60) + optional `storeDescription`; the photo is the store logo (required), the business licence (`businessLicense` item, `businessLicenseFileId`) is optional. Approval creates the `Store` inside the approval step (reverted with the application on failure) and publishes the logo.
- Ruling: `order.status` keeps the payment lifecycle (pending_payment → paid / cancelled) and, once paid, is **derived from the parts** (all live parts delivered → delivered; all shipped/delivered → shipped; any moved → processing; all cancelled → cancelled). The admin status endpoint moves the SEKO part (or `sellerId`'s part, for disputes), so a SEKO-only order behaves exactly as before (same history, notifications, refund, restock) — cost if wrong: a mixed order's overall badge reads «در حال آماده‌سازی» while one part is still waiting.
- Ruling: parts are created when the order is paid (empty while pending), so an unpaid order has nothing to fulfil — cost if wrong: the admin sees no per-seller split for unpaid orders.
- Ruling: a part may go paid → shipped directly (processing is optional) for sellers and the admin; the admin can no longer jump a paid order to shipped only through the old order-level map — cost if wrong: one entry in `NEXT`.
- Ruling: cancelling a part refunds exactly its subtotal (`order-part-refund:<order>:<seller|seko>`) and restocks only its items; only the winner of the conditional part update does either — cost if wrong: a crash between the update and the restock loses that stock (the refund is idempotent and retried by nobody; same trade-off as before).
- Ruling: settlement credits `floor(subtotal × (100 − p) / 100)` with `p` = `sellerCommissionPercent` read **at settlement time**; the percent is a whole number 0–50 (integer maths, no float rounding) — cost if wrong: changing the setting affects parts shipped but not yet settled.
- Ruling: the 10-day auto-settlement runs in the existing 5-minute `ExpiryJob` (`partsSettled` in its result), only for seller parts (SEKO parts stay with the admin); it also re-settles delivered parts whose settlement did not finish — cost if wrong: SEKO parts never auto-deliver.
- Ruling: buyer notifications — a SEKO-only order keeps the order-level «سفارش X: …» notices; an order with sellers sends one notice per shipment shipped/cancelled (SEKO's included) and only «پرداخت شد» at order level — cost if wrong: the buyer of a mixed order gets no «تحویل شد» order notice.
- Ruling: the admin switching a seller's product off marks it `adminDisabled`; the seller cannot switch it back on (409 PRODUCT_BLOCKED) until the admin does — cost if wrong: one flag.
- Ruling: a deactivated store hides its products from the catalogue, product pages, categories and new orders (filter on the inactive owners' ids), but the seller keeps managing them and fulfilling paid orders — cost if wrong: one extra `find` per catalogue request (the inactive list is small).
- Ruling: seller routes answer 404 (never 403) for anything not theirs, so ids cannot be probed; the seller sees the buyer's shipping address but not the order total or other sellers' items.
- Ruling: store slugs come from the Persian name (letters/digits joined by «-»), suffixed with the owner id's last 6 hex digits on a clash, and never change when the name does — cost if wrong: an old name in the URL.
- Not done: a seller buying from their own store is allowed (they pay in full and get the payout minus commission); a suspended seller's active store stays visible until the admin deactivates it.

## p26 follow-up — security review of the marketplace (2026-11-17)
- Fixed: suspending a seller (admin users) closes their store, hiding it and its products; reactivating the account does not reopen the store — the admin does that deliberately — test "suspending a seller hides their store and products…" RED→GREEN.
- Fixed: buyers can open a dispute («گزارش مشکل», reason 10–500 chars) on a shipped, unsettled part; the 10-day auto-settlement skips disputed parts; the admin resolves by delivering (seller paid) or cancelling the shipped part (buyer refunded, never after settlement) — tests "a buyer dispute on a shipped part stops automatic payout…" and "only the buyer can dispute…" RED→GREEN.
- Ruling: a settled part is never cancelled (no clawback from the seller's wallet); disputes must be opened before settlement — cost if wrong: an admin-side clawback flow.

## p27 — certificate templates (admin) (2026-11-18)
- Ruling: one default template per (pro club, discipline) in `certificate_templates` (unique index); no fallback template: a discipline without one issues with the classic look and no indicators — cost if wrong: an admin has to create a template per discipline.
- Ruling: indicator values are entered by the issuing admin at issue time (`POST /admin/club-memberships/:id/certificate` body `{indicatorValues}`); nothing is auto-copied from the review scores (their meaning differs per club) — cost if wrong: a prefill step.
- Ruling: every indicator is optional at issue; blank ones are left off the certificate. Values are validated per type (number 0–1,000,000, angle 0–360, text 1–100 chars; Persian digits accepted) and unknown keys are rejected with 400 — cost if wrong: a required flag per indicator.
- Ruling: issue snapshots theme (preset, colours, logo file id, heading, body text) and indicator label/type/unit/value onto the certificate (`theme`, `indicators`, both optional); editing or deleting a template never changes issued certificates; certificates issued before this keep rendering with the classic default theme.
- Ruling: three fixed presets (کلاسیک / سلطنتی / مدرن) with admin-set primary and accent colours, optional logo (photo file, published so the public verify page can show it) and heading/body text; no designer. The public verify page lists the indicators only (not the theme) — cost if wrong: the verify page does not mirror the certificate look.
- Ruling: indicator keys are internal (`ind1`, `ind2`, … generated by the admin UI; the seed uses readable ones) and immutable in practice because snapshots store the label with the value; the admin edits only labels, types, units and order.
- Ruling: template changes are audit-friendly through `createdBy`/`updatedBy` plus a server log line per create/update/delete (no separate audit collection exists yet) — cost if wrong: no per-change history.
- Ruling: the «روپایی» seed example is a second pro club (`rupayi`, prefix SK-RP) with a template bound to `taekwondo`, because there is no football discipline in the reference list; retarget it in the admin panel when one is added.
- Gotcha: with `Types.ObjectId` as the `@Prop` type mongoose 9 makes the path Mixed (string ids stay strings); the template schema uses `Schema.Types.ObjectId` so `clubId` lookups work.

## p29 — revenue shares for the business owner and other parties (2026-11-18)
- Ruling: generalised by extension. The coach rule stays in the platform settings (`coachShare`, same shape, same tests); other parties are records in `revenue_beneficiaries` (name, kind `business_owner|other`, wallet-owner user, `active`, per-kind rules `{enabled, mode percent|fixed, value}` for `shop_order` and `club_fee`; tuition still excluded). Managed at `/admin/revenue-shares` (super admin; list/create/edit/disable/delete), linked from the settings coach card.
- Ruling: the wallet owner is picked by mobile and must already be a registered user (404 otherwise); the ledger kind is the new `revenue_share` (coaches keep `coach_share`); the line names the beneficiary, purchase title, purchase amount and the share; idempotency key `revenue-share:<kind>:<refId>:<beneficiaryId>`. Recipient wallets appear in the existing read-only admin wallet list and ledger (`?kind=revenue_share`); the admin still cannot edit balances.
- Ruling: base is unchanged (platformKept for orders, the membership payment for club fees). Validation on save: the percent shares of the coach rule plus every active beneficiary must total at most 100% per kind (checked from both the beneficiary endpoints and the settings PATCH, 400 `SHARE_TOTAL_EXCEEDED`). Fixed amounts are not summed on save (the base is unknown), so at credit time `allocate()` scales all shares down proportionally (floor) when they exceed the base; the coach part only counts when a qualifying coach exists.
- Ruling: deleting a beneficiary keeps its past credits; disabled beneficiaries earn nothing and do not count in the 100% check; one beneficiary's credit failure is logged and does not block the others or the coaches.
- Not done: a per-beneficiary history/report screen (use the admin ledger filter), and fixed-amount sanity ceilings beyond the 100,000,000 Toman per-rule maximum.
## p28 — three-judge panel, judge fees, and student appeals (2026-11-18)
- Judges are an admin-managed list (`clubjudges`: name, active, optional linked account by mobile, optional own fee), reachable from the clubs admin tabs («داوران»). A judge login was not built: the admin records each judge's evaluation (decision + scores + feedback) on the judge's behalf — cost if wrong: judges cannot self-serve.
- Each submission under review gets exactly 3 distinct active judges (`PUT /admin/club-memberships/:id/judges`). The panel is locked (409 PANEL_LOCKED) once any evaluation is recorded; a new video clears the panel (a fresh one is assigned).
- The admin approves or rejects EACH evaluation. A rejected evaluation must be re-recorded (re-recording clears the rejection); an approved one is frozen.
- Final outcome rule: when all 3 evaluations are admin-approved, the video is approved if ≥2 judges approve, rejected if ≥2 reject, otherwise (no majority, e.g. approve/reject/correction) `correction_required`. The status change is atomic and stored with the averaged scores and the matching judges' feedback (so existing notifications and the student UI keep working).
- Direct single-admin review (`/review`) still works only for memberships with no panel (the pre-p28 flow and old data); once judges are assigned it answers 409 PANEL_IN_PROGRESS. Ruling: the panel is not forced on every submission, so the admin can still skip it by never assigning judges — cost if wrong: one check to make the panel mandatory (reject `/review` always). Certificate issuance still requires `approved`, which is reached only by the panel, the legacy review, or an upheld appeal.
- Judge fee: platform default per approved evaluation (own collection `clubjudgeconfig`, `GET/PATCH /admin/club-judge-settings`, super-admin only — kept out of `settings.module.ts` to avoid the parallel edit) overridable per judge (`fee`, `null` clears it). When the admin approves an evaluation the effective fee is recorded on it (`approval.fee`, `feeStatus`); a judge with a linked account is credited via `WalletService.credit` (new kind `judge_fee`, key `judge-fee:<membership>:<judge>:<panel assignedAt>` so it is paid once), otherwise the fee stays `owed` and is visible in the admin. A rejected evaluation earns nothing; a failed credit stays `owed` (logged). The fee is a SEKO expense, never deducted from the student. Fee changes apply to later approvals only.
- Appeal: only while `rejected`, once per attempt (`APPEAL_NOT_ALLOWED` otherwise), reason 10–1000 chars, atomic `appeal: {pending}`; the student DTO carries `canAppeal`, `appeal`, `extraSubmission`; judges are not shown to the student. Filing notifies every admin (`club_appeal_filed`); the decision notifies the student (`club_appeal_decided`, with the admin's note). Admin list: `GET /admin/club-memberships?appeal=pending`, UI tab «اعتراض‌ها».
- Upheld → status `approved` (certificate can be issued). Denied (note ≥10 chars) → status `video_pending` with `extraSubmission: available`; the next upload spends it (`used`) in the same atomic update as the status change, so a second resubmission (even concurrent) is impossible. If that video is rejected again there is no second appeal.
- Ruling: one appeal per membership attempt (stricter than «per submission», so «exactly one more upload» cannot become a loop). Re-registering after a final rejection (existing `join` on `rejected`) is a new paid attempt and clears judging/appeal/extraSubmission; it is refused with 409 APPEAL_PENDING while an appeal is pending.
- Old memberships/certificates without `judging`/`appeal`/`extraSubmission` keep their shape (test "old memberships without judging/appeal fields…").
