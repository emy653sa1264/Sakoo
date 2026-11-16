/**
 * Dev seed for the coaching domain (boards 04 + 05). Idempotent: skipped once the coach has classes.
 * Called from seed.ts after the personas exist.
 */
import type { INestApplicationContext } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import type { Model, Types } from 'mongoose';
import type { AttendanceStatus } from '@seko/shared';
import { Badge, ClassSession, ParentLink, SkillProgress, StudentProfile, TrainingClass, TrainingProgram } from '../training/training.schemas.js';
import { RosterService } from '../training/roster.service.js';
import { CoachLinksService } from '../training/coach-links.service.js';
import { findTemplate } from '../training/templates.js';
import { addDays, tehranDate, tehranInstant, weekdayOf } from '../training/tehran.js';
import { User } from '../users/user.schema.js';
import { NotificationsService } from '../notifications/notifications.service.js';

const model = <T>(app: INestApplicationContext, name: string) => app.get<Model<T>>(getModelToken(name));
const DAY = 86_400_000;
const withoutId = <T extends { id: string }>({ id: _id, ...rest }: T) => rest;

export async function seedTraining(app: INestApplicationContext, opts: { coachMobile: string; parentMobile: string; secondCoachMobile?: string }) {
  // Approvals create coach links through an async event listener; the (idempotent) backfill makes sure they exist now.
  await app.get(CoachLinksService).backfill();
  const main = await seedMainCoach(app, opts);
  const second = opts.secondCoachMobile ? await seedSecondCoach(app, opts.coachMobile, opts.secondCoachMobile) : '';
  return [main, second].filter(Boolean).join('; ');
}

/** Sara also trains karate with a second coach (two coaches, two coaches' classes); Amirali has her pending invitation. */
async function seedSecondCoach(app: INestApplicationContext, coachMobile: string, secondMobile: string) {
  const users = model<User>(app, User.name);
  const classes = model<TrainingClass>(app, TrainingClass.name);
  const roster = app.get(RosterService);
  const coachLinks = app.get(CoachLinksService);
  const [coach, second] = await Promise.all([users.findOne({ mobile: coachMobile }).lean(), users.findOne({ mobile: secondMobile }).lean()]);
  if (!coach || !second) return 'second coach: missing, skipped';
  if (await classes.exists({ coachId: second._id })) return 'second coach: already seeded';
  const ids = await roster.studentIdsOf(coach._id);
  const people = await roster.people(ids, 'student');
  const byName = (first: string) => ids.find((id) => people.get(String(id))?.name.startsWith(first));
  const sara = byName('سارا');
  const amir = byName('امیرعلی');
  if (!sara) return 'second coach: Sara missing, skipped';
  await coachLinks.activate(sara, second._id, 'student');
  if (amir && !(await coachLinks.linkOf(second._id, amir))) await coachLinks.invite(second._id, amir);
  await classes.create({
    coachId: second._id, title: 'کاراته نوجوانان', disciplineId: 'karate', level: 'نوجوانان', location: 'سالن شمارهٔ ۳',
    schedule: [2, 4].map((weekday) => ({ weekday, start: '17:00', end: '18:30' })), capacity: 12, feeToman: 1_600_000, studentIds: [sara],
  });
  return 'second coach: Sara linked, 1 class, Amirali invited';
}

async function seedMainCoach(app: INestApplicationContext, opts: { coachMobile: string; parentMobile: string }) {
  const users = model<User>(app, User.name);
  const classes = model<TrainingClass>(app, TrainingClass.name);
  const sessions = model<ClassSession>(app, ClassSession.name);
  const programs = model<TrainingProgram>(app, TrainingProgram.name);
  const progress = model<SkillProgress>(app, SkillProgress.name);
  const badges = model<Badge>(app, Badge.name);
  const profiles = model<StudentProfile>(app, StudentProfile.name);
  const links = model<ParentLink>(app, ParentLink.name);
  const roster = app.get(RosterService);
  const notifications = app.get(NotificationsService);

  const coach = await users.findOne({ mobile: opts.coachMobile }).lean();
  if (!coach) return 'training: coach missing, skipped';
  if (await classes.exists({ coachId: coach._id })) return 'training: already seeded';

  const ids = await roster.studentIdsOf(coach._id);
  const people = await roster.people(ids, 'student');
  const byName = (first: string) => ids.find((id) => people.get(String(id))?.name.startsWith(first))!;
  const sara = byName('سارا');
  const amir = byName('امیرعلی');
  const mohammad = byName('محمد');
  const niayesh = byName('نیایش');
  const parsa = byName('پارسا');
  const kids = [sara, amir, mohammad, niayesh, parsa].filter(Boolean);
  const today = tehranDate();

  // Classes as on board 04 «کلاس‌های امروز».
  const [tkd, wushu, flex] = await classes.create([
    {
      coachId: coach._id, title: 'تکواندو نونهالان · گروه آ', disciplineId: 'taekwondo', level: 'نونهالان', location: 'سالن شمارهٔ ۲',
      schedule: [0, 1, 3].map((weekday) => ({ weekday, start: '16:00', end: '17:30' })), capacity: 20, feeToman: 1_800_000, studentIds: kids,
    },
    {
      coachId: coach._id, title: 'ووشو بزرگسالان', disciplineId: 'wushu', level: 'بزرگسالان', location: 'سالن شمارهٔ ۱',
      schedule: [1, 2, 4].map((weekday) => ({ weekday, start: '10:00', end: '11:30' })), capacity: 14, feeToman: 2_200_000, studentIds: [amir, parsa],
    },
    {
      coachId: coach._id, title: 'کشش و انعطاف ویژه', disciplineId: 'taekwondo', level: 'ویژه', location: 'سالن شمارهٔ ۱',
      schedule: [0, 1, 2, 3, 4].map((weekday) => ({ weekday, start: '18:00', end: '19:00' })), capacity: 9, feeToman: 1_500_000, studentIds: [sara, niayesh],
    },
  ]);
  // Backdate so the revenue trend has history.
  await classes.collection.updateMany({ coachId: coach._id }, { $set: { createdAt: new Date(Date.now() - 200 * DAY) } });

  // Programs: week 5 of 12 on the kids class (board 05 «هفته ۵ از ۱۲»).
  const basic = findTemplate('tkd-kids-basic')!;
  const split = findTemplate('flex-split-180')!;
  const [kidsProgram, flexProgram] = await programs.create([
    { ...withoutId(basic), templateId: basic.id, coachId: coach._id, startsOn: addDays(today, -28), classIds: [tkd._id] },
    { ...withoutId(split), templateId: split.id, coachId: coach._id, startsOn: addDays(today, -56), classIds: [flex._id] },
  ]);
  await classes.updateOne({ _id: tkd._id }, { $set: { programId: kidsProgram._id } });
  await classes.updateOne({ _id: flex._id }, { $set: { programId: flexProgram._id } });

  // Eight weeks of past sessions. Mohammad misses his last three kids sessions («۳ غیبت پشت سر هم»).
  let presentCount = 0;
  const docs: Partial<ClassSession>[] = [];
  for (const c of [tkd, wushu, flex]) {
    const dates: string[] = [];
    for (let d = 56; d >= 1; d--) {
      const date = addDays(today, -d);
      if (c.schedule.some((s) => s.weekday === weekdayOf(date))) dates.push(date);
    }
    const slotOf = (date: string) => c.schedule.find((s) => s.weekday === weekdayOf(date))!;
    dates.forEach((date, i) => {
      const fromEnd = dates.length - i;
      const attendance = c.studentIds.map((sid: Types.ObjectId, k: number) => {
        let status: AttendanceStatus = (i * 7 + k * 3) % 13 === 0 ? 'absent' : (i + k) % 11 === 0 ? 'late' : 'present';
        if (c === tkd && sid.equals(mohammad)) status = fromEnd <= 3 ? 'absent' : status;
        if (sid.equals(sara)) status = 'present';
        if (status !== 'absent') presentCount++;
        return { studentId: sid, status };
      });
      const slot = slotOf(date);
      docs.push({
        classId: c._id, coachId: coach._id, date, start: slot.start, end: slot.end,
        startsAt: tehranInstant(date, slot.start), attendance, recordedAt: tehranInstant(date, slot.end),
      });
    });
  }
  await sessions.insertMany(docs);

  // Skill progress (board 04 «نزدیک به نشان», board 05 history).
  const hist = (values: number[], notes: (string | undefined)[] = []) =>
    values.map((value, i) => ({
      value,
      delta: value - (values[i - 1] ?? 0),
      at: new Date(Date.now() - (values.length - 1 - i) * 6 * DAY),
      by: coach._id,
      ...(notes[i] ? { note: notes[i] } : {}),
    }));
  const skill = (studentId: Types.ObjectId, skillKey: string, skillName: string, values: number[], notes?: (string | undefined)[]) => ({
    studentId, coachId: coach._id, skillKey, skillName, value: values.at(-1)!, history: hist(values, notes),
  });
  await progress.insertMany([
    skill(sara, 'split-180', 'اسپلیت ۱۸۰ درجه', [47, 63, 75, 83, 91, 96], [undefined, undefined, 'گرم‌کردن بهتر', '', 'لگن صاف‌تر شد', 'فقط ۴٪ مانده!']),
    skill(sara, 'poomsae-4', 'پومسه ۴', [70, 88, 100]),
    skill(sara, 'spin-kick-360', 'ضربهٔ چرخشی ۳۶۰', [40, 55, 63]),
    skill(amir, 'poomsae-4', 'پومسه ۴', [60, 78, 91]),
    skill(niayesh, 'spin-kick-360', 'ضربهٔ چرخشی ۳۶۰', [50, 72, 88]),
    skill(parsa, 'split-180', 'اسپلیت ۱۸۰ درجه', [55, 70, 86]),
    skill(mohammad, 'ap-chagi', 'آپ‌چاگی', [40, 52]),
  ]);

  // Sara's badges (board 05 «نشان‌های مهارت ۶»).
  const ago = (days: number) => new Date(Date.now() - days * DAY);
  await badges.insertMany([
    { studentId: sara, kind: 'skill', key: 'skill:poomsae-4', title: 'پومسه ۴', awardedBy: coach._id, awardedAt: ago(3) },
    { studentId: sara, kind: 'milestone', key: 'milestone:attendance-50', title: '۵۰ جلسه حضور', awardedAt: ago(6) },
    { studentId: sara, kind: 'skill', key: 'skill:ap-chagi', title: 'آپ‌چاگی', awardedBy: coach._id, awardedAt: ago(52) },
    { studentId: sara, kind: 'manual', key: 'manual:no-absence-3m', title: '۳ ماه بدون غیبت', awardedBy: coach._id, awardedAt: ago(65) },
    { studentId: sara, kind: 'manual', key: 'manual:belt-blue', title: 'کمربند آبی', awardedBy: coach._id, awardedAt: ago(110) },
    { studentId: sara, kind: 'skill', key: 'skill:poomsae-3', title: 'پومسه ۳', awardedBy: coach._id, awardedAt: ago(58) },
  ]);
  await profiles.insertMany([
    { studentId: sara, belt: 'آبی', level: 'نونهالان' },
    { studentId: amir, belt: 'سبز', level: 'نونهالان' },
    { studentId: mohammad, belt: 'زرد', level: 'نونهالان' },
    { studentId: niayesh, belt: 'نارنجی', level: 'نونهالان' },
    { studentId: parsa, belt: 'سبز', level: 'نونهالان' },
  ]);

  // Parent panel: Sara's father.
  const parent = await users.findOne({ mobile: opts.parentMobile }).lean();
  if (parent) {
    await links.updateOne({ parentId: parent._id, studentId: sara }, { $setOnInsert: { parentId: parent._id, studentId: sara } }, { upsert: true });
    await notifications.notify(parent._id, {
      type: 'attendance_recorded', title: 'سارا امروز سر کلاس حاضر بود', body: 'کلاس «تکواندو نونهالان · گروه آ» · ساعت ۱۶:۰۰', link: '/parent',
    });
  }
  await notifications.notify(sara, { type: 'badge_awarded', title: 'نشان دیجیتال جدید', body: 'نشان «پومسه ۴» صادر شد.', link: '/student/badges' });
  await notifications.notify(coach._id, {
    type: 'progress_updated', title: 'برنامهٔ هفتگی ووشو', body: 'تا پنجشنبه به‌روز شود.', link: '/coach/programs',
  });
  return `training: 3 classes, ${docs.length} sessions (${presentCount} attended marks), 7 skills, 6 badges`;
}
