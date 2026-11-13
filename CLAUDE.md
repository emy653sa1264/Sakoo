# SAKKO

Persian, RTL, mobile-first sports platform for Iran (sakuu.ir). Currency: toman.
Product docs in `docs/` are Persian and are the source of truth; `docs/CLAUDE.md` is the master instruction file. This file is the English operating summary.
Spec v1.1 (`docs/v1.1/`, Persian) supplements `docs/01-14` and WINS on conflict; read `docs/superpowers/specs/2026-11-13-v1.1-integration.md` first: decisions, corrections, phase plan and the 35-item acceptance tracker.

## Stack and folder map
- `apps/api` NestJS 11 + TypeScript 5 + Mongoose; Redis; OpenAPI served by the API.
- `apps/admin` React + Vite + Tailwind + shadcn + TypeScript 7 (admin panel, RTL, Vazirmatn).
- `apps/mobile` Flutter app (RTL shell, Persian utils, version gate).
- `packages/contract` generated typed client (`openapi-typescript` + `openapi-fetch`) from the API OpenAPI doc.
- `docker-compose.yml` Mongo replica set, Redis, MinIO. `.env.example` lists all env vars.
- `docs/` product spec (01..14); `docs/superpowers/specs|plans/` design and per-phase plans.
- `.claude/agents`, `.claude/skills` project agents and skills; `scripts/` repo tooling.

## Commands
- Install: `pnpm install`, then `cp .env.example .env` (git-ignored; adjust ports, see below)
- Infra (Docker Desktop must be running): `pnpm dev:infra` (ports bind to 127.0.0.1 only)
- Unit tests of api/contract/admin: `pnpm test`; plus API e2e: `pnpm test:all`; type checks: `pnpm typecheck`. No linter is configured yet.
- API: `pnpm --filter api test`, `pnpm --filter api test:e2e`, `pnpm --filter api start:dev`, `pnpm --filter api build`
- Admin: `pnpm --filter admin test`, `pnpm --filter admin dev`, `pnpm --filter admin build`
- Contract: `pnpm contract:generate` (after any API DTO/route change), `pnpm --filter @sakko/contract test`
- Workspace check: `pnpm check:claude`
- Flutter is NOT on PATH: use `C:\flutter-sdk\bin\flutter` (run from `apps/mobile`: `pub get`, `analyze`, `test`).

## Environment gotchas
- Host ports 27017/6379/9000/9001 may be held by other local projects; override with `MONGO_PORT`, `REDIS_PORT`, `MINIO_PORT`, `MINIO_CONSOLE_PORT` (also when running `docker compose` directly). SAKKO uses `MONGO_PORT=27117` and `REDIS_PORT=6479` in a git-ignored `.env`, with `MONGO_URI=mongodb://localhost:27117/sakko?replicaSet=rs0&directConnection=true` (keep `directConnection=true`) and `REDIS_URL=redis://localhost:6479`.
- pub.dev is blocked from this network. Use Flutter's mirror ONLY as per-command env vars: `PUB_HOSTED_URL=https://pub.flutter-io.cn FLUTTER_STORAGE_BASE_URL=https://storage.flutter-io.cn`. Never persist them in config or CI. Keep `pubspec.lock` hosted urls at `https://pub.dev` (fix them after `pub get`).
- `TRUST_PROXY_HOPS` (0-3, default 1): exactly one trusted reverse-proxy hop for `X-Forwarded-For`; the API must never be directly exposed (a direct client could forge the header and dodge per-IP limits); 0 = use the socket address.
- `corepack enable` fails with EPERM: ignore it, pnpm is already installed.
- No global git identity: commit with `git -c user.name=sakko-dev -c user.email=dev@sakuu.ir commit`.

## Non-negotiables (docs/CLAUDE.md section 2)
- Audit the existing project before changing code. Do not rewrite from scratch without a technical reason.
- Do not delete working features or create duplicate components; check DB dependencies before schema changes.
- Preserve real customer/user data. Never present fake data as real.
- No secrets or sensitive data in any client (admin, mobile, contract).
- No feature is "done" without tests.
- Destructive changes need a backup and a rollback plan.
- If the architecture conflicts with the spec, document the proposal and consequences first.

## Priorities (in order)
1 keep existing behaviour; 2 security and data correctness; 3 Persian RTL UX; 4 app-like mobile-first PWA UX; 5 correctness of finance and judging flows; 6 maintainability; 7 performance.

## Conventions
- RTL: logical Tailwind utilities only (`ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`, `text-start`); never `ml-`, `mr-`, `pl-`, `pr-`, `left-`, `right-`, `text-left`, `text-right`.
- Persian digits, Jalali dates and toman formatting live in `apps/admin/src/lib/persian.ts` and `apps/mobile/lib/core/{persian,jalali}.dart`. They must stay behaviourally identical (same shared test vectors); Tehran time is a FIXED +03:30 offset in both (no tz database; Iran has no DST since 2022). Change both and their tests together.
- Money is integer toman, fields named with the `_toman` suffix. Never floats.
- The backend is the sole authority for permissions; clients only hide UI. Admin auth uses HttpOnly cookies (no tokens in JS-readable storage).
- API pattern: one Nest module per domain, DTOs with `@nestjs/swagger` decorators and an explicit `operationId` (see `apps/api/src/health`). Unit specs and e2e specs in `apps/api/test`.

## Workflow
- Before touching a module, read the matching `docs/NN-*.md` (index table in `docs/CLAUDE.md`).
- Phase order: the v1.1 integration doc section 5 supersedes `docs/13-development-phases.md`; each phase has a plan in `docs/superpowers/plans/`. Do not start risky next-phase work before the current phase is verified.
- Tests first; show failing then passing output.
- End of each phase report: completed features, changed files, DB changes, tests run, results, remaining problems, next-phase dependencies (use the `sakko-phase-report` skill).
- Agents: `api-architect`, `flutter-dev`, `admin-ui-dev`, `security-reviewer` (read-only), `qa-tester`, `finance-auditor` (read-only). Skills: `sakko-module`, `sakko-rtl-ui`, `sakko-money`, `sakko-phase-report`.
