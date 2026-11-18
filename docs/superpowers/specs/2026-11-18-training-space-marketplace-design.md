# Training Space Marketplace, Discounts, Coupons, Commission and Competitions — Design

Date: 2026-11-18. Status: approved by the product owner in conversation (phase list approved 2026-11-18; mockups in `docs/design/training-spaces/`, PNGs 01–12).

## Intent
Let clubs and coaches rent out training spaces by the hour or session; let customers find, book and pay for them; let owners sell unused hours at a discount; let Super Admin run promotional coupons and take a configurable commission; show financial and marketing analytics. Competitions ship only as a «به‌زودی» page now; their automated categorization and bracket engine is designed (PNGs 07–09, 12) but not built.

## Goals
- Real, persisted, server-calculated money: price breakdown stored on each booking, never recalculated.
- No double booking, no coupon over-redemption, including under concurrency (MongoDB transactions + unique keys).
- All business rules (commission, stacking, hold time, refund window, feature flags) live in the settings store, editable by Super Admin, with audit logging.
- Reuse existing auth/roles, wallet and ledger, Zibal payments, notifications, settings and admin UI patterns.

## Non-goals / anti-goals
- No competition engine, registration, scoring, cards or brackets in this release (only nav item, page, flag).
- No new roles in this release (competition manager and referee come with the competition phase).
- No rewrite of existing systems; existing revenue-share/seller-commission settings stay untouched.
- No frontend-only financial logic.

## Constraints
Persian RTL UI matching existing boards; toman currency; Mongo/NestJS/React stack; backward-compatible additions only; existing suites (api 388, web 463, shared 32) must stay green.

## Approaches considered
1. **New `spaces` API module + new web feature, sharing the existing wallet/payments/settings (chosen).** Clear boundaries, reuse of money plumbing, smallest blast radius.
2. Extend the existing `sport-clubs`/`training` modules. Rejected: those model clubs and classes; spaces/bookings would bloat them.
3. Separate microservice. Rejected: unjustified for this app and breaks the single-wallet consistency.

## Decisions (builder's calls, product owner may override)
Prices in toman; discount order = club offer, then coupon (only if stacking enabled, default off); commission base = final price (setting); 15-minute unpaid hold; cancellation refunds to wallet, free-cancel window 24 h (setting); owner confirmation optional (setting).

## Phases
0 Foundation · 1 Spaces · 2 Bookings · 3 Pricing engine and offers · 4 Coupons · 5 Commission and earnings · 6 Analytics · 7 Competitions placeholder · 8 Hardening. Phase 0 plan: `docs/superpowers/plans/2026-11-18-phase0-foundation.md`; each later phase gets its own plan.
