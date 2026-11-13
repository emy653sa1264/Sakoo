# Phase 0 report: Foundation (پایه پروژه)

Plan: `docs/superpowers/plans/2026-11-13-phase0-foundation.md`. Phase list: `docs/13-development-phases.md`.
Branch: `phase0`. **Phase 1 (Identity) must not start until the user confirms Phase 0.**

## Audit result
Greenfield. Before Phase 0 the repository contained only the Persian product docs (`docs/`, initial commit fb91957). No code, database, schema, customer data or features existed, so nothing could be preserved, migrated or broken.

## Completed features
- Monorepo (pnpm workspace) with `docker-compose.yml` (Mongo single-node replica set, Redis, MinIO) and `.env.example`.
- API (NestJS 11): validated env config, resilient Mongo connect/retry and Redis client (the API boots and serves `/health` while Mongo/Redis are down), `GET /health` (200 and 503 schemas), OpenAPI document served by the API.
- Contract package: typed client generated from the OpenAPI doc (`openapi-typescript` + `openapi-fetch`); regeneration is deterministic.
- Admin (React + Vite + Tailwind): RTL shell (`dir=rtl`, `lang=fa`, Vazirmatn), Persian digits / toman / Jalali helpers, shadcn-style components, health check via the contract client.
- Mobile (Flutter): RTL shell, Persian/Jalali utilities (behaviourally identical to admin), VersionGate widget and update-required screen.
- Design tokens imported from Claude Design into `design/tokens.json`, generating admin CSS variables and Dart constants.
- Claude workspace: root `CLAUDE.md`, 6 agents, 4 skills, `pnpm check:claude`.
- CI workflow (GitHub Actions) with jobs api, admin, contract, tokens, claude, mobile.

## Changed files and modules
- api (`apps/api`): config/env, mongo-connect, redis, health module, `openapi.ts`, main bootstrap; specs in `apps/api/test`.
- contract (`packages/contract`): generate script, `src/generated/schema.d.ts`, `health.getHealth()` client.
- admin (`apps/admin`): app shell, `src/lib/persian.ts`, components, `src/styles/tokens.css` (generated), tests.
- mobile (`apps/mobile`): `lib/core/{persian,jalali}.dart`, version gate, generated token constants, `pubspec.yaml`/`pubspec.lock`, tests.
- design (`design`): `tokens.json`, `build-tokens.mjs`, README.
- claude workspace: `CLAUDE.md`, `.claude/agents/*`, `.claude/skills/*`, `scripts/check-claude-workspace.mjs`.
- ci: `.github/workflows/ci.yml`.
- infra: `docker-compose.yml`, `.env.example`, `.gitignore`.

## Database changes
None. Infrastructure only: Mongo is provisioned as a single-node replica set via docker-compose (needed later for transactions). No collections, indexes or migrations. No backup or rollback needed.

## Tests run
Fresh run on 2026-11-13, Windows 11, from `C:\Sakko`:
- `pnpm test`
- `pnpm --filter api test:e2e` (not included in root `pnpm test`)
- `pnpm --filter admin build`
- `pnpm contract:generate` then `git status --porcelain`
- `pnpm tokens:build` then `git status --porcelain`
- `pnpm check:claude`
- from `apps/mobile`: `C:\flutter-sdk\bin\flutter test --no-pub` and `C:\flutter-sdk\bin\flutter analyze --no-pub` (pub.dev is blocked from this network; no mirror env vars were set in this run).
- CI workflow YAML parsed with PyYAML and every `pnpm` command in it checked against real scripts.

## Results
| Command | Result |
|---|---|
| `pnpm test` (api unit) | 4 suites, 12 tests passed |
| `pnpm test` (contract) | 1 file, 2 tests passed |
| `pnpm test` (admin) | 3 files, 111 tests passed |
| `pnpm --filter api test:e2e` | 2 suites, 3 tests passed |
| `pnpm --filter admin build` | built OK (tsc -b + vite build) |
| `pnpm contract:generate` | OK; `git status --porcelain` empty |
| `pnpm tokens:build` | OK; `git status --porcelain` empty |
| `pnpm check:claude` | `check:claude OK` |
| `flutter test --no-pub` | 18 tests, all passed |
| `flutter analyze --no-pub` | No issues found |

Not verified: **the CI workflow has never been executed.** GitHub Actions cannot run locally; only YAML validity and script-name resolution were checked. Action versions were confirmed to exist as tags (checkout v6, setup-node v6, pnpm/action-setup v5, flutter-action v2), but their behaviour with pnpm 11 and Node 24 is untested until the first run.

## Remaining problems and risks
- `apps/mobile/pubspec.lock` sha256 hashes came from the pub.flutter-io.cn mirror (hosted urls were rewritten to pub.dev). They must be confirmed with `flutter pub get --enforce-lockfile` on a pub.dev-reachable machine. The CI `mobile` job does exactly this and is its first real validation.
- `VersionGate` is implemented and tested but not yet wired into `main.dart`.
- pub.dev and Google storage are blocked from the dev network; Flutter work here needs `--no-pub`.
- Host ports 27017/6379 clash with other local projects; SAKKO uses `MONGO_PORT=27117` / `REDIS_PORT=6479` in a git-ignored `.env` (keep `directConnection=true`). MinIO ports 9000/9001 are not overridable.
- TypeScript 7 in admin vs 5 in api/contract (api pinned to Nest 11 + TS 5). Admin `test` is vitest-only; type errors surface only in `build`.
- `flutter doctor` gaps: Flutter/Dart are not on PATH; Visual Studio (Windows desktop toolchain) is missing. Only `flutter test`/`analyze` were run; no device/emulator run.
- The referee 35,000 / 3 remainder rule (11,667 / 11,667 / 11,666; first referees in assignment order get +1 toman) is a controller-chosen default, not in the docs; the finance owner must confirm before the finance phase.
- Design: no dark mode; some one-off radii/sizes are not tokenized; token count (59) is above the ~25-40 planned.
- Deferred Minor findings:
  - Task 1: minio image unpinned; healthcheck `grep -q 1` should be `grep -qx 1`; `ZIBAL_MERCHANT=zibal` needs a "public sandbox id" comment.
  - Task 2: env.spec asserts only MONGO_URI; jest.config regex backslash; Redis client not quit on shutdown; main.ts bare catch swallows non-ENOENT `loadEnvFile` errors; mongo-connect treats any `close` as permanent; tighten `>=2` assertion in mongo-connect.spec.ts:139.
  - Task 3: contract has no `typecheck` script; package exports TS source (fine for Vite, not plain Node); generate requires `nest build` first.
  - Task 4: `index.css` `@theme inline` self-referential mappings; `createClient` at module scope in App.tsx.
  - Task 5: pubspec description is scaffold default with large scaffold comments; `_supported` late final not re-evaluated if `current` changes; UpdateRequiredScreen RTL relies on app locale.
  - Task 6: check script does not assert section/number presence; frontmatter parser single-line only; qa-tester write tools restricted by prompt convention only; sakko-money:16 uses English paraphrases in quotes attributed to Persian docs (reword as paraphrase); 50/15/35 needles too weak; odd wording about who chose the remainder rule (sakko-money:13, finance-auditor:13).
  - Task 7: `$pairs` lacks success/danger text-on-surface contrast checks; dead `.replace` in build-tokens.mjs Dart id builder; README could list un-tokenized one-offs (26px radius, 13.5px font).

## Dependencies for the next phase (Phase 1: Identity / هویت)
- User confirmation that Phase 0 is accepted. Do not start Phase 1 before that.
- First green CI run, especially the `mobile` job (lockfile validation) and the first execution of the pnpm/Node 24 setup.
- Decisions: OTP length, expiry and rate limits; password login on/off per `docs/03`; admin cookie/session design (HttpOnly cookie); national-ID (کد ملی) validation rules; where document files are stored (MinIO bucket and policy).
- Secrets, via env/secrets only, never in clients or the repo: Zibal merchant id and Kavenegar API key. Not needed until payments/OTP go live; use sandbox first.
- Wire `VersionGate` into `main.dart` when the first API-backed screen lands.
