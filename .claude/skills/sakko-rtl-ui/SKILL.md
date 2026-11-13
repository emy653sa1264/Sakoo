---
name: sakko-rtl-ui
description: Use whenever writing or reviewing UI in apps/admin (React/Tailwind) or apps/mobile (Flutter) - layout, spacing, alignment, icons, numbers, dates or prices - to keep Persian RTL correct and the two clients consistent.
---
# SAKKO RTL and Persian rules

## Layout
- Admin (Tailwind): logical utilities only: `ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`, `text-start`, `text-end`, `border-s`, `rounded-s`. Never `ml-`/`mr-`/`pl-`/`pr-`/`left-`/`right-`/`text-left`/`text-right`/`rounded-l`/`rounded-r`. The document is `dir="rtl" lang="fa"`; font Vazirmatn. Flip directional icons (arrows, chevrons) with `rtl:` variants.
- Mobile (Flutter): `EdgeInsetsDirectional`, `AlignmentDirectional`, `PositionedDirectional`, `BorderRadiusDirectional`; never hard-code left/right. See `apps/mobile/lib/core/app_theme.dart`.

## Persian helpers (must behave identically)
- Admin: `apps/admin/src/lib/persian.ts` (tests in `persian.test.ts`). Mobile: `apps/mobile/lib/core/persian.dart` and `jalali.dart`. Change both plus tests together; never format numbers or dates ad hoc in components.
- Shared expected values:
  - digits: "order #12 ۳۴" -> "order #۱۲ ۳۴" (Latin digits become Persian, Persian stay)
  - price: 100000 -> "۱۰۰٬۰۰۰ تومان" (Persian digits, separator ٬, suffix تومان)
  - date: 2025-03-21T12:00Z -> ۱۴۰۴/۰۱/۰۱ (Jalali, Persian digits)
- Money is integer toman; format only at the display edge.

## Checklist
- Grep your diff for the banned physical utilities before finishing.
- Add or extend tests in both clients when a helper changes.
- Numbers inside LTR fragments (phone, code) get `dir="ltr"` / `TextDirection.ltr` explicitly.
