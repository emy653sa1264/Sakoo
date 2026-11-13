# Phase 0 report: Foundation (پایه پروژه)

Plan: `docs/superpowers/plans/2026-11-13-phase0-foundation.md`. Phase list: `docs/13-development-phases.md`.
Branch: `phase0`. **Phase 1 (Identity) must not start until the user confirms Phase 0.**

## Audit result
Greenfield. Before Phase 0 the repository contained only the Persian product docs (`docs/`, initial commit fb91957). No code, database, schema, customer data or features existed, so nothing could be preserved, migrated or broken.

## Completed capabilities
- Monorepo (pnpm workspace) with `docker-compose.yml` (Mongo single-node replica set, Redis, MinIO) and `.env.example`.
- API (NestJS 11): validated env config, resilient Mongo connect/retry and Redis client (the API boots and serves `/health` while Mongo/Redis are down), `GET /health` (200 and 503 schemas), OpenAPI document served by the API.
- Contract package: typed client generated from the OpenAPI doc (`openapi-typescript` + `openapi-fetch`); regeneration is deterministic.
- Admin (React + Vite + Tailwind): RTL shell (`dir=rtl`, `lang=fa`, Vazirmatn), Persian digits / toman / Jalali helpers, shadcn-style components, health check via the contract client.
- Mobile (Flutter): RTL shell, Persian/Jalali utilities (parity with admin through shared test vectors and a fixed +03:30 Tehran offset; see Final review findings), VersionGate widget and update-required screen.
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
| `pnpm test` (admin) | 3 files, 119 tests passed |
| `pnpm --filter api test:e2e` | 2 suites, 3 tests passed |
| `pnpm --filter admin build` | built OK (tsc -b + vite build) |
| `pnpm contract:generate` | OK; `git status --porcelain` empty |
| `pnpm tokens:build` | OK; `git status --porcelain` empty |
| `pnpm check:claude` | `check:claude OK` |
| `flutter test --no-pub` | 22 tests, all passed |
| `flutter analyze --no-pub` | No issues found |

Not verified: **the CI workflow has never been executed.** GitHub Actions cannot run locally; only YAML validity and script-name resolution were checked. Action tags were verified to exist via `git ls-remote` on 2026-11-13 (checkout v6, setup-node v6, pnpm/action-setup v5, flutter-action v2), but their behaviour with pnpm 11 and Node 24 is untested until the first run.

## Remaining problems and risks
- `apps/mobile/pubspec.lock` sha256 hashes came from the pub.flutter-io.cn mirror (hosted urls were rewritten to pub.dev). They must be confirmed with `flutter pub get --enforce-lockfile` on a pub.dev-reachable machine. The CI `mobile` job does exactly this and is its first real validation.
- `VersionGate` is implemented and tested but not yet wired into `main.dart`.
- pub.dev and Google storage are blocked from the dev network; Flutter work here needs `--no-pub`.
- Host ports 27017/6379 clash with other local projects; SAKKO uses `MONGO_PORT=27117` / `REDIS_PORT=6479` in a git-ignored `.env` (keep `directConnection=true`). MinIO ports are overridable with `MINIO_PORT` / `MINIO_CONSOLE_PORT`; all published ports now bind to 127.0.0.1.
- MinIO image availability is UNVERIFIED. `docker-compose.yml` pins `minio/minio:RELEASE.2025-09-07T16-13-09Z`, a tag read from a locally cached image's labels. From this network, Docker Hub returned 404 for the whole `minio/minio` repository (including `latest`) and quay.io requires authentication, so neither the tag nor the repository could be verified. A fresh machine or CI runner may be unable to `docker compose pull` MinIO. Phase 1 document storage depends on it. At the start of Phase 1, confirm the image source (or choose a maintained S3-compatible alternative or a source build) before any storage work.
- TypeScript 7 in admin vs 5 in api/contract (api pinned to Nest 11 + TS 5). Admin `test` is vitest-only; type errors surface only in `build`.
- `flutter doctor` gaps: Flutter/Dart are not on PATH; Visual Studio (Windows desktop toolchain) is missing. Only `flutter test`/`analyze` were run; no device/emulator run.
- The referee 35,000 / 3 remainder rule (11,667 / 11,667 / 11,666; first referees in assignment order get +1 toman) is a controller-chosen default, not in the docs; the finance owner must confirm before the finance phase.
- Design: no dark mode; some one-off radii/sizes are not tokenized; token count (59) is above the ~25-40 planned.
- Deferred Minor findings:
  - Task 1: (minio pin and `grep -qx 1` fixed in the final review wave); `ZIBAL_MERCHANT=zibal` needs a "public sandbox id" comment.
  - Task 2: env.spec asserts only MONGO_URI; jest.config regex backslash; main.ts bare catch swallows non-ENOENT `loadEnvFile` errors; mongo-connect treats any `close` as permanent; tighten `>=2` assertion in mongo-connect.spec.ts:139.
  - Task 3: (contract `typecheck` script added in the final review wave); package exports TS source (fine for Vite, not plain Node); generate requires `nest build` first.
  - Task 4: `index.css` `@theme inline` self-referential mappings; `createClient` at module scope in App.tsx.
  - Task 5: pubspec description is scaffold default with large scaffold comments; `_supported` late final not re-evaluated if `current` changes; UpdateRequiredScreen RTL relies on app locale.
  - Task 5: version_gate tests were not cleanly RED originally (mitigated afterwards by a mutation RED run); `VersionGate` is not wired into `main.dart`.
  - Task 6: check script does not assert section/number presence; frontmatter parser single-line only; qa-tester write tools restricted by prompt convention only; sakko-money:16 uses English paraphrases in quotes attributed to Persian docs (reword as paraphrase); 50/15/35 needles too weak; odd wording about who chose the remainder rule (sakko-money:13, finance-auditor:13).
  - Task 7: `$pairs` lacks success/danger text-on-surface contrast checks; dead `.replace` in build-tokens.mjs Dart id builder; README could list un-tokenized one-offs (26px radius, 13.5px font).

## Dependencies for the next phase (Phase 1: Identity / هویت)
- User confirmation that Phase 0 is accepted. Do not start Phase 1 before that.
- First green CI run, especially the `mobile` job (lockfile validation) and the first execution of the pnpm/Node 24 setup.
- Decisions: OTP length, expiry and rate limits; password login on/off per `docs/03`; admin cookie/session design (HttpOnly cookie); national-ID (کد ملی) validation rules; where document files are stored (MinIO bucket and policy); confirm the MinIO image source or pick an alternative before building document storage (see the unverified-image risk above).
- Secrets, via env/secrets only, never in clients or the repo: Zibal merchant id and Kavenegar API key. Not needed until payments/OTP go live; use sandbox first.
- Wire `VersionGate` into `main.dart` when the first API-backed screen lands.

## Plan Review Focus #5 (blocking update screen)
Verified at widget level only: `VersionGate` and the update-required screen are tested with a fake version source. There is no server endpoint that publishes the minimum supported version, and `VersionGate` is not wired into `main.dart`. End-to-end behaviour is NOT verified; it is a Phase 1 follow-up.

## Final review findings and rulings
The final whole-branch review (base fb91957, head c7c46b8) found 0 Critical, 6 Important and 12 Minor issues; verdict "approve with fixes".

Important findings and what was done:
1. `formatToman(-0)` threw in admin but printed zero in mobile. Fixed: both normalise -0 to 0; both throw RangeError beyond the safe-integer limit (2^53-1); shared vectors added (-0, -1500, max safe integer, 2^53, 1e21).
2. Tehran time drift (admin followed tzdata, mobile used a fixed offset). Fixed: both use a FIXED +03:30 offset (admin shifts the instant by 3.5h and formats in UTC). Iran abolished DST in 2022; pre-2022 summer instants deliberately show the non-DST day in both clients. Shared vectors added in both suites, including the 2021-06-01T19:45:00Z summer case. Revisit if legacy pre-2022 data is imported or DST returns.
3. Infra ports on 0.0.0.0 and floating MinIO image. Fixed: all ports bind to 127.0.0.1 with `MONGO_PORT`, `REDIS_PORT`, `MINIO_PORT`, `MINIO_CONSOLE_PORT`; MinIO pinned to `RELEASE.2025-09-07T16-13-09Z`; Mongo healthcheck uses `grep -qx 1`. Caveat: this tag is what the local image reports, but Docker Hub `minio/minio` and quay.io could not be queried successfully from this network (404 / authentication required), so a fresh machine may be unable to pull it; see the "MinIO image availability is UNVERIFIED" risk above and choose a maintained image or a source build before deployment. Default MinIO credentials remain dev-only.
4. Mongo options duplicated between `forRoot` and the retry path. Fixed: one `mongoOptions` const.
5. API/admin topology vs HttpOnly cookies. DECISION (not implemented in Phase 0): same-origin, API under `/api`; see the platform spec "Decisions after Phase 0 review". `.env.example` no longer suggests a cross-origin API URL.
6. `env` read at module scope and global pipes/cookie parser only in `main.ts`. NOT fixed in Phase 0; mandatory Phase 1 task 0.

Minor findings folded in: root `packageManager` pnpm@11.17.0 and `engines.node >=24`; Nest `deleteOutDir`; `typecheck` scripts (contract, admin) wired into CI; CI `git status --porcelain` checks for generated files; CLAUDE.md quick start (`cp .env.example .env`, port overrides) and honest test/lint description (`pnpm lint` removed, no linter exists; `pnpm test` = api/contract/admin unit tests, `pnpm test:all` adds API e2e, Flutter via `flutter test`); this report corrected (stale Redis item, Focus #5, headings).

Phase 1 task 0 (before auth lands): injectable ENV (token or ConfigModule from `loadEnv`); shared `configureApp(app)` for `main.ts` and e2e (ValidationPipe, cookie-parser, trust proxy for per-IP OTP limits); `setGlobalPrefix('api')` with Vite proxy without rewrite and regenerated contract; update the `sakko-module` skill.

Deferred to Phase 1 and later: JWT secret strength rules; helmet and gating `/openapi.json`; negative-sign RTL convention; Arabic-Indic to Latin input normalisation for OTP/national ID; `isSupported` tolerance for `+build` suffixes; separate Redis connection options for BullMQ; wire `VersionGate` inside `MaterialApp` so it has Directionality; pin the Flutter version and action SHAs after the first green CI run (flutter channel is still floating `stable`).
