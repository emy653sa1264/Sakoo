# Phase 9 — Competitions (shared + API) Implementation Plan

> For agentic workers: use superpowers:executing-plans; steps use checkbox syntax. The web UI is a separate later phase.

**Goal:** Replace the «به‌زودی» placeholder with a real competitions backend: organizers create and publish competitions (admin approval), students (or a linked parent) register and pay, the system categorizes athletes and generates brackets, referees enter results, standings are computed, and every paid athlete gets a digital card with a public verify endpoint.

**Spec inputs:** `docs/superpowers/specs/competition-engine-input.md` (engine JSON), designs `docs/design/training-spaces/07..09, 12`, decisions in `docs/superpowers/decisions-phase5.md` (Phase 9 section).

**Stack:** pnpm monorepo, `packages/shared` (zod + pure engine, built to dist), `apps/api` NestJS ESM + Mongoose (standalone Mongo: NO transactions, only atomic single-document updates and unique indexes) + Vitest e2e.

## Global constraints
- Additions only; Persian user messages, English error codes; existing suites stay green. Do not touch `apps/web`.
- Status flow: `draft → pending_approval → registration_open (published) → registration_closed → brackets_generated → in_progress → finished`; also `rejected`, `cancelled`.
- Capacity is enforced by one atomic `findOneAndUpdate` with `registeredCount < capacity`; double registration by a partial unique index `{competitionId, athleteId}` on `active: true`.
- Money: wallet or gateway (`competition_registration` payment purpose), unpaid holds expire (settings `spaces.holdMinutes`), refund before the deadline, commission via the Phase 5 rules into a new `competition_earnings` ledger (`kind: 'competition_fee'`).

## Tasks

### Task 1 — shared engine (pure, unit-tested)
Files: `packages/shared/src/competition.ts`, `competition-engine.ts`, `competition-bracket.ts` (+ `.test.ts`), exports in `index.ts`; new `WalletEntryKind` values (`competition_fee`, `competition_refund`, `competition_earning`), `PaymentPurpose.CompetitionRegistration`, new `NotificationType`s.
- Produces: zod schemas (`CompetitionInput`, `CompetitionPatch`, `RegisterInput`, `WeighInInput`, `MatchResultInput`, ...), enums, DTO types.
- Engine: `ageOn`, `assignAgeGroup`, `validateWeightClasses` (no overlap; open-ended), `assignWeightClass` (fixed / range / dynamic / open; never "nearest"), `categorize`.
- Brackets: `generateSingleElimination` (next power of two, byes to top seeds, club separation, deterministic), `generateRoundRobin` (circle method, odd counts), `generateBracket` (auto), `computeStandings` (configurable tie-breakers), `eliminationPlacements`.
- Tests: 1, 2, 3, 5, 8, 13 athletes; bye counts; no duplicate pairings; club separation; tie-breakers; weight-class edge cases.

### Task 2 — schemas, module, organizer CRUD and approval
`apps/api/src/competitions/*`: schemas for `competitions`, `competition_categories`, `competition_registrations`, `competition_brackets`, `competition_matches`, `athlete_cards`, `competition_earnings`; organizer, admin and public controllers; audit; permission tests (other roles 403, other owner 404).

### Task 3 — registration, payment, capacity, refund
Eligibility (age, gender, weight window, deadline, capacity), wallet and gateway payment, hold expiry job, cancel/refund before the deadline, earnings ledger, automatic categorization and card issue on payment. Tests: parallel registrations never exceed capacity, double registration, payment failure leaves nothing, deadline, ineligible age/weight, refund.

### Task 4 — weigh-in, brackets, referees, results, standings, cards
Weigh-in re-categorization, preview/generate/regenerate (locked after start, never over completed matches, versions kept), per-competition referees, result submit/confirm/correct with exactly-once advancement, final standings, athlete card verify (rate limited). Tests per spec list.

### Task 5 — verification and docs
`pnpm -r build`, shared tests, full API suite with `TEST_MONGO_DB=seko_p9 TEST_REDIS_DB=10`; rulings appended to `decisions-phase5.md`; HANDOFF section.

## Routes (summary; the API contract section below has shapes)
Public: `GET /competitions`, `GET /competitions/:id`, `GET /competitions/:id/brackets`, `GET /competitions/:id/standings`, `GET /public/competition-cards/:code`.
Athlete/parent: `POST /competitions/:id/register`, `GET /competitions/registrations/mine`, `POST /competitions/registrations/:rid/pay|cancel`, `GET /competitions/cards/mine`, `GET /competitions/my-schedule`.
Organizer (club_manager, coach, super_admin): `/competitions/manage/...`. Referee: `/competitions/refereeing`, `/competitions/matches/:mid/{result,confirm,correct}`. Admin: `/admin/competitions/...`.

---

## API contract

All routes are under `/api/v1`, JSON, bearer auth unless marked Public. Errors are `{ statusCode, code, message }` (Persian message). Types live in `@seko/shared` (`packages/shared/src/competition*.ts`); request bodies are the zod schemas named below (unknown fields give 400 `VALIDATION_ERROR`). Dates: `eventDate` and birth dates are Gregorian `YYYY-MM-DD` (Tehran day); `registrationDeadline` and all `...At` fields are ISO instants. Money is whole Toman. Weights are kg (max two decimals). Pages are `{ items, total, page, pageSize }`.

Roles: **organizer** = approved `club_manager` or `coach` (a super admin may also use `manage` routes, acting on any competition); **athlete** = approved `student` or `parent`; **referee** = any signed-in user assigned to that competition (per-competition, no global role). Touching another organizer's competition gives 404 `COMPETITION_NOT_FOUND`; a wrong role gives 403 `FORBIDDEN`.

### Statuses
Competition: `draft`, `pending_approval`, `rejected`, `registration_open`, `registration_closed`, `brackets_generated`, `in_progress`, `finished`, `cancelled` (labels: `CompetitionStatusLabels`). Registration: `pending_payment` (held), `registered`, `cancelled`, `expired`; payment `unpaid | paid | refunded`. Match: `pending` (waiting for earlier winners), `ready`, `submitted` (referee entered), `confirmed` (official; advances the winner), `bye`.

### Public (no auth)
| Route | Response |
|---|---|
| `GET /competitions?q&sportId&cityId&status&open=true&page&pageSize` (`CompetitionListQuery`) | page of `CompetitionCardDto` (public statuses only; sorted by event date) |
| `GET /competitions/:id` | `CompetitionDto` (no owner fields); 404 if not public |
| `GET /competitions/:id/brackets` | `BracketDto[]` active brackets; scores and winners of non-bye matches are hidden until `resultsPublished` |
| `GET /competitions/:id/standings` | `FinalStandingDto[]` (empty until results are published) |
| `GET /public/competition-cards/:code` | `CardVerifyDto` `{ valid, name?, competition?, result? }`; unknown code gives `{ valid: false }` (200). Rate limit 30/min per IP, 429 `TOO_MANY_REQUESTS` |

### Athlete / parent (roles `student`, `parent`)
| Route | Body | Response |
|---|---|---|
| `POST /competitions/:id/register` | `RegisterInput` `{ athleteId?, birthDate, gender, declaredWeight, skillLevel?, clubName?, payWith }` | 201 `RegisterResultDto` `{ registration, redirectUrl? }`. A student registers themself (`athleteId` omitted or own). A parent sets `athleteId` to a linked child (404 otherwise) and pays. `payWith: 'wallet'` pays at once (status `registered`, card issued); `'gateway'` returns `redirectUrl` and keeps a hold until `holdExpiresAt`. Errors: 409 `ALREADY_REGISTERED`, `COMPETITION_FULL`, `REGISTRATION_CLOSED`; 422 `GENDER_INELIGIBLE` / `AGE_INELIGIBLE` / `WEIGHT_INELIGIBLE`; a failed wallet payment (insufficient funds) leaves no registration |
| `GET /competitions/registrations/mine` | - | `RegistrationDto[]` (own, and those paid by me for a child) |
| `POST /competitions/registrations/:rid/pay` | `{ payWith }` | `RegisterResultDto` (resume a held registration; 409 `HOLD_EXPIRED` / `REGISTRATION_NOT_PAYABLE`) |
| `POST /competitions/registrations/:rid/cancel` | - | `RegistrationDto`; before the deadline and before bracket generation: full refund to the payer's wallet; else 409 `REGISTRATION_NOT_CANCELLABLE` |
| `GET /competitions/cards/mine` | - | `AthleteCardDto[]` (own and children's) |
| `GET /competitions/my-schedule` | - | `CompetitionMatchDto[]` = `MatchDto & { competitionId, competitionTitle, categoryLabel }` of my matches |

### Referee (assigned user, organizer or super admin)
| Route | Body | Response |
|---|---|---|
| `GET /competitions/refereeing` | - | `CompetitionMatchDto[]` playable matches of competitions I referee |
| `POST /competitions/matches/:mid/result` | `MatchResultInput` `{ scoreOne, scoreTwo, technicalOne?, technicalTwo?, winner: 'one' or 'two' or 'draw' }` | `MatchDto` status `submitted` (re-submittable until confirmed). `draw` only in round-robin matches when `rules.allowDraw` |
| `POST /competitions/matches/:mid/confirm` | - | `MatchDto` status `confirmed`; exactly once: advances the winner, updates standings, finishes the competition when every match is done |
| `POST /competitions/matches/:mid/correct` | `MatchCorrectionInput` (result + `reason`) | `MatchDto` (organizer or super admin only; 409 `CORRECTION_BLOCKED` when the winner already played the next round; audited) |

### Organizer (`club_manager`, `coach`, `super_admin`) - prefix `/competitions/manage`
| Route | Body | Response |
|---|---|---|
| `POST /` | `CompetitionInput` | 201 `CompetitionDto` (draft) |
| `GET /?status&page&pageSize` | - | page of `CompetitionDto` (own; super admin: all) |
| `GET /:id` | - | `CompetitionDto` with owner fields |
| `PATCH /:id` | `CompetitionPatch` | `CompetitionDto`. Draft/rejected: anything. Registration open: only `description`, `posterFileId`, `venue`, `address`, `capacity` (not below the registered count) and `rules.autoPublishResults`/`autoGenerateBrackets`/`tieBreakers`; otherwise 409 `COMPETITION_LOCKED` |
| `POST /:id/submit` | - | draft or rejected to `pending_approval` |
| `POST /:id/close-registration` | - | `registration_open` to `registration_closed` |
| `POST /:id/start` | - | `brackets_generated` to `in_progress` (locks brackets) |
| `POST /:id/finish` | - | to `finished` when all matches are confirmed (409 `MATCHES_PENDING`) |
| `POST /:id/publish-results` | - | sets `resultsPublished` |
| `POST /:id/cancel` | `{ reason }` | `CompetitionDto`; refunds every paid registration |
| `GET /:id/registrations?status&page&pageSize` | - | page of `RegistrationDto` |
| `POST /:id/registrations/:rid/weigh-in` | `WeighInInput` `{ actualWeight }` | `RegistrationDto`; re-categorizes (or marks `ineligible`); flags affected brackets `stale` |
| `PATCH /:id/registrations/:rid` | `AthleteCorrectionInput` (+ `reason`) | `RegistrationDto`; audited; re-categorizes |
| `POST /:id/registrations/:rid/cancel` | - | `RegistrationDto`; organizer cancel with full refund (before start) |
| `POST /:id/categorize` | - | `{ assigned }` (for `rules.autoCategorize: false`) |
| `GET /:id/categories` | - | `CategoryDto[]` |
| `POST /:id/categories/:cid/merge` | `{ intoCategoryId }` | `CategoryDto[]` |
| `GET /:id/preview` | - | `BracketSummaryDto[]` (nothing is stored) |
| `POST /:id/brackets/generate` | - | `GenerateReportDto`; needs registration closed, no held payments, weigh-in done when required (409 `WEIGHIN_PENDING`); categories with results are kept (`locked`); 409 `BRACKETS_LOCKED` after the start |
| `GET /:id/brackets` | - | `BracketDto[]` (active, all results; round-robin brackets carry `standings`) |
| `GET /:id/standings` | - | `FinalStandingDto[]` (final places per category once complete, regardless of publication) |
| `GET /:id/brackets/history` | - | `BracketDto[]` including superseded versions, `matches: []` |
| `PATCH /:id/matches/:mid` | `MatchScheduleInput` `{ court?, scheduledAt?, refereeId? }` | `MatchDto` |
| `GET /:id/referees`, `POST /:id/referees`, `DELETE /:id/referees/:userId` | `RefereeAssignInput` `{ mobile }` | `RefereeDto[]` |
| `GET /:id/finance` | - | `CompetitionFinanceDto` |
| `GET /:id/audit` | - | recent audit rows of this competition |

### Admin (`super_admin`) - prefix `/admin/competitions`
`GET /?status&q&page&pageSize` (page of `CompetitionDto`), `GET /:id`, `POST /:id/approve` (pending_approval to registration_open), `POST /:id/reject` `{ reason }`. All other management is available to the super admin through the `manage` routes.

### Other error codes
`ADMIN_APPROVAL_REQUIRED` 403 (weigh-in/data correction after the start, correction of a finished competition: super admin only), `COMPETITION_NOT_STARTED` 409 (results before `start`), `MATCH_ALREADY_CONFIRMED` 409, `RESULT_NOT_SUBMITTED` 409, `MATCH_NOT_READY` 409, `DRAW_NOT_ALLOWED` / `SCORE_MISMATCH` 400, `HOLDS_PENDING` / `CATEGORIZATION_PENDING` / `WEIGHIN_PENDING` / `REGISTRATION_STILL_OPEN` 409 (bracket generation), `DEADLINE_PASSED` 409 (approval), `CAPACITY_BELOW_REGISTERED` 409, `INSUFFICIENT_BALANCE` 402 (wallet payment), `CHILD_NOT_FOUND` / `CATEGORY_NOT_FOUND` / `REFEREE_NOT_FOUND` / `USER_NOT_FOUND` 404.

### Notes for the UI
- Eligibility preview has no endpoint: use the exported pure `categorize(...)` from `@seko/shared` with the competition's `ageGroups`, `weightClasses`, `rules.weightModel`, `genders`, `rules.splitBySkill` and `eventDate`.
- The card QR content is `AthleteCardDto.qrPayload` (`<web origin>/competitions/verify/<code>`); that page calls `GET /public/competition-cards/:code`.
- Wallet kinds added: `competition_fee`, `competition_refund`, `competition_earning`; payment purpose `competition_registration`; notification types `competition_status`, `competition_registered`, `competition_result` (see `CompetitionNotificationType`; not in the `NotificationType` union, so the web falls back to the default icon).
