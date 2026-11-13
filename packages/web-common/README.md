# @sakko/web-common

TS-source package shared by the admin and web apps (both exist; both build their `tokens.css` from `design/tokens.json`) (no build step).

- `persian`, `input-rules`: Persian digits, toman, Jalali (fixed +03:30), national-id/mobile/password rules (vectors in `packages/vectors`).
- `createApiClient`: ONE throwing semantics. `request(method, path, body?, {signal, headers, query})` and `health.getHealth()` throw `ApiError {status, code, message, details?, retryAfterSeconds?}`. The raw openapi-fetch client (which returns `{error}` bodies) is private.
- 401 `TOKEN_EXPIRED` -> one shared `POST /api/auth/refresh`, then a single retry; `onSessionExpired` fires only when refresh answers 401/403. Aborts are rethrown; real network failures become `OFFLINE`. Stream bodies are sent with `duplex: 'half'` and never retried.
- UI (`/ui`): `EmptyState`, `ErrorState`, `Forbidden`. Apps must add `@source "../../../packages/web-common/src";` to their Tailwind CSS.
