---
name: sakko-module
description: Use when adding a new backend domain module to apps/api (e.g. "add the clubs module", "scaffold users endpoints", "new NestJS module"). Scaffolds module, controller, service, DTOs, unit spec and e2e spec following the apps/api/src/health pattern, then regenerates the contract.
---
# Scaffold a SAKKO API module

1. Read the matching `docs/NN-*.md` and `CLAUDE.md`. Audit `apps/api/src` for an existing module covering the domain; extend rather than duplicate.
2. Create `apps/api/src/<name>/` with `<name>.module.ts`, `<name>.controller.ts`, `<name>.service.ts`, `<name>.dto.ts`. Mirror `src/health`: controller has `@ApiTags`, each handler has `@ApiOperation({ operationId })` and `@ApiResponse` with a DTO `type`.
3. Register the module in `apps/api/src/app.module.ts` `imports`. Persisted data goes through `@nestjs/mongoose` schemas inside the module; money fields are integer toman with a `_toman` suffix.
4. Tests first, in `apps/api/test/`:
   - `<name>.spec.ts` (jest unit; service logic with mocked deps).
   - `<name>.e2e-spec.ts` (supertest; build a `Test.createTestingModule` with the controller and mocked providers, then call `configureApp(app, loadEnv({...}))` from `src/configure-app` BEFORE `app.init()`, as `health.e2e-spec.ts` does, so the `/api` prefix, validation pipe and error format match production; request paths start with `/api`; also assert the route appears (as `/api/...`) in `createOpenApiDocument()` from `src/openapi`).
   Run `pnpm --filter api test` and `pnpm --filter api test:e2e`; show RED then GREEN.
5. Permissions are enforced in the backend (guards), never trusted from the client.
6. Run `pnpm contract:generate` and `pnpm --filter @sakko/contract test`; commit the regenerated contract with the module.
7. If this closes a phase, report with the `sakko-phase-report` skill.
