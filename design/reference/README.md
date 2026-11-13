# Design reference

Unmodified copies of the Claude Design project (artifact `VAxaetwXBBM9Tq7ASFrn6W`), fetched 2026-11-13. `canvas.json` is the artboard index. Tokens are derived into `design/tokens.json`; run `pnpm tokens:build` after editing it.

| File | Screen | Frame (w x h) |
|---|---|---|
| Main.dc.html | Public home (mobile, PWA install prompt, bento) | 390 x 1760 |
| Apply.dc.html | Club registration and video upload | 390 x 1380 |
| Store.dc.html | Store (mobile) | 390 x 1240 |
| Verify.dc.html | Public ruling (hokm) verification | 390 x 900 |
| Referee.dc.html | Referee panel, independent vote | 390 x 1180 |
| Auth.dc.html | Staged sign-in/sign-up + OTP | 390 x 860 |
| Trainer.dc.html | Trainer dashboard | 390 x 960 |
| Student.dc.html | Student panel | 390 x 1000 |
| ClubManager.dc.html | Club manager panel | 390 x 960 |
| Org.dc.html | Legal-entity (organization) panel | 390 x 960 |
| Forum.dc.html | Specialist forum | 390 x 960 |
| Support.dc.html | Support, tickets and FAQ | 390 x 960 |
| Admin.dc.html | Central admin panel (desktop, interactive) | 1360 x 1300 |

## Palette decision (2026-11-13, v1.1)

The artboards here use Claude Design's original teal/paper colours. The product palette is the v1.1 brand palette (`docs/v1.1/07-brand-identity.md` section 1-3: primary `#0B3D91`, secondary `#00A3A3`, accent `#F5A623`, background `#F7F9FC`, and so on). `design/tokens.json` takes colours from v1.1 and keeps this design's layout, radii, spacing, font sizes and shadows. Where a v1.1 pair fails 4.5:1 the usage changes, never the brand hex: dark `#1A1F36` text on accent, warning and success; teal and `#1E9E5A` only for icons, charts and borders; `secondary-text` (`#007A7A`) and `success-text` (`#19834B`, darkened from `#1E9E5A`) for small text. The gate is `apps/admin/src/styles/tokens.test.ts`. Treat the hex values in the artboards as layout reference only.
