# P8 — Visual fidelity pass + bundle budget (2026-11-16)

Branch `p8-visual-fidelity`. Scope: existing screens only (/design, /, /login, signup, /register wizard, /register/status, /admin, /admin/registrations). No new pages, no api/shared changes.

## Method
Private API :3101 (DB `seko_dev_visual`, Redis 9) + Vite :5301. Screenshots at 1440 / 390 / 360 with a scratch Playwright script (logs in through the real login form), cropped and compared with boards 01, 02, 03, 06.

## Differences found (before) → tasks
1. **Logo order (all screens)** — boards 01/02/03/06 put the arc mark at the start (right in RTL) and the wordmark after it; ours renders wordmark first. Fix in `Logo` (test: mark precedes wordmark).
2. **AuthShell app bar** — board 03 has the bordered back button at the start (right) with a `>` chevron; ours is at the end (left). Wizard/status screens sit on the light `surface` background with white cards and a white bottom bar; ours are all white. Fix in `AuthShell` (test: back button precedes title).
3. **Stepper bar caption** — board 03 «قدم ۱ از ۴» is primary blue, bold; ours ink-2. Fix when `doneTone="primary"` (backward compatible).
4. **Admin detail photo** — a photo blob that fails to decode shows a broken image + overflowing alt text; board shows a placeholder. Fall back to initials on `onError`; same for image previews in `DocumentViewer` (tests).
5. **Landing club-180 card** — board: stat label above value, stats then buttons stacked at the start, «عضویت در کلوب» first; narrower paragraph; bigger watermark. Hero paragraph narrower (3 lines as in board). (test: DOM order.)
6. **/design buttons** — board 01 fits three buttons per row; ours wraps «انصراف» and «کلاس جدید» onto their own rows. Use the compact button height used on the board.
7. **Bundle** — main chunk already 359 kB (no warning on current main). Add vendor split (`codeSplitting.groups`: react, router/query, radix, recharts) and a post-build budget check `scripts/check-bundle.mjs` (fails the build if any JS chunk > 500 kB).

Each task: failing test first → fix → `pnpm --filter web test` → commit. Then re-screenshot (after) and fill the before/after table in the report.
