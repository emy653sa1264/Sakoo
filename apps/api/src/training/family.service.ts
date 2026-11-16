import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, type Types, isValidObjectId } from 'mongoose';
import { Redis } from 'ioredis';
import { randomInt } from 'node:crypto';
import { Application } from '../registrations/application.schema.js';
import { User } from '../users/user.schema.js';
import { CoachLinksService } from './coach-links.service.js';
import { Badge, ClassSession, ParentLink, SkillProgress } from './training.schemas.js';
import { RosterService, type Id, oid } from './roster.service.js';
import { InsightsService } from './insights.service.js';
import { ProgramsService } from './programs.service.js';
import { ProgressService } from './progress.service.js';
import { ReferenceService } from '../reference/reference.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { REDIS } from '../common/redis.module.js';
import { AppException } from '../common/errors.js';
import { addDays, jalaliMonthStart, tehranDate, tehranInstant, weekStart, weekdayOf } from './tehran.js';

const LINK_TTL_S = 7 * 24 * 3600;
const MAX_FAILED_LINKS = 10;
const childNotFound = () => new AppException('CHILD_NOT_FOUND', 'فرزند یافت نشد.', 404);

const brief = (c: { id: string; name: string; photoFileId?: string }) => ({ id: c.id, name: c.name, ...(c.photoFileId ? { photoFileId: c.photoFileId } : {}) });

type ClassLike ={ _id: unknown; title: string; location?: string; schedule: { weekday: number; start: string; end: string }[] };

/** Next upcoming class meeting (within 8 days) across a set of classes. */
export function nextMeeting(classes: ClassLike[], now = new Date()) {
  const today = tehranDate(now);
  let best: { classId: string; classTitle: string; location?: string; date: string; start: string; end: string; startsAt: Date } | null = null;
  for (let d = 0; d <= 7 && !best; d++) {
    const date = addDays(today, d);
    const wd = weekdayOf(date);
    for (const c of classes) {
      for (const s of c.schedule) {
        if (s.weekday !== wd) continue;
        const startsAt = tehranInstant(date, s.start);
        if (startsAt <= now) continue;
        if (!best || startsAt < best.startsAt) {
          best = { classId: String(c._id), classTitle: c.title, location: c.location, date, start: s.start, end: s.end, startsAt };
        }
      }
    }
  }
  return best;
}

/** Student self-service views and the parent ↔ child link. */
@Injectable()
export class FamilyService {
  constructor(
    @InjectModel(ClassSession.name) private readonly sessions: Model<ClassSession>,
    @InjectModel(SkillProgress.name) private readonly progressModel: Model<SkillProgress>,
    @InjectModel(Badge.name) private readonly badgeModel: Model<Badge>,
    @InjectModel(ParentLink.name) private readonly links: Model<ParentLink>,
    @InjectModel(Application.name) private readonly applications: Model<Application>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly roster: RosterService,
    private readonly coachLinks: CoachLinksService,
    private readonly insights: InsightsService,
    private readonly programs: ProgramsService,
    private readonly progress: ProgressService,
    private readonly ref: ReferenceService,
    private readonly notifications: NotificationsService,
  ) {}

  // ---------- student ----------

  /** Coach cards (name, photo, code, disciplines, city) in the order of `ids`. */
  async coachCards(ids: Types.ObjectId[]) {
    if (!ids.length) return [];
    const [people, users, apps] = await Promise.all([
      this.roster.people(ids, 'coach'),
      this.users.find({ _id: { $in: ids } }, { roles: 1 }).lean(),
      this.applications.find({ userId: { $in: ids }, role: 'coach', status: 'approved' }, { userId: 1, data: 1 }).lean(),
    ]);
    const codes = new Map(users.map((u) => [String(u._id), u.roles.find((r) => r.role === 'coach' && r.status === 'approved')?.coachCode]));
    const data = new Map(apps.map((a) => [String(a.userId), (a.data ?? {}) as { disciplines?: string[]; cityId?: string }]));
    return ids.map((id) => {
      const d = data.get(String(id)) ?? {};
      return {
        ...(people.get(String(id)) ?? { id: String(id), name: '' }),
        coachCode: codes.get(String(id)),
        disciplines: (d.disciplines ?? []).map((x) => this.ref.disciplineName(x) ?? x),
        city: d.cityId ? this.ref.cityName(d.cityId) : undefined,
      };
    });
  }

  /** All of the student's active coaches, oldest link first. */
  async coaches(studentId: Id) {
    return this.coachCards(await this.roster.coachesOf(studentId));
  }

  /** The first coach (kept for `GET /student/coach`; clients with several coaches use `coaches`). */
  async coach(studentId: Id) {
    return (await this.coaches(studentId))[0] ?? null;
  }

  /** Pending invitations from coaches who added this (existing) student account. */
  async coachInvites(studentId: Id) {
    const invites = await this.coachLinks.invitesOf(studentId);
    const cards = await this.coachCards(invites.map((i) => i.coachId));
    return cards.map((c, i) => ({ ...c, invitedAt: invites[i].at }));
  }

  async addCoach(studentId: Types.ObjectId, coachCode: string) {
    const coachId = await this.coachLinks.addByCode(studentId, coachCode);
    return (await this.coachCards([coachId]))[0];
  }

  async answerCoachInvite(studentId: Types.ObjectId, coachId: string, accept: boolean) {
    await this.coachLinks.answerInvite(studentId, coachId, accept);
    return accept ? (await this.coachCards([oid(coachId)]))[0] : undefined;
  }

  async studentClasses(studentId: Id) {
    const list = await this.insights.classesOf(studentId);
    const coaches = await this.roster.people(list.map((c) => c.coachId), 'coach');
    return list.map((c) => ({
      id: c.id as string,
      title: c.title,
      disciplineName: this.ref.disciplineName(c.disciplineId) ?? c.disciplineId,
      level: c.level,
      location: c.location,
      schedule: c.schedule.map((s) => ({ weekday: s.weekday, start: s.start, end: s.end })),
      feeToman: c.feeToman,
      coachId: String(c.coachId),
      coachName: coaches.get(String(c.coachId))?.name ?? '',
      nextSession: nextMeeting([c]),
    }));
  }

  async attendance(studentId: Id) {
    const [summary, recent] = await Promise.all([this.insights.attendance(studentId), this.insights.recentAttendance(studentId, 30)]);
    return { summary, recent };
  }

  async programsOf(studentId: Id) {
    return (await this.programs.forStudent(studentId)).map((p) => this.programs.studentView(p));
  }

  async badges(studentId: Id) {
    const [earned, skills] = await Promise.all([this.insights.badges(studentId), this.insights.skills(studentId)]);
    const have = new Set(earned.map((b) => b.key));
    return {
      earned,
      // Next goals: skills in progress (the "locked" tiles on board 05).
      locked: skills
        .filter((s) => s.value < 100 && !have.has(`skill:${s.skillKey}`))
        .map((s) => ({ key: `skill:${s.skillKey}`, title: s.skillName, value: s.value })),
      // Official certificates come from the professional-clubs track; skill badges are never certificates.
      certificates: [] as unknown[],
    };
  }

  async studentDashboard(studentId: Id) {
    const today = tehranDate();
    const [person, profile, coaches, classes, month, skills, programs, badgeCount, unread] = await Promise.all([
      this.roster.person(studentId, 'student'),
      this.insights.profile(studentId),
      this.coaches(studentId),
      this.insights.classesOf(studentId),
      this.insights.attendance(studentId, { from: jalaliMonthStart(today) }),
      this.insights.skills(studentId),
      this.programs.forStudent(studentId),
      this.badgeModel.countDocuments({ studentId: oid(studentId) }),
      this.notifications.unreadCount(studentId),
    ]);
    const goal = skills.find((s) => s.value < 100);
    const program = programs[0] ? this.programs.studentView(programs[0], today) : null;
    return {
      id: String(studentId),
      name: person.name,
      ...(person.photoFileId ? { photoFileId: person.photoFileId } : {}),
      ...profile,
      coach: coaches[0] ? { id: coaches[0].id, name: coaches[0].name, coachCode: coaches[0].coachCode } : null,
      coaches: coaches.map((c) => ({ id: c.id, name: c.name, coachCode: c.coachCode, ...(c.photoFileId ? { photoFileId: c.photoFileId } : {}) })),
      nearestGoal: goal ? { skillKey: goal.skillKey, skillName: goal.skillName, value: goal.value, remaining: 100 - goal.value } : null,
      nextSession: nextMeeting(classes),
      attendanceMonth: { ...month, total: month.present + month.late + month.absent },
      todayTraining: program
        ? { programId: program.id, title: program.title, currentWeek: program.currentWeek, weeks: program.weeks, items: program.thisWeek }
        : null,
      badgeCount,
      unreadNotifications: unread,
    };
  }

  async issueLinkCode(studentId: Id) {
    const prev = await this.redis.get(`parentlink:student:${studentId}`);
    if (prev) await this.redis.del(`parentlink:code:${prev}`);
    for (let i = 0; i < 10; i++) {
      const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
      const ok = await this.redis.set(`parentlink:code:${code}`, String(studentId), 'EX', LINK_TTL_S, 'NX');
      if (!ok) continue;
      await this.redis.set(`parentlink:student:${studentId}`, code, 'EX', LINK_TTL_S);
      return { code, expiresAt: new Date(Date.now() + LINK_TTL_S * 1000) };
    }
    throw new AppException('INTERNAL_ERROR', 'ساخت کد ممکن نشد. دوباره تلاش کنید.', 500);
  }

  // ---------- parent ----------

  async linkChild(parentId: Id, code: string) {
    const failKey = `parentlink:fail:${parentId}`;
    const fails = Number(await this.redis.get(failKey)) || 0;
    if (fails >= MAX_FAILED_LINKS) {
      throw new AppException('TOO_MANY_ATTEMPTS', 'تلاش‌های ناموفق زیاد بود. یک ساعت دیگر دوباره امتحان کنید.', 429);
    }
    const studentId = await this.redis.getdel(`parentlink:code:${code}`);
    if (!studentId) {
      await this.redis.multi().incr(failKey).expire(failKey, 3600).exec();
      throw new AppException('INVALID_LINK_CODE', 'کد وارد‌شده معتبر نیست یا منقضی شده است.', 422);
    }
    await this.redis.del(`parentlink:student:${studentId}`);
    await this.links.updateOne(
      { parentId: oid(parentId), studentId: oid(studentId) },
      { $setOnInsert: { parentId: oid(parentId), studentId: oid(studentId) } },
      { upsert: true },
    );
    const parent = await this.roster.person(parentId, 'parent');
    this.notifications.notifyQuietly([studentId], {
      type: 'parent_linked',
      title: 'اتصال حساب والدین',
      body: `${parent.name} اکنون پیشرفت و حضور شما را می‌بیند.`,
      link: '/student',
      data: { parentId: String(parentId) },
    });
    return (await this.children(parentId)).find((c) => c.id === studentId)!;
  }

  async children(parentId: Id) {
    const ids = (await this.links.find({ parentId: oid(parentId) }).sort({ createdAt: 1 }).lean()).map((l) => l.studentId);
    const [people, profiles] = await Promise.all([this.roster.people(ids, 'student'), this.insights.profilesOf(ids)]);
    const coaches = await Promise.all(ids.map((id) => this.roster.coachesOf(id)));
    const coachPeople = await this.roster.people(coaches.flat(), 'coach');
    return ids.map((id, i) => {
      const p = people.get(String(id));
      const mine = coaches[i].map((c) => ({ id: String(c), name: coachPeople.get(String(c))?.name ?? '' }));
      return {
        id: String(id),
        name: p?.name ?? '',
        ...(p?.photoFileId ? { photoFileId: p.photoFileId } : {}),
        belt: profiles.get(String(id))?.belt,
        // First coach kept for older clients; `coaches` lists all of them.
        coachId: mine[0]?.id,
        coachName: mine[0]?.name,
        coaches: mine,
      };
    });
  }

  async unlink(parentId: Id, studentId: string) {
    const sid = await this.assertChild(parentId, studentId);
    await this.links.deleteOne({ parentId: oid(parentId), studentId: sid });
  }

  async assertChild(parentId: Id, studentId: string) {
    if (!isValidObjectId(studentId)) throw childNotFound();
    if (!(await this.links.exists({ parentId: oid(parentId), studentId: oid(studentId) }))) throw childNotFound();
    return oid(studentId);
  }

  async childDashboard(parentId: Id, studentId: string) {
    const sid = await this.assertChild(parentId, studentId);
    const today = tehranDate();
    const from = weekStart(today);
    const since = tehranInstant(from, '00:00');
    const [child, profile, coaches, todaySession, week, deltas, newBadges, classes] = await Promise.all([
      this.roster.person(sid, 'student'),
      this.insights.profile(sid),
      this.coaches(sid),
      this.sessions.findOne({ 'attendance.studentId': sid, date: today }).sort({ startsAt: -1 }).lean(),
      this.insights.attendance(sid, { from }),
      this.progressModel.aggregate<{ sum: number }>([
        { $match: { studentId: sid } },
        { $unwind: '$history' },
        { $match: { 'history.at': { $gte: since } } },
        { $group: { _id: null, sum: { $sum: '$history.delta' } } },
      ]),
      this.badgeModel.countDocuments({ studentId: sid, awardedAt: { $gte: since } }),
      this.insights.classesOf(sid),
    ]);
    let todayDto = null;
    if (todaySession) {
      const title = (await this.insights.classTitles([todaySession.classId])).get(String(todaySession.classId)) ?? '';
      todayDto = {
        classTitle: title,
        start: todaySession.start,
        status: todaySession.attendance.find((a) => a.studentId.equals(sid))!.status,
        recordedAt: todaySession.recordedAt,
      };
    }
    return {
      child: { ...child, ...profile },
      today: todayDto,
      week: { attended: week.present + week.late, total: week.present + week.late + week.absent, progressDelta: deltas[0]?.sum ?? 0, newBadges },
      coach: coaches[0] ? brief(coaches[0]) : null,
      coaches: coaches.map(brief),
      nextSession: nextMeeting(classes),
      // Tuition comes with the finance/wallet track.
      tuition: null,
    };
  }

  async childAttendance(parentId: Id, studentId: string) {
    return this.attendance(await this.assertChild(parentId, studentId));
  }

  async childProgress(parentId: Id, studentId: string) {
    return this.progress.listFor(await this.assertChild(parentId, studentId));
  }

  async childBadges(parentId: Id, studentId: string) {
    return this.badges(await this.assertChild(parentId, studentId));
  }

  /** The linked child's programs, same shape as `GET /student/program`. */
  async childPrograms(parentId: Id, studentId: string) {
    return this.programsOf(await this.assertChild(parentId, studentId));
  }
}
