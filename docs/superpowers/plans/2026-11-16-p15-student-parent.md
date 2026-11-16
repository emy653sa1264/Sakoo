# P15 — remaining student and parent screens (plan)

Branch `p15-student-parent` from main `acece62`. TDD: failing test first for every task.

## Existing (checked first)
- `GET /student/classes` exists (class, coach, schedule, fee) — only next session per class is missing.
- `DELETE /parent/children/:studentId` exists and is tested (204, then 404) — only the wrong-role test is added.
- `GET /tuition?studentId=` already serves a parent for a linked child — the parent home calls it (no API change).

## API tasks
1. `GET /parent/children/:studentId/program` → `StudentProgram[]` (same as `GET /student/program`); 404 unlinked/invalid, 403 for other roles. (`family.controller.ts`, `family.service.ts`)
2. `GET /student/classes` adds `nextSession` per class (`nextMeeting([c])`).
3. Messages module `apps/api/src/messages/` (new): collection `messages` {parentId, coachId, senderId, recipientId, body, readAt}.
   - Parent: `GET /parent/messages/threads`, `GET /parent/messages/threads/:coachId?before=&limit=`, `POST /parent/messages/threads/:coachId`.
   - Coach: `GET /coach/messages/threads`, `GET|POST /coach/messages/threads/:parentId` (same shapes).
   - `GET /messages/unread-count` → `{ count }` (any signed-in user).
   - A pair may talk only while the parent is linked to a student whose coach is that coach (else 404).
   - Opening a thread marks incoming messages read. New message → `message_received` notification (only when it is the first unread one in that thread).
   - Body 1–1000 chars, text only; pages of 30 newest-first via `before` cursor.
4. Shared: add `MessageReceived: 'message_received'` to `NotificationType`.

## Web tasks
5. `features/family/api.ts`: real `fetchChildProgram`; the «به‌زودی» panel becomes an honest empty state.
6. Parent home: tuition card (board 05: «شهریهٔ <ماه>», amount, «سررسید», «پرداخت» → `/parent/payments?child=`), from `GET /tuition?studentId=`.
7. `/student/classes`: class cards (coach, schedule, next session, fee + this month's status from `GET /tuition`).
8. `features/messages/`: api + ThreadList + ThreadView + Composer; pages `/parent/messages` and `/coach/messages` (`?coach=` / `?parent=` selects the thread; mobile shows list or thread; desktop shows both).
9. Unread badge: `ParentShell` feeds `unreadMessages`; coach dashboard gets a link card to `/coach/messages`.
10. `/parent/profile`: account card, linked children with unlink (confirm dialog), «افزودن فرزند», sign out.
11. Mobile top bar title: home items (`end`) only match exactly, plus `PAGE_TITLES` for extra pages (`/parent/link`, `/student/link-parent`, attendance, `/coach/messages`).
12. Screenshots at 1440 / 390 / 360 with seeded data; tests + build.

## Rulings
- Ruling: messages are one thread per parent × coach (not per child), allowed only while the parent is linked to a student whose coach is that coach; otherwise 404 THREAD_NOT_FOUND — matches «پیام به مربی» on board 05 and the existing parent-link authz — cost if wrong: add `studentId` to the thread key.
- Ruling: a `message_received` notification is sent only when the message is the first unread one in that thread, and opening or replying to a thread marks incoming messages read — avoids flooding the bell — cost if wrong: one condition.
- Ruling: the unread count (`GET /messages/unread-count`) only counts threads the user may still open, so an unlinked child's coach cannot leave a badge that never clears — cost if wrong: a slightly heavier query.
- Ruling: the coach inbox is a new nav item «پیام‌ها» (badge `unreadMessages`) plus a dashboard banner when there are unread messages — the inbox must be reachable to start a conversation, not only when something is unread; this adds one row to the board 04 sidebar — cost if wrong: remove one nav line.
- Ruling: the parent home tuition card calls `GET /tuition?studentId=` (no API change) and shows the oldest unpaid month (all classes summed, «معوق» when it is a past month) or «پرداخت شده» — the smaller change — cost if wrong: one extra request per child view.
- Ruling: due date on the card is day 10 of the month (API `TUITION_DUE_DAY`), not board 05's «۱ آذر» — the API rule is the authority — cost if wrong: one constant.
- Ruling: student class cards take the fee status from `GET /tuition` (current month) and `nextSession` was added to `GET /student/classes` — reuse rather than a new endpoint — cost if wrong: none.
- Ruling: the mobile top bar title comes from `pageTitle()` in nav.ts: extra pages have their own titles and role-home items match only exactly — fixes «خانه» on /parent/link and /student/link-parent — cost if wrong: one map.
- Ruling: messages are sent with the button or Ctrl/⌘+Enter; Enter adds a new line — phones have no modifier keys and Persian messages are often multi-line — cost if wrong: one key handler.
