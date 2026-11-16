# P5 — Training backend (coach / student / parent)

Branch `p5-training-backend`. Backend only (`apps/api`, `packages/shared`). Boards 04 + 05, Jp.txt
coach/student/parent dashboards, notifications. Conventions as in the Phase 1 plan (ESM, `.js`
imports, zod `parse()`, `AppException`, e2e specs with `createTestApp()`).

Run tests with `TEST_MONGO_DB=seko_test_training TEST_REDIS_DB=11 pnpm --filter api test`
(build `@seko/shared` first: `pnpm --filter @seko/shared build`).

## Domain rules

- Roster: a coach's students = approved `student` applications whose `data.coachUserId` is the coach.
- Every coach endpoint checks ownership; another coach's class / session / program / student → 404.
- Times are Asia/Tehran (+03:30, no DST). Session `date` is `YYYY-MM-DD` (Tehran), weekday 0 = Saturday.
- Money is Toman integers. Revenue on the dashboard is an estimate (no finance module yet).
- Progress values 0–100; reaching 100 auto-awards a skill badge (once). 50 «present» marks → milestone badge.
- Parent ↔ child link: the student issues a 6-digit code (Redis, 7 days, single use); the parent redeems it.

## Tasks

1. **Shared schemas** — `packages/shared/src/training.ts` (+ one export line): `AttendanceStatus`,
   `ClassInput`, `ClassPatch`, `AttendanceInput`, `ProgressInput`, `ProgramInput`, `SKILLS` catalog,
   `NotificationType`. Test: `training.test.ts`.
2. **Notifications** — `src/notifications/*`: schema, service (`notify`, `notifyMany`), controller,
   listener on `registration.status_changed`.
   - `GET /notifications?unread=&page=&limit=` (any user) → `{items,total,unreadCount}`
   - `GET /notifications/unread-count`
   - `POST /notifications/:id/read`, `POST /notifications/read-all`
   - Test: `notifications.e2e-spec.ts` (listener on approve / reject / correction, coach told of new student request, isolation).
3. **Classes + roster** — `src/training/` module (`TrainingModule`):
   - `GET/POST /coach/classes`, `GET/PATCH/DELETE /coach/classes/:id`
   - `POST /coach/classes/:id/students` `{studentIds}`, `DELETE /coach/classes/:id/students/:studentId`
   - `GET /coach/students`, `GET /coach/students/:id`, `PATCH /coach/students/:id` `{belt?,level?}`
   - Test: `training-classes.e2e-spec.ts`.
4. **Sessions + attendance**:
   - `GET /coach/sessions?date=` (today's schedule merged with recorded sessions)
   - `POST /coach/classes/:id/sessions` `{date}` (idempotent), `GET /coach/classes/:id/sessions`
   - `PUT /coach/sessions/:id/attendance` `{records:[{studentId,status}]}` → notifies student + linked parents
   - Test: `training-attendance.e2e-spec.ts`.
5. **Training programs**:
   - `GET /training/templates?disciplineId=` (coach)
   - `GET/POST /coach/programs`, `GET/PATCH /coach/programs/:id`, `POST /coach/programs/:id/assign`
   - Test: `training-programs.e2e-spec.ts`.
6. **Progress + badges**:
   - `POST /coach/students/:id/progress` `{skillKey,skillName?,value,note?}`, `GET /coach/students/:id/progress`
   - `POST /coach/students/:id/badges` (manual), auto badge at 100 and at 50 presents
   - Test: `training-progress.e2e-spec.ts`.
7. **Student + parent views**:
   - `GET /student/dashboard|classes|attendance|program|progress|progress/:skillKey|badges|coach`
   - `POST /student/parent-link-code`
   - `GET/POST /parent/children`, `DELETE /parent/children/:studentId`,
     `GET /parent/children/:studentId/dashboard|attendance|progress|badges`
   - Test: `training-student-parent.e2e-spec.ts`.
8. **Coach dashboard** — `GET /coach/dashboard` (board 04 aggregate). Test: `training-dashboard.e2e-spec.ts`.
9. **Seed** — classes, 8 weeks of sessions/attendance, progress, badges, program, approved parent linked to سارا.
