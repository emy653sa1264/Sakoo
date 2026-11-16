# Phase 2 + parallel tracks — decisions log (2026-11-16)

**Rulings (integration)**
- Ruling: seed.ts conflict resolved by keeping the LF file and adding P7's `seedCommerce` import and call after `seedClubs` — P7's file differed only by CRLF plus those lines — cost if wrong: none; the seed was run 4 times and is idempotent.
- Ruling: the shop order counter always `$set`s `key: 'shop_order'` rather than moving shop numbering to its own collection — keeps P7's order numbers and P6's index untouched, and repairs older keyless docs — cost if wrong: one line in `nextNumber()`.
- Ruling: only the admin video-queue KPI was wired; withdrawals and video review UIs were listed instead — they need new screens, not a fetch swap — cost if wrong: those screens are the next web track.
- Ruling: the API tests ran on a dedicated test DB, `seko_test_integration` with Redis db 14, while the seed ran against the dev DB `seko`, as the task asked — so other worktrees' test DBs are not clobbered — cost if wrong: none.

**Track rulings, copied verbatim**

p3-public-auth:
- Ruling: login and registration pages use a standalone AuthShell (full-screen on phones, a centered card on desktop, sticky bottom button) instead of PublicLayout — board 03 shows app-style screens with no site header — cost if wrong: wrap the routes in PublicLayout.
- Ruling: `/register` is no longer behind RedirectIfAuthed. Visitors create an account there first; signed-in users see the wizard — uploads and POST `/registrations` need a signed-in user, and `homePathFor` already sends users with no roles to `/register` — cost if wrong: split into `/signup`.
- Ruling: the student's 4 steps are role, info, «مربی شما», review. The student's photo and national card are uploaded in the info step — board 03 shows «قدم ۳ از ۴ · مربی شما» — cost if wrong: one entry in `stepsFor` and `docsInStep`.
- Ruling: the parent "documents" step contains only the optional national card — the shared schema has no required parent file — cost if wrong: add to `DOCS.parent`.
- Ruling: the login field is labelled «شمارهٔ موبایل» only, and «مرا به خاطر بسپار» is omitted. «رمز را فراموش کرده‌ام» switches to OTP login — the API has no username login, no remember-me option (the refresh cookie is always set) and no password-reset endpoint — cost if wrong: add them when the endpoints exist.
- Ruling: the OTP resend countdown is 60 seconds on the client — no TTL is exposed; the server rate-limits anyway — cost if wrong: change the constant.
- Ruling: entering a coach code is not checked before submit. If submit returns COACH_NOT_FOUND, the wizard jumps back to the coach step and shows the server message there — there is no lookup-by-code endpoint (search matches names only) — cost if wrong: add a lookup endpoint later.
- Ruling: coach search results show coloured avatar circles instead of photos — `GET /files/:id` needs a bearer token, which `<img>` cannot send — cost if wrong: fetch the photo as a blob through `api`.
- Ruling: the wizard draft is saved per user in localStorage (try/catch) by «ذخیره» and on every step change, and cleared after submit — it is a per-viewer convenience — cost if wrong: none.
- Ruling: the correction page edits only rejected items and the PATCH body contains only changed fields. «ارسال دوباره» stays disabled until every rejected item has changed — this matches the server's per-item fingerprint logic — cost if wrong: none.
- Ruling: landing stats, clubs, products and blog posts are static board-02 preview content — there are no public endpoints for them yet — cost if wrong: replace when the clubs, shop and blog modules land.
- Ruling: completed segments of the progress bar are blue in the auth flows (`Stepper doneTone="primary"`) — board 03 shows blue, while board 01 / P2 used green — cost if wrong: drop the prop.
- Ruling: in the auth flows the phone and eye icons sit on the physical left — board 03 places them there — cost if wrong: CSS only.

p4-admin-ui:
- Ruling: private files are loaded as blobs through a new `fetchFileBlob` in features/admin/api.ts (bearer token, one refresh on 401), not by changing lib/api.ts — `<img src=fileUrl()>` can't send the token, and this avoids conflicts with other tracks — cost if wrong: move it into lib/api.ts later.
- Ruling: the open application is kept in the URL (`?id=`), not a separate /admin/registrations/:id route. From 1280px up it shows as a side column like board 06; below that, as a left sheet — keeps the queue and file on one screen and is still linkable — cost if wrong: add a route.
- Ruling: «تأیید» is enabled only when every checklist item is marked OK; any flagged item disables it. «رد» and «درخواست اصلاح» need a message of at least 10 characters (checked in the browser too, same text as the API), and correction needs at least one flagged item. Each flagged item can carry an optional note (up to 300 characters) — the board shows approve greyed out while an item is crossed — cost if wrong: loosen one condition.
- Ruling: the checklist rows are the application's own `items` keys, with my own Persian sentences (e.g. «عکس ۳×۴ مطابق استاندارد»). Each row has two buttons, ✓ and ✗, instead of the board's single icon — two buttons make the state clear and accessible — cost if wrong: copy and styling changes.
- Ruling: after a decision, the panel moves to the next row in the current list, or closes if none is left — the board promises «بدون رفت‌وبرگشت» — cost if wrong: one function.
- Ruling: «خروجی اکسل» downloads a UTF-8 CSV with a BOM, built in the browser from every page of the current filter (up to 5,000 rows) — there is no export endpoint — cost if wrong: switch to a server-side xlsx endpoint.
- Ruling: queue avatars are coloured initials circles, not photos; the photo shows only in the detail header — avoids 20 authenticated image downloads per page and matches the board's coloured circles — cost if wrong: use `useFileBlob` per row.
- Ruling: «استعلام کد ملی» shows a check-digit result from shared `isValidIranNationalId`, not a real government lookup — there is no lookup service — cost if wrong: swap in an adapter.
- Ruling: filters are pill-styled native `<select>`s showing «نقش: همه» — accessible, testable, and native pickers on mobile — cost if wrong: replace with SearchableSelect.
- Ruling: the document viewer shows documents first and the photo last; images use `<img>`, PDFs `<iframe>`, with zoom (opens a new tab) and download buttons — board 06 opens on the certificate — cost if wrong: reorder.
- Ruling: the club-180 video KPI and the bottom «داوری ویدیوی کلوب ۱۸۰» card show an honest «به‌زودی» empty state, fed by a mock `fetchVideoQueueStats()` that returns nulls — no API exists, and fake numbers would mislead — cost if wrong: point the mock at the real endpoint. [Integration: the KPI is now wired to the real endpoint; the card is unchanged.]
- Ruling: added an /admin overview page (KPIs, weekly bars, button to the queue) — the nav needs a «نمای کلی» home, and the spec defines no other overview data — cost if wrong: replace when a reports API exists.
- Ruling: «برداشت‌ها» (/admin/withdrawals) added to the admin nav as a placeholder — spec section 6/7 asks for admin wallet and withdrawals; board 06 doesn't show it — cost if wrong: remove one nav line.

p5-training-backend:
- Ruling: a coach's roster is derived from approved student applications whose `data.coachUserId` is that coach; there is no separate link collection — the registration flow already records this link — cost if wrong: a roster collection plus a backfill if students can switch coaches or be added by hand.
- Ruling: resources belonging to another coach or another parent's child return 404, not 403 — this does not reveal that the resource exists — cost if wrong: change the error factories.
- Ruling: parent–child linking works by the student generating a 6-digit one-time code (Redis, valid 7 days, generating a new code cancels the old one) that the parent enters; 10 wrong codes per hour lead to 429 — the spec requires that parents only see their own children, and the parent application's free-text `studentName` is not a safe key — cost if wrong: add a coach- or admin-driven link later on the same `parent_links` collection.
- Ruling: «late» counts as attended in attendance rates — board 04 shows one rate — cost if wrong: one `$cond`.
- Ruling: all dates use Tehran time at a fixed +03:30 offset; session `date` is stored as `YYYY-MM-DD` and weekday 0 is Saturday; "this month" means the Jalali month (via Intl `persian`) — matches the boards' آبان figures — cost if wrong: `tehran.ts` only.
- Ruling: one session per class per date (unique index), with times taken from the class schedule unless the request gives them — matches the board's one row per class per day — cost if wrong: add `start` to the unique key.
- Ruling: attendance cannot be recorded for a future date (`SESSION_IN_FUTURE`); a second save merges per student, so corrections are allowed — cost if wrong: none.
- Ruling: dashboard revenue is an estimate, flagged `estimated: true`: the sum of class fee × current enrolment for each Jalali month the class existed; `overdueTuition` is a zero placeholder — the finance/wallet track does not exist yet — cost if wrong: replace with invoice data later. The seeded trend is flat because enrolment is a snapshot.
- Ruling: the weekly attendance target is 85% and is returned by the API — board 04 shows «بالای هدف ۸۵٪» — cost if wrong: a constant.
- Ruling: "near badge" means a skill at 85–99%, top 4 shown; the absence alert triggers at 3 consecutive absences; a program counts as "needs update" when it is assigned and has not changed in 7 days — these are the board 04 subtitles — cost if wrong: constants in `dashboard.service.ts`.
- Ruling: badges have three kinds: an automatic skill badge when progress reaches 100% (once per skill, even if it drops and returns to 100), automatic attendance milestones at 10, 50 and 100 attended sessions, and manual badges from the coach; `GET /student/badges` keeps `certificates` as a separate, empty list — the spec forbids mixing up skill badges and certificates — cost if wrong: none.
- Ruling: program templates live in code (`src/training/templates.ts`, 5 templates for taekwondo, wushu and kung fu), loosely based on World Taekwondo/Kukkiwon poomsae order and IWUF basics; no federation has verified them — Jp.txt asks for research-based standards — cost if wrong: content edits only.
- Ruling: a program's current week is counted from `startsOn` (the creation date); a class follows only one program at a time — cost if wrong: add a per-assignment start date.
- Ruling: the skill catalog lives in shared (`SKILLS`); coaches may record custom skills with a slug key plus a name — the board shows «+ مهارت» — cost if wrong: none.
- Ruling: notifications are created by the registration-event listener and in-process calls (no BullMQ or web push yet); the coach is notified only on a student's first submission, not on resubmission — cost if wrong: add a queue later.
- Ruling: belt and level live in a `student_profiles` collection set by the coach, not on the user record — they are coaching data — cost if wrong: a move.
- Ruling: test helpers create approved users by writing applications directly to the database (no file uploads) for speed; the real admin approval path is still covered in `notifications.e2e-spec.ts` — cost if wrong: none.

p6-club180-backend:
- Ruling: video formats are mp4, webm and mov (QuickTime) — board 07 shows "MP4 یا MOV" and the task asked for mp4/webm — cost if wrong: one entry in the allowed-types list.
- Ruling: video files can be up to 100 MB, held in memory by multer; photos and documents stay at 5 MB — the task said "e.g. 100MB" — cost if wrong: memory pressure under parallel uploads (see gaps).
- Ruling: the club fee is paid through a namespaced `CLUB_PAYMENT_GATEWAY` port with a Mock adapter in src/pro-clubs/club-payment.gateway.ts, not a shared payments module — the wallet/payments track is not built yet, and a separate name avoids merge collisions — cost if wrong: re-point one provider to the shared Zibal adapter.
- Ruling: successful payment records payment_completed and then moves straight to video_pending, with both in the history — the user can upload as soon as payment is done — cost if wrong: the UI shows video_pending, never payment_completed, as the current status.
- Ruling: approving a submission and issuing the certificate are two separate admin actions — Jp.txt lists them as separate steps and the admin module "issues certificate numbers" — cost if wrong: an approved member waits until an admin clicks issue.
- Ruling: certificate codes are `<prefix>-<seq padded to 4>` from an atomic counter per prefix, with a unique index on code and on membership. A code collision retries; issuing twice for one membership gives 409 — spec example SK-180-0427 — cost if wrong: anyone can guess codes one after another and read holder names (see gaps).
- Ruling: a rejected membership can be re-joined, which starts a fresh attempt with new payment and video, keeping the history; correction_required re-uploads without paying again — Jp.txt says "allow users to correct" — cost if wrong: changing one transition.
- Ruling: any signed-in account can join a professional club. If the account has no name, join takes firstName and lastName (400 NAME_REQUIRED otherwise), and the holder name is snapshotted onto the membership and certificate — Jp.txt says clubs are open to "students, coaches … and other interested individuals" — cost if wrong: add `@Roles(...)`.
- Ruling: the public verify response leaves out mobile, national ID and user IDs; a revoked certificate returns 200 with valid:false, status:'revoked' — board 07 says national ID is never shown — cost if wrong: none.
- Ruling: the QR payload is the URL `${WEB_ORIGIN}/verify-certificate/<code>` (a string; the web side renders the image) — the Jp.txt route is /verify-certificate, while the board shows "seko.ir/verify" — cost if wrong: one string.
- Ruling: review scores are optional integers 0–10 for angle, stability and unassisted — board 07 says judges check angle, stability and execution without help — cost if wrong: schema tweak.
- Ruling: a sport club (gym) is a new `sportclubs` model, one per club_manager. Coaches are added by coachCode with no consent step, and a coach may belong to several clubs. Students are not stored; they are derived from approved student applications whose coachUserId belongs to the club's coaches — no club↔coach or club↔student link exists yet — cost if wrong: if the coach/student track adds an enrolment model, the roster query must move to it.
- Ruling: the legal entity scope is the province of their approved application. Club detail shows coach names, codes and counts but no student personal data — Jp.txt asks for "controlled access" — cost if wrong: widen the DTO.
- Ruling: the seed issues SK-180-0427 by setting the counter to 426 first. It adds two approved personas: club manager 09120000026 «حمید آرین» and legal entity 09120000027 «هیئت تکواندو استان فارس», both in Fars, password Seko@1234 — matches board 07 — cost if wrong: dev data only.

p7-wallet-shop-backend:
- Ruling: the balance comes from an append-only ledger (`wallet_entries` with a per-user `seq`, unique {userId, seq} and a unique idempotencyKey). A write claims seq+1 with balanceAfter ≥ 0 in one insert, and a collision means retry. This is used instead of `$inc` on a balance field — design doc §7 (binding) says the balance is derived from the ledger and never changed in place, and the dockerised Mongo is standalone, so it has no transactions. This way one atomic insert covers both the guard and the record — cost if wrong: about 2 reads per write and retries under heavy contention (WALLET_BUSY after 60 attempts). `wallets` is just a cached balance used for admin listings.
- Ruling: a transfer is a debit (key:debit) followed by a credit (key:credit), not one atomic step; replaying the same key finishes a half-done transfer — there are no multi-document transactions — cost if wrong: after a crash between the two steps, the payee is credited late, on retry.
- Ruling: insufficient balance returns HTTP 402 INSUFFICIENT_BALANCE — it is the Payment Required semantics — cost if wrong: the web maps a different status.
- Ruling: the gateway port takes Toman and the mock Zibal adapter converts to Rial (×10) inside — Zibal's API is in Rial while the app is Toman everywhere — cost if wrong: the real adapter must convert too.
- Ruling: the callback URL is `${WEB_ORIGIN}/api/v1/payments/zibal/callback` (the Vite proxy forwards /api) and result pages are at `${WEB_ORIGIN}/payments/result` — avoids adding a new env var to the shared env.ts — cost if wrong: add PUBLIC_API_URL for production. The web track needs to build a /payments/result page.
- Ruling: the callback never trusts query flags; it always calls gateway.verify. Paid with a different amount counts as failed. If the gateway errors, the payment stays pending so it can be retried — standard practice against forged callbacks — cost if wrong: none.
- Ruling: a withdrawal is held (debited) when requested. Approve only finalises it; reject refunds it, and a repeated reject is idempotent and finishes an interrupted refund — this way a pending request can never pay out money that wasn't held — cost if wrong: the user sees the lower balance while the request is pending.
- Ruling: the tuition endpoint takes a payeeId (approved coach or club_manager) and an Idempotency-Key header (e.g. the invoice id); invoices themselves belong to the coach/finance track, which can call WalletService.transfer directly — there is no class or invoice module yet — cost if wrong: replace it with invoice-based payment later.
- Ruling: platform income (shop orders, club fees) is a debit with no counter-credit; there is no platform wallet — keeps the ledger simple — cost if wrong: add a platform account later.
- Ruling: stock is reserved when an order is placed and released once on cancel (guarded by `restockedAt`). A wallet order with too little balance is cancelled and its stock restocked (402) rather than left pending — cost if wrong: unpaid gateway orders hold stock until they are cancelled.
- Ruling: refunds for cancelled paid orders, and gateway money that arrives for a cancelled order, go to the wallet (shop_refund), not back to the card — the mock gateway has no refund API — cost if wrong: a gateway refund flow later.
- Ruling: order statuses are pending_payment → paid → processing → shipped → delivered, and cancel is allowed from pending_payment, paid or processing. Only a payment can make an order paid — cost if wrong: edit the NEXT table in orders.service.ts.
- Ruling: shipping is required on every order and provinceId/cityId are not checked against reference data — the products are physical sports gear, and the UI uses reference selects — cost if wrong: add a ReferenceService check.
- Ruling: product and blog images are file ids uploaded by the admin, checked with assertOwned and published with publishPhotos — reuses the files module unchanged — cost if wrong: see gap 1.
- Ruling: blog slugs and product slugs accept Persian letters; publishedAt is set on first publish and kept through unpublish/republish — cost if wrong: none.
- Ruling: order numbers are sequential from 100001 via the `counters` collection — cost if wrong: change the format in nextNumber().


## Final review

**Minors (not fixed)**
1. Multer's limit is now 100 MB for every upload kind, held in memory, so a signed-in user can push 100 MB "photos" before the 5 MB check rejects them. That is a memory-pressure risk; the fix is per-kind limits or disk/streaming storage.
2. GET /verify/:code has no rate limit, and certificate codes are sequential, so anyone can walk the codes and read holder names, club and level.
3. If the process crashes after the withdrawal hold debit but before the withdrawal record is written, the held money has no request attached.
4. `MockClubPaymentGateway` keeps amounts in memory. After an API restart, verify reports unpaid and the user has to start payment again. Its `payUrl` (`/mock-pay/...`) has no web route.
5. Parent link codes: 10 failures per hour per parent over a 6-digit space. That is acceptable only because the parent role needs admin approval.
6. Integration gaps still open: club fee not moved onto `PaymentsService` ('club_fee'), no 'tuition' payment handler, no listeners for the club events, no expiry job for stale orders or payments.
7. Web: the admin withdrawals and video-review screens and the wallet, shop, blog, club and /payments/result pages are still missing, so the P7 callback redirect has no page to land on.
8. Web: the main chunk is 521 kB, over Vite's 500 kB warning.
9. The PWA config itself is correct: navigate fallback excludes /api, so the Zibal callback reaches the server, and only reference data is runtime-cached.

**Rulings**
- Ruling: club-coach link changed to invite plus coach acceptance, replacing P6's "no consent step" — spec line 705 says "Club managers must only access their authorized club information", and the old flow exposed minors' names nationwide — cost if wrong: the web club-manager UI must show the pending state, and the coach UI needs an invites list. Coaches already linked in existing dev data stay active.
- Ruling: pending coach rows report `studentCount: 0`, and invited coaches are left out of the legal-entity club detail — showing counts before consent still leaks data — cost if wrong: one ternary.
- Ruling: the club-fee mock was guarded for production rather than moved onto `PaymentsService` — the move changes the membership payment contract and rewrites the club-membership tests, too large for a single fix pass — cost if wrong: club fees can't be paid in production until the move is done (no gateway works in production yet anyway).
- Ruling: the 100 MB in-memory upload limit is graded Minor and not fixed — it needs a storage-strategy change, and it was already listed as a known gap — cost if wrong: out-of-memory under deliberate parallel large uploads.
- Ruling: the RTL/visual check against boards 01–07 was not completed — the shared Playwright browser was being driven by another session, so my screenshots were unreliable — cost if wrong: visual drift goes unreviewed until someone looks in an unshared browser.

## Post-review security fixes
- Ruling: registration drafts keep uploaded file ids (session only) but never the national id; a resumed draft asks for the national id again — re-uploading files is worse UX; ids are useless to other users — cost if wrong: drop file ids too.
- Fixed: per-kind multer limits (5 MB photo/document in memory, 100 MB video streamed to disk); CSV formula injection; cache + drafts cleared on sign-out/expiry; structural ?next= validation.
