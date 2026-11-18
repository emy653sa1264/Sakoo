# Phase 7 — Competitions Placeholder Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A «مسابقات» navigation item and a dedicated page that says «به‌زودی». Nothing else of the competition engine is built.

**Architecture:** A public route `/competitions` (and the same page inside the signed-in layouts' navigation) rendering one small `CompetitionsComingSoonPage`; nav entries added to the existing `apps/web/src/lib/nav.ts` role menus and the public navigation. The `features.competitions` flag from Phase 0 is not read yet (reserved for the future module).

**Tech Stack:** React/Vite/Tailwind/shadcn, existing `PlaceholderPage` pattern, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-18-training-space-marketplace-design.md`. **Visual spec (agreed):** `docs/design/training-spaces/06-competitions.png` (left phone only: the «به‌زودی» card with the circle art, title, sentence and «در حال آماده‌سازی» pill) and the «مسابقات» item in `01-marketplace.png`'s top nav (with a small «به‌زودی» pill).

## Global Constraints
- Persian copy exactly: title «به‌زودی»; sentence «ثبت‌نام، جدول مسابقات و کارت دیجیتال ورزشکاران به‌زودی در سِکو فعال می‌شود.»; pill «در حال آماده‌سازی»; nav label «مسابقات».
- No API, no database, no competition roles, no registration/scoring/cards (explicitly out of scope). Additions only; existing web tests stay green.

## Review Focus
- The page renders signed-out and signed-in (every role layout) without crashing and without any API call.
- Nav item appears for student, coach, club_manager, parent, seller and the public header, and not as a broken link in the admin menu (admin gets «مسابقات» pointing to the same page).
- 390px width: no horizontal overflow; RTL alignment correct.
- Unknown `/competitions/anything` falls back to the existing NotFound page, not the placeholder.

---

### Task 1: Page, route and navigation

**Files:** Create `apps/web/src/pages/competitions/CompetitionsComingSoonPage.tsx`, `apps/web/src/pages/competitions/Competitions.test.tsx`; modify `apps/web/src/routes/router.tsx` (or the routes file the spaces routes use) and `apps/web/src/lib/nav.ts` (public header and each role's menu; icon `Trophy` from lucide-react).

**Interfaces — Produces:** route `/competitions` (public, inside the public layout) and the nav item `{ to: '/competitions', label: 'مسابقات', icon: Trophy }` with a «به‌زودی» pill where the nav supports a badge/label (else omit the pill in the sidebars).

- [ ] **Step 1: Failing tests**: rendering the page shows «به‌زودی», the sentence and «در حال آماده‌سازی» and makes zero fetch calls; the router renders it at `/competitions` signed-out; each role's nav array contains an item with `to: '/competitions'`; `/competitions/x` renders NotFound.
- [ ] **Step 2: Run** `pnpm --filter web exec vitest run src/pages/competitions` — expect FAIL.
- [ ] **Step 3: Implement** per design 06 (card centered, circle art using the existing brand gradient tokens); take 1440 and 390 screenshots with `apps/web/scripts/shot.mjs` into `docs/design/training-spaces/phase7-shots/` and compare with the PNG.
- [ ] **Step 4: Run** the new tests and then the full web suite `pnpm --filter web test` — expect PASS.
- [ ] **Step 5: Commit** `feat(web): competitions navigation and coming-soon page`.

### Task 2: Verification and docs

- [ ] Run `pnpm -r build` and `pnpm --filter web test` — green.
- [ ] Add a «Competitions placeholder — Phase 7» note to `HANDOFF.md` (what exists, that the engine is design-only: PNGs 07–09 and 12) and to `docs/superpowers/decisions-phase5.md`; commit `docs: phase 7 handoff and decisions`.
