# SEKO (سِکو)

Persian (RTL) sports-management and achievement platform, delivered as an installable PWA (no app stores).
Coaches, students, parents, club managers, legal entities and a super admin share one account system; one person
can hold several roles and switch between them.

- Product spec: `UXUI Images/Jp.txt` and boards `UXUI Images/01–07` (+ `SEKO-design-boards.pdf`)
- Design doc: `docs/superpowers/specs/2026-11-16-seko-platform-design.md`
- Decisions and rulings: `docs/superpowers/decisions-phase2.md`, `-phase3.md`, `-phase4.md`
- Handoff (state of the project, open items): [`HANDOFF.md`](HANDOFF.md)
- Deployment: [`DEPLOY.md`](DEPLOY.md)

## Stack and structure

```
apps/api          NestJS 12 (ESM) + MongoDB 8 (Mongoose 9) + Redis 7 — REST API under /api/v1
apps/web          React 19 + Vite 8 + Tailwind 4 + shadcn/ui + TanStack Query — the PWA (Vazirmatn, RTL)
packages/shared   zod schemas, enums, Persian text/digit normalisation (used by api and web)
deploy/           production Docker Compose (Caddy + api + mongo + redis), backup/restore/smoke scripts
Dockerfile        images: --target api, --target web
docker-compose.yml  local MongoDB + Redis (bound to 127.0.0.1)
```

Payments go through **Zibal** and SMS through **Kavenegar**, each behind an adapter chosen by env
(`PAYMENT_DRIVER=mock|zibal`, `SMS_DRIVER=mock|kavenegar`). Development uses the mocks; production refuses them.

## Run locally

Prerequisites: Node 24+, pnpm 11+, Docker Desktop (running).

```bash
docker compose up -d                      # MongoDB + Redis
pnpm install
cp .env.example apps/api/.env             # dev defaults (mock payment + mock SMS)
pnpm --filter @seko/shared build
pnpm --filter api seed                    # builds the api and loads demo data (idempotent; refuses real drivers)
pnpm --filter api dev                     # API on http://localhost:3000/api/v1
pnpm --filter web dev                     # PWA on http://localhost:5173 (proxies /api to :3000)
```

**Demo accounts** (password `Seko@1234`, development only):

| Mobile | Who |
|---|---|
| 09120000000 | Super admin (`/admin`) |
| 09120000001 | Coach علی رضایی — coach code 4218 |
| 09120000002 | Coach مریم کاظمی — coach code 7356 (second coach of سارا; has invited امیرعلی) |
| 09120000011–15 | Students of coach 4218 (09120000011 سارا also studies with coach 7356) |
| 09120000016 | Parent رضا محمدی (father of سارا) |
| 09120000021–25 | Pending applications (club manager, legal entity, coach, parent, student) |
| 09120000026 | Club manager حمید آرین |
| 09120000027 | Legal entity هیئت تکواندو استان فارس |
| 09120000028 | Seller حسین پارسا — store «ورزش‌سرای پارس» with 3 products |

**Codes and payments in development:** the mock SMS provider logs each code and stores it in Redis under
`dev:last-otp:<mobile>`; the mock gateway shows an in-app «pay / cancel» page. Screenshots: use the private
headless helper `node apps/web/scripts/shot.mjs <url> <out.png> [w] [h] [--full] [--login=<mobile>:<password>]`.

## Main features

- **Accounts and roles:** sign up with mobile + SMS code; choose a role first (board 03), then only that role's
  form and documents; admin review with per-document corrections. **One person = one account = one national ID**:
  the ID binds to the account on approval, identity is entered once and then locked in every role form. Login asks
  «ورود به‌عنوان»; every panel has a role switcher with «افزودن نقش».
- **Coaches:** classes, attendance, training programs, skill progress (180° arc), badges, finance and payment
  reminders, messages with parents; add new students directly, invite existing students (they accept or decline).
- **Students / parents:** several coaches per student, classes, programs, progress, tuition payment; parents link
  children with a code and message each coach. Under 18, a linked parent approves every payment, booking and competition entry.
- **Professional clubs:** paid membership, in-browser skill video (15–60 s, ≥720p), review, certificates with QR
  and public verification (`/verify-certificate`); the admin creates and edits clubs.
- **Wallet:** Zibal top-up, tuition / shop / club fees from the balance, Sheba withdrawals approved by the admin.
- **Shop and blog**, admin reports, users, settings; content pages (terms, privacy, FAQ, about).
- **Sellers («فروشنده»):** approved sellers get a store page and their own products in the shop; a cart may mix
  sellers and is paid once, each seller ships their part, and is paid (minus the commission) when the buyer confirms
  receipt or 10 days after shipping.
- **Leagues:** up to 16 sequential stages with automatic and coach-approved missions, points and ranking.
- **Admin-editable revenue splits:** tuition, pro-club fee (coach and judges), courses, challenges, competitions, coach store links and each store's contracted commission.
- **Courses, challenges, coach ads:** content courses (coach or platform), paid challenges with daily check-ins, one ad box per coach; a coach income dashboard and a «شروع کار» checklist for new users.
- Applicants can suggest their own sport («رشتهٔ من در فهرست نیست»); it is published when their application is approved.

## Tests

```bash
pnpm test                                     # all packages
TEST_MONGO_DB=seko_test TEST_REDIS_DB=15 pnpm --filter api test   # typecheck + e2e (needs docker services)
pnpm --filter web test                        # typecheck + vitest
pnpm --filter web build                       # includes the 500 kB per-chunk bundle budget
```

API tests wipe their database and Redis DB between tests; pick unused `TEST_MONGO_DB` / `TEST_REDIS_DB` values
when running several suites at once.

## Production

See [`DEPLOY.md`](DEPLOY.md). The API refuses to start in production with mock drivers, the Zibal sandbox
merchant, a non-https `WEB_ORIGIN`, the example JWT secrets or a weak admin password.
