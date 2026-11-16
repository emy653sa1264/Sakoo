# Phase 3 parallel tracks — decisions log (2026-11-16)

Branch `p4-integration` merges, with `--no-ff` and in this order: p13-backend-gaps, p8-visual-fidelity, p9-coach-ui, p10-student-parent-ui, p11-commerce-ui, p12-club-ui. It then connects the web screens to the new p13 endpoints.

**Rulings (integration)**
- Ruling: in `router.tsx`, the `ROLE_PAGES` assignments for student, parent, club_manager and legal_entity run before p9's loop that adds the notifications route to every role — the loop spreads the existing role pages, so assigning after it would drop the notifications route — cost if wrong: one line order.
- Ruling: `vitest.setup.ts` takes p12's values (asyncUtilTimeout 10 s, testTimeout 15 s) over p9's 8 s — these are the larger of the two, and both tracks raised them for the same lazy-chunk flakiness — cost if wrong: failures take longer to report.
- Ruling: `AdminRouting.test` keeps p11's 8 s wait. Its placeholder check moves to `/admin/users` because `/admin/clubs` (p12) and `/admin/withdrawals` (p11) are now real pages — cost if wrong: none.
- Ruling: the public routes keep p12's `clubPublicRoutes` and p11's `commercePublicRoutes`. Both placeholder entries are dropped — cost if wrong: none.
- Ruling: role-neutral notification links from the API are mapped on the web by `resolveNotificationLink`, using the role area of the current URL:
  - `/clubs/:slug` → `/professional-clubs/:slug`
  - `/wallet` → `<base>/wallet`
  - `/coach/club-invites` → `/coach/invites`
  - `/coach/finance` → `/coach/wallet`
  - `/admin/clubs?membership=:id` → `/admin/clubs/:id`

  Reason: this keeps the API role-neutral as p13 decided. `/coach/finance` is still a placeholder, and tuition arrives in the coach wallet — cost if wrong: one mapping line each.
- Ruling: the club fee step always follows `redirectUrl` (falling back to `payUrl`) to the shared gateway. p12's in-page mock confirmation was removed. The `?trackId=` verify on return stays as a fallback — p13's gateway callback now moves the membership forward and lands on `/payments/result?purpose=club_fee` — cost if wrong: none; the API keeps `/payment/verify`.
- Ruling: `/payments/result` handles three cases:
  - tuition links to `<home>/payments` for students and parents;
  - club_fee links to `<home>/clubs` when that nav item exists for the role, otherwise to `/professional-clubs`;
  - `expired` shows «مهلت پرداخت تمام شد».

  It also invalidates the `tuition` and `pro-clubs` caches. Reason: there is no club slug on the payment DTO, and an expired payment would otherwise wait forever under «در انتظار تأیید بانک» — cost if wrong: one link.
- Ruling: tuition lives at `/student/payments` and `/parent/payments`, which were placeholder nav items. The parent page uses the `?child=` switcher and sends `studentId`. Each fee card offers «پرداخت از کیف پول» and «پرداخت آنلاین», and a 402 is shown inline — these nav items already existed, and `GET /tuition` returns the previous and current month — cost if wrong: move the list into another page.
- Ruling: `StoredImage` (shop and blog) loads `<img src="/api/v1/public/files/:id">` for every visitor and falls back to the tinted tile on error. This replaces the bearer-token blob fetch that only worked for signed-in viewers. Admin previews still use blobs — product images and blog covers are published by the API, while a freshly uploaded admin image is not public until it is saved — cost if wrong: one component.
- Ruling: the landing shop and blog sections show the latest 4 products and 3 posts from the public endpoints, with public images. The board-02 preview cards remain the fallback while loading, on error, or when the lists are empty — this reverses p11's placeholder ruling now that public files exist — cost if wrong: the landing page makes two small public requests.
- Ruling: the coach dashboard «شهریهٔ معوق» card shows millions of toman and «N هنرجو بدهکار» when `estimated:false`. Revenue shows «شهریه‌های دریافتی» instead of the estimate label when it is real. «ارسال یادآور پرداخت» is still left out — p13 now returns real numbers, but there is no reminder endpoint — cost if wrong: copy only.
- Ruling: tuition `periodName` from the API (Latin digits) is passed through `faNum` — all copy uses Persian digits — cost if wrong: none.

**Integration gaps**
- No endpoint for a parent's view of a child's program (`GET /parent/children/:id/program`). The p10 mock still returns null, so the card shows «به‌زودی».
- There is no club slug on the club_fee payment, so the result page links to "my clubs" rather than the exact join step.
- Coach and student avatars are still initials. Approved coach photos are now public, but no avatar uses `publicFileUrl` yet.
- Placeholders that remain: `/coach/finance`, student classes, parent messages and profile, admin users, reports and settings.
- Verify rate limit: `trust proxy` must be configured before production (p13).

**Track rulings, copied verbatim**

p8-visual-fidelity:
- Ruling: the AuthShell background defaults to light grey when there is an app bar and white otherwise; `/register/status` passes `tone="white"` — I sampled pixels from board 03: wizard, fix and coach screens are grey; login and status are white — cost if wrong: one prop.
- Ruling: `/register/status` keeps its app bar and per-application card, which the board does not have — a user can have several applications, and the back button is the only way out — cost if wrong: CSS only.
- Ruling: the per-chunk limit is 500 kB, raw size not gzip, checked after the build rather than as a vitest test — the vitest setup only covers `src/`, and the build is where the warning appears — cost if wrong: change one argument.
- Ruling: I did not lazy-load `LandingPage` — it is the first screen visitors see, so it should load straight away, and the main chunk is already 142 kB — cost if wrong: one `lazy()` line in `router.tsx`.

p9-coach-ui:
- Ruling: the bell sits next to the logo in every dashboard sidebar and in the mobile top bar, and the coach home also keeps board 04's header bell — every role needs a way in — cost if wrong: two bells on the coach home on desktop; delete one line.
- Ruling: super admin gets "اعلان‌ها" as a NAV_FOOTER item, not a bell in AdminLayout — the admin layout stays untouched — cost if wrong: one nav line.
- Ruling: "شهریهٔ معوق" shows "—" with a note that it appears once tuition invoices go live, and the board's "ارسال یادآور پرداخت" is left out; revenue has a "تخمینی" chip — the API returns a zero placeholder and an estimate — cost if wrong: wire it up when invoices exist.
- Ruling: the revenue toggle offers only 3 and 6 months, no "سال" — the API returns 6 months — cost if wrong: add it when the API returns 12.
- Ruling: "ثبت حضور و غیاب" on the next-class card is disabled unless the class is today — the API refuses sessions in the future — cost if wrong: none.
- Ruling: the avatar row on the next-class card is decorative colour dots plus "N+" — the dashboard data has no roster — cost if wrong: add a roster to the dashboard data.
- Ruling: avatars everywhere are coloured initials (same as P4) — photos need an authenticated fetch per image — cost if wrong: fetch each photo with useFileBlob.
- Ruling: "درخواست عضویت" links to /coach/students and is labelled "در انتظار تأیید سکو" — the admin approves student applications, not the coach — cost if wrong: add a coach approval flow.
- Ruling: attendance defaults unmarked students to "حاضر" and always sends the full roster — board 05 says the default is present — cost if wrong: none.
- Ruling: progress entry shows the student's recorded skills, then the whole shared skill catalog without a discipline filter, plus custom skills with a generated `custom-xxxx` key — the student data has no discipline — cost if wrong: filter by class discipline later.
- Ruling: the board's per-exercise done/in-progress marks on the program screen are not shown — the API has no execution log — cost if wrong: needs a new endpoint.
- Ruling: club invites live at /coach/invites, reached from a dashboard banner, with no nav item — keeps the sidebar exactly as on board 04 — cost if wrong: one nav line.
- Ruling: test timeouts were raised in `vitest.setup.ts` — tests already on main were flaky under load — cost if wrong: slower failure reports.

p10-student-parent-ui:
- Ruling: the selected child lives in `?child=` and the selected skill in `?skill=` — pages stay linkable and links keep the child — cost if wrong: move to local state.
- Ruling: avatars are coloured initials circles, not photos — `GET /files/:id` needs a bearer token, and this matches the P3/P4 rulings — cost if wrong: use `useFileBlob` per avatar.
- Ruling: the parent program card shows «به‌زودی» through a mock that returns null — there is no endpoint, and invented data would mislead — cost if wrong: point the mock at the real endpoint.
- Ruling: `/student/profile` is a real page that links to attendance and parent linking — the student's mobile tab bar has no «بیشتر», so those pages would otherwise be hard to reach — cost if wrong: add nav items.
- Ruling: `/student/attendance`, `/student/link-parent`, `/parent/attendance` and `/parent/link` are extra entries in `ROLE_PAGES`, not nav items — keeps nav.ts untouched to ease merging — cost if wrong: add nav lines.
- Ruling: the skill chart puts the oldest entry on the right and the newest on the left (RTL), with a dashed 100% line labelled «خط ۱۰۰٪ یعنی نشان» — matches board 05 — cost if wrong: flip one x function.
- Ruling: the chart's gain pill is the latest value minus the value before the first recorded entry — board 05 shows «+۴۹٪ در ۹ جلسه» — cost if wrong: one line.
- Ruling: the badges tab count «نشان‌های مهارت · n» includes attendance and coach-awarded badges, and the locked tiles are next goals from the API — board 05 labels them all this way, and certificates stay a separate tab — cost if wrong: filter by kind.
- Ruling: the parent home omits the tuition card — the API returns `tuition: null` and wallet belongs to the commerce track — cost if wrong: add the card when data exists.
- Ruling: the student home shows no extra notification bell — the layout's top bar already has one, and notifications belong to the coach track — cost if wrong: none.

p11-commerce-ui:
- Ruling: the landing page's shop and blog sections keep their placeholders — `GET /files/:id` needs sign-in, so product and blog images can't load for anonymous visitors — cost if wrong: swap in `fetchProducts`/`fetchPosts`. (Superseded at integration; see above.)
- Ruling: images on shop and blog pages load as blobs only for signed-in viewers; everyone else sees a tinted tile with an icon in the board 02 style — same reason — cost if wrong: one component (`StoredImage`) once files can be public. (Superseded at integration; see above.)
- Ruling: the user transaction list filters on the client over the pages already loaded — `GET /wallet/transactions` has no filter parameter — cost if wrong: add a `kind` parameter to the API.
- Ruling: the cart is kept in this browser only (localStorage, wrapped in try/catch) and the checkout sends the whole cart as one order — the API has no cart — cost if wrong: a server-side cart.
- Ruling: the order total shows «ارسال رایگان» — the API's total has no shipping cost — cost if wrong: one label.
- Ruling: wallet payment is pre-selected only when the balance covers the total; otherwise it is disabled and the gateway is chosen — a short-balance wallet order gets cancelled by the server (402) — cost if wrong: none.
- Ruling: blog bodies use a small safe Markdown subset (headings, lists, quotes, bold/italic, http links); raw HTML shows as text — no Markdown library is installed and it avoids HTML injection — cost if wrong: add a library.
- Ruling: «همهٔ کیف پول‌ها» and the full ledger live as tabs under the existing «برداشت‌ها» nav item, not as new nav items — this keeps `nav.ts` unchanged — cost if wrong: one nav line.
- Ruling: the admin order status buttons copy the API's `NEXT` table on the client — the server still enforces it — cost if wrong: the two copies can drift.
- Ruling: editing a product or post sends only the changed fields — cost if wrong: none.
- Ruling: signed amounts are wrapped in Unicode direction marks (`⁦…⁩`) so the minus sign stays on the left in RTL text — cost if wrong: none.

p12-club-ui:
- Ruling: the mock gateway is confirmed on the payment step ("payment successful (test)" → verify), and any other payment link is a full redirect verified once on return — the API has no mock-pay page — cost if wrong: one branch in the payment step. (Superseded at integration; see above.)
- Ruling: video is captured with the phone's native camera picker (`capture="environment"`) plus a gallery picker, not an in-page recorder with the board's live timer — works on every phone browser — cost if wrong: build a recorder component.
- Ruling: local checks (at least 720p on the short side, 15–60 s, at most 100 MB) only warn, except size, which blocks; if the browser can't read a file (some MOV), the page says so — the API checks only type and size — cost if wrong: make the warnings blocking.
- Ruling: "download" on the certificate is the print dialog (A4 landscape, save as PDF) plus QR download and copy link — there is no PDF endpoint — cost if wrong: add one.
- Ruling: the QR is drawn in the browser from the API's verification URL, using an image built from the `qrcode` library (loaded only on that page) — cost if wrong: none.
- Ruling: the QR icon on the verify page is decorative; people scan with the phone camera — there is no scanner library — cost if wrong: add one.
- Ruling: approving requires all three scores; correction and reject require a message of at least 10 characters (same message as the API), and scores are sent only if entered — board 07 lists the three criteria — cost if wrong: loosen one check.
- Ruling: `/admin/certificates` shows only members waiting for a certificate plus revoke by code — there is no endpoint listing issued certificates — cost if wrong: add a list later.
- Ruling: queue tab counts use one 1-item request per status — there is no counts endpoint — cost if wrong: 5 small requests per visit.
- Ruling: every role's `/clubs` item shows the same page through a fallback in the router, so other tracks setting their own role pages don't need to include it — cost if wrong: add it to each role's page map.
- Ruling: membership status is fetched once per club — there is no "my memberships" endpoint — cost if wrong: one request per club.
- Ruling: test timeouts were raised (10 s for async waits, 15 s per test) — lazy pages timed out under parallel load — cost if wrong: failures take longer to report.

p13-backend-gaps:
- Ruling: the club-fee endpoint keeps its route and fields and adds paymentId/redirectUrl; payUrl now points at the mock gateway page — the old URL had no web route — cost if wrong: a web track that hard-coded /mock-pay must use payUrl as given.
- Ruling: a club fee paid for a superseded trackId (the user restarted payment) is credited to the payer's wallet as `adjustment` — money is never lost and a membership consumes one payment — cost if wrong: manual refunds.
- Ruling: tuition is one record per class × student × Jalali month (unique `tuition_payments`), paid by claiming the fee first, then transferring; payable months are previous, current and next — idempotent without an Idempotency-Key header — cost if wrong: add invoices later (1:1 mapping).
- Ruling: the fee for month M is due on day 10 and overdue from day 11; overdueTuition counts the previous and current month for students enrolled now in active classes that existed by the due date — enrolment dates are not stored — cost if wrong: a student added late shows as owing; constant TUITION_DUE_DAY.
- Ruling: dashboard revenue is the coach's wallet `tuition_income` entries per Jalali month, so the older /wallet/tuition transfers also count; the estimate is used only when there are none — "real transfers" — cost if wrong: a query change.
- Ruling: gateway money for a fee already paid by wallet goes back to the payer's wallet as `adjustment` — same rule as shop orders — cost if wrong: none.
- Ruling: the notification listener reads club titles and admin ids directly from the `proclubs` and `users` collections — avoids module cycles — cost if wrong: renaming a collection breaks it (covered by tests).
- Ruling: members are notified on payment confirmed, approved, rejected and correction_required, not for their own actions; admins get club_video_submitted on under_review — cost if wrong: one condition.
- Ruling: the verify rate limit keys on req.ip with trust proxy off, so a spoofed X-Forwarded-For cannot bypass it — cost if wrong: behind a reverse proxy all clients share one bucket until trust proxy is configured.
- Ruling: public files are cached for a day, sent with CORP same-site and no filename — cost if wrong: cross-site embeds are blocked.
- Ruling: the expiry job is a setInterval provider, not @nestjs/schedule — no new dependency; every step is a conditional update, so several instances are safe — cost if wrong: swap in a cron library.
- Ruling: expired payments are still verified on a late callback (expired → paid or failed) — cost if wrong: none; cancelled orders refund to the wallet.

**Track known gaps (carried forward)**
- p8:
  - In the admin document viewer, PDFs show Chrome's dark built-in viewer.
  - In full-page screenshots, the admin sidebar stops at the first screen height.
  - Login has no «مرا به خاطر بسپار» option.
  - The coach-step hint box has the same colour as the page behind it on phones.
- p9:
  - No program execution tracking.
  - Progress entry has no discipline filter.
  - Student photos are not shown.
  - The class form's default capacity "20" shows in Latin digits.
  - (`/coach/wallet` is now real via p11; overdue tuition is now real via p13.)
- p10:
  - Exercises have no done state.
  - Parent profile and messages, and student classes, are still placeholders.
  - There is no UI for a parent to unlink a child.
  - On `/parent/link` and `/student/link-parent`, the mobile top bar title reads «خانه».
  - (Student and parent payments are now real.)
- p11:
  - No nav badge for pending withdrawals.
  - Admin lists load at most one page (100 rows).
  - The public header shows «ثبت‌نام» to signed-in users on phones.
- p12:
  - The seed video is a placeholder and does not play.
  - The Stepper separator dot looks like a Persian zero.
  - There is no live camera overlay with a recording timer, and no measured-angle overlay.
  - The public header shows «ثبت‌نام» to signed-in users on phones.
  - (The coach invites screen exists as `/coach/invites`.)
- p13:
  - The verify rate limit needs `trust proxy` before production behind a reverse proxy.
  - Tuition has no invoice model or enrolment dates.
  - Expired club-fee and tuition payments do not reset the membership or the fee.
  - Gateway refunds appear in the ledger as `adjustment`; there is no dedicated refund kind.
