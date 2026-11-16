# P10 — Student & Parent web apps (plan)

Branch `p10-student-parent-ui`. Web only (`apps/web`); no API/shared changes.
Boards: 05 (mobile, bottom row «خانهٔ هنرجو», «تاریخچهٔ مهارت», «نشان‌های دیجیتال», «پنل والدین»), 04 (desktop card style).

## API used (apps/api/src/training/family.controller.ts)
- Student: `GET /student/dashboard|coach|attendance|program|progress|badges`, `POST /student/parent-link-code`.
- Parent: `GET /parent/children`, `POST /parent/children {code}`, `GET /parent/children/:id/dashboard|attendance|progress|badges`.
- Missing: parent view of a child's program → mocked `fetchChildProgram()` (returns `null`, UI shows an honest empty state).

## Files
- `features/family/types.ts` — DTO mirrors. `features/family/api.ts` — fetchers, query keys, hooks.
- `features/family/components/*` — Avatar initials, Card, SkillHistoryChart (SVG line), AttendanceList, BadgeGrid, ProgramWeek, CoachCard.
- `pages/student/*` — Dashboard, Training (program), Progress, Badges, Attendance, Profile (+ link-parent entry), LinkParent; `pages/student/pages.tsx` (lazy).
- `pages/parent/*` — Overview (children switcher via `?child=`), Progress, Attendance, LinkChild; `pages/parent/pages.tsx` (lazy).
- Shared edits: `routes/router.tsx` (+2 lines registering ROLE_PAGES).

## Tasks (TDD each: component test with mockFetch → implement → pass → commit)
1. types + api layer (+ unit test of mock and link code call).
2. Student dashboard.
3. Student progress (skill tabs + chart + history list).
4. Student program, badges, attendance.
5. Student profile + link-parent (generate code, expiry, regenerate).
6. Parent link-child (code entry, errors 422/429) + overview with switcher + empty (no children) state.
7. Parent progress + attendance.
8. Router registration, build, screenshots at 1440/390/360 vs boards, fix.
