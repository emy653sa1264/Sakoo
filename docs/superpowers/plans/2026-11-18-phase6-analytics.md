# Phase 6 - Analytics and Excel/PDF export (plan)

Branch `phase6-analytics`. Additions only; no coupon checkout or booking-create changes. Super admin only.

1. **Shared** (`packages/shared/src/analytics.ts`): `AnalyticsQuery` (zod: Tehran `from`/`to`, `sportId`, `cityId`,
   `spaceId`, `ownerId`, booking `status`, `granularity`), DTOs for the financial and marketing reports, Persian labels.
2. **API `analytics/` module** (reads bookings, space_earnings, coupon_redemptions, coupons, space_offers, spaces):
   - `GET /admin/analytics/financial`: KPIs (gross, refunds, commission, owner payouts pending/settled, discount cost split
     club offer / coupon, net platform revenue), daily or Jalali-monthly series, top spaces, top owners.
   - `GET /admin/analytics/marketing`: coupon performance, offer performance, hold-to-paid conversion, new vs repeat
     customers, bookings by sport / city / hour.
   - Exports `GET /admin/analytics/{financial,marketing}/export.xlsx|pdf` with the same filters. xlsx via `exceljs`
     (RTL sheets, numeric cells, booking detail sheet capped at 5000 rows). PDF via `pdfkit` + Vazirmatn with our own
     bidi run ordering (fontkit shapes Arabic script but does not order mixed runs or digits).
3. **Web**: «تحلیل مالی» (`/admin/analytics/financial`) and «تحلیل بازاریابی» (`/admin/analytics/marketing`): filter bar,
   KPI cards, CSS bar charts, tables, «خروجی Excel» / «خروجی PDF» (authenticated blob download), loading and empty states.
4. **Tests** (TDD): API e2e with seeded bookings (paid, refunded, cancelled, offer, coupon), filters, Tehran boundaries,
   403, export content types/bodies (PDF text read back with pdfjs); shared; web filter/KPI/export tests.
5. `pnpm -r build`, full suites, HANDOFF and decisions log.
