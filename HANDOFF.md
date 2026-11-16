# SEKO — handoff

State of the project for whoever picks it up next. Last updated 2026-11-17.

## Where things are

- **Code:** `main` on GitHub `emy653sa1264/Sakoo`. That repository was emptied and replaced with this one on
  2026-11-16; a full backup of its previous history (all 7 branches) is the git bundle
  `C:\Users\emy65\Sakoo-github-backup-2026-11-16.bundle` on the original developer's machine.
- **How to run it:** [`README.md`](README.md). **How to deploy it:** [`DEPLOY.md`](DEPLOY.md).
- **Why things are the way they are:** every non-obvious decision is recorded as a «Ruling» with what it costs if
  wrong, in `docs/superpowers/decisions-phase2.md`, `-phase3.md` and `-phase4.md` (phase 4 runs to p25).
- **Plans for each phase:** `docs/superpowers/plans/`. **Spec:** `UXUI Images/Jp.txt` + boards 01–07.

## Status

Feature-complete against the original plan, plus the follow-up requests below. All suites green at the last
merge: API 388 e2e tests, web 463, shared 32; web build within the 500 kB per-chunk budget.

| Area | State |
|---|---|
| Accounts, roles, registration + admin review | Done. Role chosen first on `/register`; «ورود به‌عنوان» on login; role switcher in every panel. |
| One person = one account = one national ID | Done (p25). ID binds on admin approval; identity locked once verified; coach-typed IDs are unverified and never block the real owner. |
| Coaches ↔ students | Done. Several coaches per student (`coach_links`); add by coach code; coach invitations need the student's national ID; 30-day block after a decline. |
| Coach: classes, attendance, programs, progress, badges, finance, reminders, messages | Done. |
| Student / parent panels | Done. |
| Professional clubs, video review, certificates, QR verification | Done; admin can create/edit/publish clubs. |
| Wallet, Zibal payments, withdrawals | Done; real Zibal adapter implemented, **never called live**. |
| SMS (OTP, reminders) via Kavenegar | Done; real adapter implemented, **never called live**; reminders go through a durable Redis queue. |
| Shop, blog, admin reports/users/settings | Done. |
| Sellers («فروشنده») / marketplace | Done (p26): seller role and store, own products, orders split per seller, ship/cancel, buyer «دریافت کردم» or 10-day auto-settlement minus `sellerCommissionPercent`; buyer «گزارش مشکل» holds the payout until the admin resolves it; suspending a seller closes their store. |
| Content pages (terms, privacy, FAQ, about) | Done; wording is a sensible draft, **not legal advice** — have it reviewed. |
| Required-field marks | Done (red asterisk via CSS + `aria-required`). |
| User-suggested sports | Done; published when the suggester's application is approved. |
| Deployment | Done and verified locally (Caddy + api + mongo + redis, backups, smoke test, rollback). **No server yet.** |

## Before going live

1. Get a server (ideally in Iran) and a domain; follow `DEPLOY.md`.
2. Fill `deploy/.env.prod`: Zibal live merchant, Kavenegar API key + a verify/lookup OTP template, strong secrets.
3. Do the manual live checks in `DEPLOY.md`: a real OTP, a small real payment, a cancelled payment.
4. Have the terms and privacy text reviewed (Iranian e-commerce and consumer law; consider eNamad).
5. Add a support contact (there is none in the app yet; the content pages refer to «پشتیبانی»).
6. Schedule `deploy/backup.sh` in cron and copy backups off the server, encrypted.

## Not done / next candidates

- **A student / child without their own phone**: an account belongs to a person and a mobile; a parent and child
  sharing one phone need separate numbers today.
- **Admin tool to resolve national-ID conflicts** (e.g. a typo bound by a coach, or duplicates the startup backfill
  skipped — it logs a warning each boot).
- **Club-manager rosters** show one row per (student, coach) pair, so a student with two of the club's coaches
  appears twice.
- Pending invitations cannot be withdrawn by the coach (only declined by the student).

## Working notes

- Never commit `deploy/.env.prod`; it is gitignored. `apps/api/.env` is for development only.
- The demo seed refuses to run unless both drivers are mock; it is idempotent.
- On a machine that cannot reach Docker Hub, use the ArvanCloud mirror images (see `DEPLOY.md`).
- Tests: run API suites with distinct `TEST_MONGO_DB` / `TEST_REDIS_DB` when running several at once.
