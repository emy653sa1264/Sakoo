# Phase 5 - Commission and owner earnings (plan)

Branch `phase5-commission`. Additions only; no coupon or checkout changes.

1. **Shared** (`packages/shared/src/earnings.ts`): `computeCommission` (floor, clamp, owner = final - commission),
   `resolveCommissionPercent` (space > owner/club > platform), zod schemas (override, earnings query), wallet kind
   `space_earning`. Tests first.
2. **API `earnings/` module**: `space_earnings` ledger (unique `bookingId`), `commission_overrides`
   (`scope` space|owner, unique per target), `EarningsService` (resolve, record, void, settleDue, owner list,
   admin overview), `CommissionService` (admin get/set/overrides/history, audited).
3. **Bookings hook**: `markPaid` resolves the percent and stores `commissionPercent / commissionAmount /
   ownerEarning` on the booking in the same conditional update, then records the ledger entry (idempotent);
   a refund (> 0) voids a pending entry; the minute job records missing entries and settles ended sessions.
4. **Endpoints**: `GET /earnings/mine`; super admin `GET|PATCH /admin/commission`, `PUT|DELETE
   /admin/commission/overrides/:scope/:targetId`, `GET /admin/commission/history`, `GET /admin/earnings/overview`.
5. **Web**: owner page «درآمد من» (`/club/earnings`, `/coach/earnings`) and admin «کارمزد و درآمد»
   (`/admin/commission`): platform percent and basis, overrides list, history, overview totals.
6. **Tests** (API e2e + shared + web), then `pnpm -r build`, full suites, HANDOFF and decisions log.
