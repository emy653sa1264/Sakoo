# SAKKO

Persian, RTL, mobile-first sports platform for Iran (sakuu.ir). Currency: toman.
Product docs in `docs/` are Persian and are the source of truth; `docs/CLAUDE.md` is the master instruction file. This file is the English operating summary.
Spec v1.1 (`docs/v1.1/`, Persian) supplements `docs/01-14` and WINS on conflict; read `docs/superpowers/specs/2026-11-13-v1.1-integration.md` first: decisions, corrections, phase plan and the 35-item acceptance tracker.

## Stack and folder map
- `apps/api` NestJS 11 + TypeScript 5 + Mongoose; Redis; OpenAPI served by the API.
- `apps/admin` React + Vite + Tailwind + shadcn + TypeScript 7 (admin panel, RTL, Vazirmatn).
- `apps/web` installable React PWA (Vite, vite-plugin-pwa `generateSW`, `registerType: 'prompt'`, dev port 5174) for ALL end users; service-worker cache rules live in `apps/web/src/features/pwa/cache-rules.ts` (`cachePolicyFor`, embedded verbatim into `sw.js`; only `/api/settings/public`, `/api/geo/*`, `/api/sports` are cached). `packages/web-common` (TS source package `@sakko/web-common`) shared Persian helpers, input rules, API client (`createApiClient`, single-flight refresh) and EmptyState/ErrorState/Forbidden UI; apps using its UI must add `@source "../../../packages/web-common/src"` to their Tailwind CSS. No native app: the product is two web apps, admin (staff) and web (end users).
- `packages/contract` generated typed client (`openapi-typescript` + `openapi-fetch`) from the API OpenAPI doc.
- `docker-compose.yml` Mongo replica set, Redis, MinIO. `.env.example` lists all env vars.
- `docs/` product spec (01..14); `docs/superpowers/specs|plans/` design and per-phase plans.
- `.claude/agents`, `.claude/skills` project agents and skills; `scripts/` repo tooling.

## Commands
- Install: `pnpm install`, then `cp .env.example .env` (git-ignored; adjust ports, see below)
- Infra (Docker Desktop must be running): `pnpm dev:infra` (ports bind to 127.0.0.1 only)
- Unit tests of api/contract/web-common/admin/web: `pnpm test`; plus API e2e: `pnpm test:all`; type checks: `pnpm typecheck`. No linter is configured yet.
- API: `pnpm --filter api test`, `pnpm --filter api test:e2e`, `pnpm --filter api start:dev`, `pnpm --filter api build`
- API integration (real Mongo/Redis/MinIO, needs `pnpm dev:infra`): `pnpm --filter api test:int`; seeds: `pnpm --filter api seed:geo`, `pnpm --filter api seed:admin`; Phase 1 smoke (API running, dev + fake SMS): `SMOKE_API=http://localhost:<port> node scripts/smoke-phase1.mjs`
- Admin: `pnpm --filter admin test`, `pnpm --filter admin dev`, `pnpm --filter admin build`
- Web PWA: `pnpm --filter web test`, `pnpm --filter web dev`, `pnpm --filter web build`; placeholder icons `pnpm --filter web icons`; `pnpm tokens:build` writes the same `tokens.css` into admin and web
- Contract: `pnpm contract:generate` (after any API DTO/route change), `pnpm --filter @sakko/contract test`
- Workspace check: `pnpm check:claude`

## Environment gotchas
- Host ports 27017/6379/9000/9001 may be held by other local projects; override with `MONGO_PORT`, `REDIS_PORT`, `MINIO_PORT`, `MINIO_CONSOLE_PORT` (also when running `docker compose` directly). SAKKO uses `MONGO_PORT=27117` and `REDIS_PORT=6479` in a git-ignored `.env`, with `MONGO_URI=mongodb://localhost:27117/sakko?replicaSet=rs0&directConnection=true` (keep `directConnection=true`) and `REDIS_URL=redis://localhost:6479`.
- `TRUST_PROXY_HOPS` (0-3, default 1): exactly one trusted reverse-proxy hop for `X-Forwarded-For`; the API must never be directly exposed (a direct client could forge the header and dodge per-IP limits); 0 = use the socket address.
- Port 3000 may be held by another local project's API: check what answers `/api/health` before trusting it, or run SAKKO with `PORT=3100` (and point the web dev proxy at it). SMS: `SMS_PROVIDER=fake` (default) never sends; the dev-only `GET /api/dev/last-sms` exists only with `NODE_ENV=development` + fake; integration tests need Mongo to stay up (it can be OOM-killed on a full disk).
- `corepack enable` fails with EPERM: ignore it, pnpm is already installed.
- No global git identity: commit with `git -c user.name=sakko-dev -c user.email=dev@sakuu.ir commit`.

## Non-negotiables (docs/CLAUDE.md section 2)
- Audit the existing project before changing code. Do not rewrite from scratch without a technical reason.
- Do not delete working features or create duplicate components; check DB dependencies before schema changes.
- Preserve real customer/user data. Never present fake data as real.
- No secrets or sensitive data in any client (admin, web, contract).
- No feature is "done" without tests.
- Destructive changes need a backup and a rollback plan.
- If the architecture conflicts with the spec, document the proposal and consequences first.

## Priorities (in order)
1 keep existing behaviour; 2 security and data correctness; 3 Persian RTL UX; 4 app-like mobile-first PWA UX; 5 correctness of finance and judging flows; 6 maintainability; 7 performance.

## Conventions
- RTL: logical Tailwind utilities only (`ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`, `text-start`); never `ml-`, `mr-`, `pl-`, `pr-`, `left-`, `right-`, `text-left`, `text-right`.
- Persian digits, Jalali dates and toman formatting live in `packages/web-common/src/persian.ts` (moved from admin). The input rules there are a TS copy of `apps/api/src/common/input-rules.ts`; both must stay behaviourally identical (shared vectors in `packages/vectors`); Tehran time is a FIXED +03:30 offset (no tz database; Iran has no DST since 2022). Change all copies and their tests together.
- Money is integer toman, fields named with the `_toman` suffix. Never floats.
- The backend is the sole authority for permissions; clients only hide UI. Admin auth uses HttpOnly cookies (no tokens in JS-readable storage).
- API pattern: one Nest module per domain, DTOs with `@nestjs/swagger` decorators and an explicit `operationId` (see `apps/api/src/health`). Unit specs and e2e specs in `apps/api/test`.

## Workflow
- Before touching a module, read the matching `docs/NN-*.md` (index table in `docs/CLAUDE.md`).
- Phase order: the v1.1 integration doc section 5 supersedes `docs/13-development-phases.md`; each phase has a plan in `docs/superpowers/plans/`. Do not start risky next-phase work before the current phase is verified.
- Tests first; show failing then passing output.
- End of each phase report: completed features, changed files, DB changes, tests run, results, remaining problems, next-phase dependencies (use the `sakko-phase-report` skill).
- Agents: `api-architect`, `admin-ui-dev`, `pwa-dev`, `security-reviewer` (read-only), `qa-tester`, `finance-auditor` (read-only). Skills: `sakko-module`, `sakko-rtl-ui`, `sakko-money`, `sakko-phase-report`.
