# SAKKO Phase 0 — Foundation & Claude Workspace Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A runnable monorepo (NestJS API + React admin + Flutter app + Mongo/Redis/MinIO), with Claude workspace files and design tokens imported, so Phase 1 (identity) can start.

**Architecture:** pnpm workspace for TS apps; Flutter app lives in `apps/mobile` outside the pnpm graph. API publishes OpenAPI; `packages/contract` generates the TS client for admin (Dart client generated in Phase 1 when real endpoints exist). Docker Compose runs infra.

**Tech Stack:** Node 24, pnpm, NestJS, Mongoose, ioredis, BullMQ (later), Vite + React + TypeScript, Tailwind, shadcn/ui, Vitest, Flutter (`C:\flutter-sdk`), Riverpod, go_router, Docker (MongoDB replica set, Redis, MinIO).

**Spec:** `docs/superpowers/specs/2026-11-13-sakko-platform-design.md` (product spec: `docs/*.md`, entry `docs/CLAUDE.md`)

## Global Constraints

- UI language Persian, direction RTL, font Vazirmatn, digits shown as Persian (۰-۹), dates Jalali, currency toman.
- Money = integer toman, field suffix `_toman`. No floats.
- No fake data presented as real; no secrets in client code or git (`.env` ignored; `.env.example` committed).
- MongoDB must run as a replica set (transactions).
- Admin auth cookies HttpOnly/Secure/SameSite; nothing sensitive in localStorage.
- Nothing is reported done without the verification command's output.
- Shell is Git Bash/PowerShell on Windows; Flutter invoked as `C:\flutter-sdk\bin\flutter` unless on PATH.

## Review Focus

1. API starts while Mongo is down → `/health` reports `degraded` (HTTP 503), process does not crash-loop silently.
2. Missing/invalid env var → startup fails with a message naming the variable.
3. Mixed Persian/English/digits in `toPersianDigits` input (`"order #12 ۳۴"`) → only Latin digits converted, text otherwise untouched.
4. Admin renders with `dir="rtl"` and `lang="fa"` on first paint (no flash of LTR).
5. Flutter app version below server's `min_supported_version` → blocking update screen, not the app.

---

## File Structure

```
.gitignore  .editorconfig  .env.example  docker-compose.yml  pnpm-workspace.yaml  package.json  CLAUDE.md
.claude/agents/{api-architect,flutter-dev,admin-ui-dev,security-reviewer,qa-tester,finance-auditor}.md
.claude/skills/{sakko-module,sakko-rtl-ui,sakko-money,sakko-phase-report}/SKILL.md
apps/api/        src/{main.ts,app.module.ts,config/env.ts,health/health.controller.ts,health/health.service.ts}  test/
apps/admin/      src/{main.tsx,App.tsx,lib/persian.ts,styles/tokens.css}  index.html
apps/mobile/     lib/{main.dart,app.dart,core/persian.dart,core/jalali.dart,core/app_theme.dart,core/version_gate.dart}  test/
packages/contract/  openapi.json  src/ (generated client)  scripts/generate.mjs
design/tokens.json            # imported from Claude Design; single source for both clients
.github/workflows/ci.yml
```

---

### Task 1: Repo, workspace and infrastructure

**Files:**
- Create: `.gitignore`, `.editorconfig`, `.env.example`, `docker-compose.yml`, `pnpm-workspace.yaml`, `package.json`

**Interfaces:**
- Produces: services reachable at `mongodb://localhost:27017/sakko?replicaSet=rs0`, `redis://localhost:6379`, MinIO S3 at `http://localhost:9000` (console 9001); env names `MONGO_URI`, `REDIS_URL`, `S3_ENDPOINT`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `ZIBAL_MERCHANT`, `KAVENEGAR_API_KEY`.

- [ ] **Step 1:** `git init` in `C:\Sakko`; add `.gitignore` (node_modules, dist, .env, build/, .dart_tool/, coverage) and `.editorconfig` (utf-8, LF, 2 spaces).
- [ ] **Step 2:** Create `pnpm-workspace.yaml` (`apps/api`, `apps/admin`, `packages/*`) and root `package.json` with scripts `test`, `lint`, `dev:infra` (`docker compose up -d`). Run `corepack enable && pnpm -v` → prints a version.
- [ ] **Step 3:** Write `docker-compose.yml`: `mongo` (image `mongo:7`, `--replSet rs0`, healthcheck runs `rs.initiate` idempotently), `redis:7`, `minio` with persistent volumes. `.env.example` lists every env name above with placeholder values.
- [ ] **Step 4:** Run `docker compose up -d`, then `docker compose exec mongo mongosh --eval "rs.status().ok"` → `1`; `docker compose exec redis redis-cli ping` → `PONG`.
- [ ] **Step 5:** Commit `chore: workspace and infra`.

### Task 2: API skeleton with validated config and health endpoint

**Files:**
- Create: `apps/api/` (Nest app), `src/config/env.ts`, `src/health/health.controller.ts`, `src/health/health.service.ts`
- Test: `apps/api/test/env.spec.ts`, `apps/api/test/health.e2e-spec.ts`

**Interfaces:**
- Produces: `loadEnv(raw: Record<string,string|undefined>): Env` (throws `Error` whose message contains the offending variable name); `HealthService.check(): Promise<{status:'ok'|'degraded'; mongo:boolean; redis:boolean}>`; `GET /health` → 200 when both true else 503; Swagger JSON at `/openapi.json`.

- [ ] **Step 1:** Scaffold with Nest CLI into `apps/api`, TypeScript strict, Jest.
- [ ] **Step 2:** Write `env.spec.ts`: `loadEnv({})` throws message containing `MONGO_URI`; a complete env returns typed `Env` (zod schema).
- [ ] **Step 3:** Write `health.e2e-spec.ts`: with a stubbed `HealthService` returning mongo=false, `GET /health` → 503 and body `status:'degraded'`; with both true → 200 `status:'ok'`.
- [ ] **Step 4:** Run both tests → FAIL. Implement `loadEnv`, `HealthService` (Mongoose `connection.db.admin().ping()`, ioredis `ping`, each wrapped so a failure yields `false`, never throws), controller, `main.ts` (enables `app.enableShutdownHooks()`, serves `/openapi.json`).
- [ ] **Step 5:** Run `pnpm --filter api test && pnpm --filter api test:e2e` → PASS. With infra up, `pnpm --filter api start` and `curl localhost:3000/health` → `{"status":"ok",...}`; stop Mongo and repeat → HTTP 503, API still running.
- [ ] **Step 6:** Commit `feat(api): skeleton, env validation, health`.

### Task 3: Contract package and generated TS client

**Files:**
- Create: `packages/contract/package.json`, `scripts/generate.mjs`, generated `src/`
- Test: `packages/contract/test/client.spec.ts`

**Interfaces:**
- Consumes: `/openapi.json` from Task 2.
- Produces: `@sakko/contract` exporting a typed client including `health.getHealth()` (generator: `openapi-typescript` + `openapi-fetch`); script `pnpm contract:generate`.

- [ ] **Step 1:** Write `client.spec.ts`: client built with a mocked `fetch` returning `{status:'ok',mongo:true,redis:true}` yields typed data with `status === 'ok'`.
- [ ] **Step 2:** Run → FAIL. Implement `generate.mjs` (boots API's `getOpenApiDocument()` to `openapi.json`, runs generator) and the client wrapper.
- [ ] **Step 3:** `pnpm contract:generate && pnpm --filter @sakko/contract test` → PASS; `git diff --exit-code packages/contract` after regenerate shows no drift.
- [ ] **Step 4:** Commit `feat(contract): openapi client generation`.

### Task 4: Persian utilities (TypeScript) and admin shell

**Files:**
- Create: `apps/admin/` (Vite react-ts), `src/lib/persian.ts`, `src/App.tsx`, `index.html`, `src/styles/tokens.css`
- Test: `apps/admin/src/lib/persian.test.ts`, `apps/admin/src/App.test.tsx`

**Interfaces:**
- Produces: `toPersianDigits(input: string): string`; `formatToman(amountToman: number): string`; `toJalali(date: Date): string` (`YYYY/MM/DD`, Persian digits); `<App />` rendering a shell with sidebar placeholder and a live API-health badge using `@sakko/contract`.

- [ ] **Step 1:** Write tests: `toPersianDigits("1234") === "۱۲۳۴"`; `toPersianDigits("order #12 ۳۴") === "order #۱۲ ۳۴"`; `formatToman(100000) === "۱۰۰٬۰۰۰ تومان"`; `formatToman(0) === "۰ تومان"`; `toJalali(new Date("2025-03-21T12:00:00Z")) === "۱۴۰۴/۰۱/۰۱"`; `App` test: `document.documentElement.dir === "rtl"` and `lang === "fa"` right after render, and the badge shows `ok` when health mock returns ok and an error state (not blank) when the request rejects.
- [ ] **Step 2:** Run `pnpm --filter admin test` → FAIL.
- [ ] **Step 3:** Implement utilities (Intl `fa-IR-u-ca-persian`; `formatToman` rejects non-integers by throwing `RangeError`). Set `<html lang="fa" dir="rtl">` statically in `index.html` (no flash). Install Tailwind (v4 Vite plugin), run `shadcn init` (RTL-friendly, logical properties `ms/me/ps/pe` only), bundle Vazirmatn via `@fontsource/vazirmatn`.
- [ ] **Step 4:** `pnpm --filter admin test && pnpm --filter admin build` → PASS, build succeeds.
- [ ] **Step 5:** Commit `feat(admin): RTL shell, persian utils`.

### Task 5: Flutter app shell

**Files:**
- Create: `apps/mobile/` (`C:\flutter-sdk\bin\flutter create --org ir.sakuu --project-name sakko apps/mobile`), `lib/core/{persian.dart,jalali.dart,app_theme.dart,version_gate.dart}`, `lib/app.dart`, bundled `assets/fonts/Vazirmatn-*.ttf`
- Test: `apps/mobile/test/{persian_test.dart,jalali_test.dart,version_gate_test.dart,app_test.dart}`

**Interfaces:**
- Produces: `String toPersianDigits(String)`; `String formatToman(int)`; `String toJalali(DateTime)`; `bool isSupported(String current, String minSupported)` (semver compare); `VersionGate({required Future<String> Function() fetchMinVersion, required String current, required Widget child})` showing a blocking `UpdateRequiredScreen` when unsupported; `SakkoApp` with `Locale('fa','IR')`, `Directionality.rtl`, Riverpod `ProviderScope`, go_router.

- [ ] **Step 1:** Write Dart tests mirroring Task 4's exact expectations (digits, toman, Jalali `۱۴۰۴/۰۱/۰۱` for 2025-03-21), plus `isSupported("1.0.0","1.0.0") == true`, `isSupported("0.9.9","1.0.0") == false`, `isSupported("1.10.0","1.9.0") == true`; widget test: `VersionGate` with min `2.0.0` and current `1.0.0` shows text `به‌روزرسانی لازم است` and not the child; `SakkoApp` has `Directionality` with `TextDirection.rtl`.
- [ ] **Step 2:** `cd apps/mobile && C:\flutter-sdk\bin\flutter test` → FAIL.
- [ ] **Step 3:** Implement (use `shamsi_date` for Jalali; if its output differs from the tests, fix code not tests). Run `flutter doctor` and record gaps in the phase report (do not install Android Studio here).
- [ ] **Step 4:** `flutter test` → PASS; `flutter analyze` → no issues.
- [ ] **Step 5:** Commit `feat(mobile): RTL shell, persian utils, version gate`.

### Task 6: Claude workspace (CLAUDE.md, agents, skills)

**Files:**
- Create: `CLAUDE.md`, six agent files, four skill folders (paths in File Structure)

**Interfaces:**
- Produces: agent names `api-architect`, `flutter-dev`, `admin-ui-dev`, `security-reviewer`, `qa-tester`, `finance-auditor`; skill names `sakko-module`, `sakko-rtl-ui`, `sakko-money`, `sakko-phase-report`, each with a `description` that states when to trigger.

- [ ] **Step 1:** Write root `CLAUDE.md` (<120 lines): stack and folder map, commands (`pnpm test`, `pnpm contract:generate`, `docker compose up -d`, Flutter path), the non-negotiables copied from `docs/CLAUDE.md` §2, "before a module read the matching `docs/NN-*.md`", phase order, report format from `docs/CLAUDE.md` final directive.
- [ ] **Step 2:** Write agents with focused system prompts and tool restrictions (security-reviewer and finance-auditor read-only). Write skills via `skill-creator:skill-creator`; `sakko-money` must state: integer toman, ledger append-only, idempotency keys, 50/15/35 default split from `docs/01`.
- [ ] **Step 3:** Verify: each file has valid frontmatter (`name`, `description`); start Claude Code in `C:\Sakko` and confirm `/agents` lists the six and the skills list includes the four.
- [ ] **Step 4:** Commit `chore(claude): CLAUDE.md, agents, skills`.

### Task 7: Design import → shared tokens

**Files:**
- Create: `design/tokens.json`, `apps/admin/src/styles/tokens.css` (generated), `apps/mobile/lib/core/app_theme.dart` (token constants)
- Test: `apps/admin/src/styles/tokens.test.ts`

**Interfaces:**
- Consumes: Claude Design project `https://claude.ai/artifact/VAxaetwXBBM9Tq7ASFrn6W` via claude_design MCP (**requires the user to have completed `/design-login`**; if the MCP is unavailable, stop this task and report — do not invent tokens).
- Produces: `design/tokens.json` with keys `color.*`, `radius.*`, `font.family`, `spacing.*`; script `pnpm tokens:build` writes CSS variables for admin and Dart constants for mobile.

- [ ] **Step 1:** Import the design with the MCP (fall back to `Artifact read` with `scope: "files"` retry); save screens/tokens summary under `design/reference/`. Extract tokens to `design/tokens.json`.
- [ ] **Step 2:** Write `tokens.test.ts`: every key in `tokens.json` appears as a CSS variable in generated `tokens.css`, and every color meets 4.5:1 contrast against its declared background pair.
- [ ] **Step 3:** Implement `tokens:build`; wire Tailwind theme to the CSS variables; run `pnpm --filter admin test` → PASS and `flutter test` → PASS.
- [ ] **Step 4:** Commit `feat(design): import tokens from Claude Design`.

### Task 8: CI and Phase 0 report

**Files:**
- Create: `.github/workflows/ci.yml`, `docs/reports/phase0.md`

- [ ] **Step 1:** CI jobs: `api` (Mongo replica set + Redis services; lint, unit, e2e), `admin` (test, build), `mobile` (flutter analyze, test), `contract` (regenerate and fail on diff).
- [ ] **Step 2:** Run the full local equivalent: `pnpm test`, `pnpm --filter admin build`, `cd apps/mobile && flutter test && flutter analyze` → all green.
- [ ] **Step 3:** Write `docs/reports/phase0.md` in the required format (completed features, changed files, DB changes (none), tests run + results, remaining problems incl. `flutter doctor` gaps, Phase 1 dependencies: Zibal/Kavenegar sandbox keys).
- [ ] **Step 4:** Commit `docs: phase 0 report`. Stop; Phase 1 does not start until the user confirms Phase 0.
