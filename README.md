# SAKKO (سکو)

Persian, RTL, mobile-first sports platform for Iran — [sakuu.ir](https://sakuu.ir). Currency: toman.
Product docs live in `docs/` (Persian, the source of truth). `CLAUDE.md` is the English operating summary.

## What is in this repo

| Path | What |
|---|---|
| `apps/api` | NestJS 11 + Mongoose + Redis API (auth, RBAC, registration, documents, geo/sports, settings, SMS) |
| `apps/admin` | React + Vite admin panel for staff (RTL, Vazirmatn) |
| `apps/web` | Installable React PWA for all end users (login/OTP, registration wizard, status screens, role homes) |
| `packages/web-common` | Shared Persian helpers, input rules, API client and empty/error/forbidden UI |
| `packages/contract` | Typed API client generated from the OpenAPI document |
| `design/` | Design tokens (v1.1 palette) and generator |
| `scripts/` | Repo tooling, including the Phase 1 smoke script |

There is no native app: the product is the two web apps, admin (staff) and web (end users).

## Quick start

Requirements: Node 24+, pnpm, Docker Desktop.

```bash
pnpm install
cp .env.example .env        # git-ignored; adjust ports if other projects hold them
pnpm dev:infra              # Mongo (replica set), Redis, MinIO on 127.0.0.1
pnpm --filter api seed:geo  # provinces, cities, sports (idempotent)
pnpm --filter api seed:admin   # first super admin, from INITIAL_ADMIN_* in .env
pnpm --filter api start:dev    # API (PORT, default 3000)
pnpm --filter admin dev        # admin panel
pnpm --filter web dev          # PWA on http://localhost:5174
```

Notes:
- The web dev server proxies `/api` to `http://localhost:3000`. If another project holds port 3000, run the API with `PORT=<free port>` and change the proxy target in `apps/web/vite.config.ts`.
- SMS: `SMS_PROVIDER=fake` (default) never sends anything. In development the last fake message to a mobile is readable at `GET /api/dev/last-sms?mobile=09...` (route exists only with `NODE_ENV=development` and the fake provider). Use `SMS_PROVIDER=kavenegar` with `KAVENEGAR_API_KEY` and `KAVENEGAR_OTP_TEMPLATE` for real delivery.
- Never expose the API directly: it trusts exactly one reverse-proxy hop for `X-Forwarded-For` (`TRUST_PROXY_HOPS`).

## Tests

```bash
pnpm test                       # unit tests: api, contract, web-common, admin, web
pnpm typecheck
pnpm --filter api test:int      # API integration tests (needs pnpm dev:infra running)
pnpm --filter api test:e2e
pnpm check:claude               # workspace consistency
SMOKE_API=http://localhost:3000 node scripts/smoke-phase1.mjs   # end-to-end smoke (API running, dev + fake SMS)
```

Other commands: `pnpm contract:generate` (after any API DTO/route change), `pnpm tokens:build`, `pnpm --filter web icons`.

## Status

Phase 1 (Identity) is built: roles and account states, role-first registration with documents, OTP/password login, SMS infrastructure (SMS-01..04, quiet hours, daily caps, log), geo/sports catalog, admin panel (users, document review, catalog, settings) and the user PWA shell. See `docs/reports/phase1.md` for the report and the acceptance tracker in `docs/superpowers/specs/2026-11-13-v1.1-integration.md`.
Later phases are planned in `docs/superpowers/plans/`.

## Conventions

Logical Tailwind utilities only (`ms-`, `pe-`, `start-`…), Persian digits and Jalali dates through `@sakko/web-common`, money as integer toman (`*_toman`), backend is the sole authority for permissions. Details in `CLAUDE.md`.
