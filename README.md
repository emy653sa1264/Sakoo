# SEKO (سِکو)

Sports management & achievement platform — installable PWA (no app stores).

- Design spec: `docs/superpowers/specs/2026-11-16-seko-platform-design.md`
- UX/UI reference: `UXUI Images/`

## Structure

```
apps/api         NestJS 12 (ESM) + MongoDB + Redis — REST API under /api/v1
packages/shared  zod schemas, enums, Persian normalization (used by api and web)
docker-compose.yml  MongoDB 8 + Redis 7 (bound to 127.0.0.1)
```

## Run locally

Prerequisites: Node 24+, pnpm 11+, Docker Desktop (running).

```bash
docker compose up -d                      # MongoDB + Redis
pnpm install
cp .env.example apps/api/.env             # dev defaults
pnpm --filter @seko/shared build
pnpm --filter api seed                    # builds api and loads sample data (idempotent)
pnpm --filter api dev                     # API on http://localhost:3000/api/v1
```

Sample accounts (password `Seko@1234`, dev only):

| Mobile | Who |
|---|---|
| 09120000000 | Super Admin |
| 09120000001 | Coach علی رضایی (coach code 4218) |
| 09120000011–15 | Students of coach 4218 |
| 09120000021–25 | Pending applications (club manager, legal entity, coach, parent, student) |

**SMS codes in development:** the mock SMS provider prints each code in the API log and stores it in
Redis under `dev:last-otp:<mobile>`. Real Kavenegar integration replaces `MockSmsProvider`
(`apps/api/src/sms/sms.provider.ts`); Zibal payments arrive in a later phase behind the same adapter pattern.

## Tests

```bash
pnpm test                                 # all packages
pnpm --filter api test                    # typecheck + e2e tests (needs docker services)
pnpm --filter @seko/shared test
```

API tests use database `seko_test` and Redis DB 15, wiped between tests.

## Production notes

- Set strong `JWT_*` secrets and `SUPER_ADMIN_PASSWORD`; never ship `.env.example` values.
- Enable authentication on MongoDB and Redis (`MONGO_INITDB_ROOT_*`, `requirepass`) and put credentials in `MONGO_URI` / `REDIS_URL`.
- `MockSmsProvider` refuses to run when `NODE_ENV=production`.
