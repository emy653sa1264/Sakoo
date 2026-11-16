# Phase 3 — Public site, auth and registration UI (boards 02, 03)

Branch `p3-public-auth`, built on `p2-web`. Web only (`apps/web`); no api/shared changes.

## Endpoints used (all exist)

| Method | Path | Auth | Used by |
| --- | --- | --- | --- |
| POST | /auth/login | public | login (password) |
| POST | /auth/otp/request `{mobile, purpose: login\|signup}` | public | login OTP, signup |
| POST | /auth/otp/verify | public | login OTP → tokens; signup → `{signupToken}` |
| POST | /auth/register `{signupToken, password}` | public | signup → tokens |
| GET | /reference/provinces, /reference/provinces/:id/cities, /reference/disciplines | public | wizard selects |
| POST | /files?kind=photo\|document | user | FileDrop uploads |
| GET | /coaches/search?q&disciplineId&provinceId&cityId | user | student «مربی خود را پیدا کنید» |
| POST | /registrations | user | wizard submit |
| GET | /registrations/mine | user | status page, fix page |
| PATCH | /registrations/:id | user | correction resubmit |

## Routes

- `/` landing (PublicLayout) — all board-02 sections, static preview content.
- `/login` (RedirectIfAuthed, AuthShell) — password tab + OTP tab.
- `/register` (AuthShell) — anonymous: account creation (mobile → OTP → password); signed in: 4-step wizard
  (`?role=` preselects a role).
- `/register/status` (RequireAuth) — my applications, tracking code, timeline.
- `/register/fix/:id` (RequireAuth) — correction flow: only rejected items are editable.

## Tasks (TDD each)

1. `lib/registration.ts` — role/step config, per-step validation from shared zod schemas with Persian
   messages, payload builder, draft storage; `lib/queries.ts` — reference + registration hooks.
   Tests: step lists per role, validation messages, payload shape.
2. `AuthShell` + `LoginPage` (password / OTP with resend countdown). Tests: validation, login call,
   OTP request + verify, server error shown.
3. `SignupFlow` (mobile → code → password). Tests: full flow, MOBILE_TAKEN.
4. `RegisterPage` wizard: RoleStep, InfoStep, DocsStep, CoachStep, ReviewStep. Tests: per-role required
   fields block «ادامه», coach discipline max 3, docs gate, coach search/select, submit payload + navigate,
   server error.
5. `RegistrationStatusPage`. Tests: pending timeline + tracking code, correction CTA, approved CTA, empty.
6. `RegistrationFixPage`. Tests: only rejected items editable, PATCH body contains only changed fields.
7. `LandingPage`. Tests: sections + CTAs link to /register and /professional-clubs.
8. Router wiring; Playwright visual check at 1440 / 390 with mocked API.
