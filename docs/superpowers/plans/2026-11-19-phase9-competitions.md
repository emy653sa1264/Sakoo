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
