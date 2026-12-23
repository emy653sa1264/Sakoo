import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { type Model, Types, isValidObjectId } from 'mongoose';
import type { AttendanceInput, AttendanceStatus } from '@seko/shared';
import { ClassSession, ClassSessionDocument, ParentLink, TrainingClass } from './training.schemas.js';
import { ClassesService } from './classes.service.js';
import { RosterService, type Id, oid } from './roster.service.js';
import { InsightsService } from './insights.service.js';
import { BadgesService } from './badges.service.js';
import { DomainEvents, type GameActivityEvent } from '../notifications/domain-events.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { AppException } from '../common/errors.js';
import { tehranDate, tehranInstant, weekdayOf } from './tehran.js';

const sessionNotFound = () => new AppException('SESSION_NOT_FOUND', 'جلسه یافت نشد.', 404);

const STATUS_FA: Record<AttendanceStatus, string> = { present: 'حاضر', late: 'با تأخیر حاضر', absent: 'غایب' };

export function countMarks(marks: { status: AttendanceStatus }[]) {
  const counts = { present: 0, late: 0, absent: 0 };
  for (const m of marks) counts[m.status]++;
  return counts;
}

@Injectable()
export class SessionsService {
  private readonly log = new Logger(SessionsService.name);

  constructor(
    @InjectModel(ClassSession.name) private readonly sessions: Model<ClassSession>,
    @InjectModel(TrainingClass.name) private readonly classModel: Model<TrainingClass>,
    @InjectModel(ParentLink.name) private readonly parentLinks: Model<ParentLink>,
    private readonly classes: ClassesService,
    private readonly roster: RosterService,
    private readonly insights: InsightsService,
    private readonly badges: BadgesService,
    private readonly notifications: NotificationsService,
    private readonly events: EventEmitter2,
  ) {}

  /** The coach's agenda for a Tehran date: scheduled classes merged with sessions already opened. */
  async day(coachId: Id, date = tehranDate()) {
    const wd = weekdayOf(date);
    const [classes, sessions] = await Promise.all([
      this.classModel.find({ coachId: oid(coachId), active: true }).lean(),
      this.sessions.find({ coachId: oid(coachId), date }).lean(),
    ]);
    const byClass = new Map(sessions.map((s) => [String(s.classId), s]));
    const items: {
      classId: string;
      classTitle: string;
      location?: string;
      level?: string;
      start: string;
      end: string;
      studentCount: number;
      sessionId: string | null;
      recorded: boolean;
      counts: ReturnType<typeof countMarks> | null;
    }[] = [];
    for (const c of classes) {
      const s = byClass.get(String(c._id));
      const slot = c.schedule.find((x) => x.weekday === wd);
      if (!s && !slot) continue;
      items.push({
        classId: String(c._id),
        classTitle: c.title,
        location: c.location,
        level: c.level,
        start: s?.start ?? slot!.start,
        end: s?.end ?? slot!.end,
        studentCount: c.studentIds.length,
        sessionId: s ? String(s._id) : null,
        recorded: !!s?.recordedAt,
        counts: s?.recordedAt ? countMarks(s.attendance) : null,
      });
    }
    items.sort((a, b) => a.start.localeCompare(b.start));
    return { date, items };
  }

  /** Opens (or returns) the session of a class on a date; times default to the class schedule. */
  async open(coachId: Id, classId: string, input: { date: string; start?: string; end?: string }) {
    const c = await this.classes.find(coachId, classId);
    const slot = c.schedule.find((x) => x.weekday === weekdayOf(input.date));
    const start = input.start ?? slot?.start;
    const end = input.end ?? slot?.end;
    if (!start || !end) throw new AppException('NO_CLASS_ON_DATE', 'این کلاس در تاریخ انتخاب‌شده برنامه‌ای ندارد. ساعت جلسه را وارد کنید.', 422);
    const s = await this.sessions
      .findOneAndUpdate(
        { classId: c._id, date: input.date },
        { $setOnInsert: { coachId: c.coachId, start, end, startsAt: tehranInstant(input.date, start), attendance: [] } },
        { upsert: true, returnDocument: 'after' },
      )
      .exec();
    return this.detailDto(s!);
  }

  async listForClass(coachId: Id, classId: string, range: { from?: string; to?: string }) {
    const c = await this.classes.find(coachId, classId);
    const date = { ...(range.from ? { $gte: range.from } : {}), ...(range.to ? { $lte: range.to } : {}) };
    const list = await this.sessions
      .find({ classId: c._id, ...(range.from || range.to ? { date } : {}) })
      .sort({ startsAt: -1 })
      .limit(200)
      .exec();
    return list.map((s) => this.dto(s));
  }

  private async find(coachId: Id, id: string): Promise<ClassSessionDocument> {
    const s = isValidObjectId(id) ? await this.sessions.findOne({ _id: id, coachId: oid(coachId) }).exec() : null;
    if (!s) throw sessionNotFound();
    return s;
  }

  async get(coachId: Id, id: string) {
    return this.detailDto(await this.find(coachId, id));
  }

  async record(coachId: Id, id: string, input: AttendanceInput) {
    const s = await this.find(coachId, id);
    if (s.date > tehranDate()) throw new AppException('SESSION_IN_FUTURE', 'حضور و غیاب جلسه‌های آینده را نمی‌توان ثبت کرد.', 422);
    const c = await this.classModel.findById(s.classId).lean();
    const enrolled = new Set((c?.studentIds ?? []).map(String));
    // Students already marked stay valid even if they left the class since.
    s.attendance.forEach((a) => enrolled.add(String(a.studentId)));
    if (!input.records.every((r) => enrolled.has(r.studentId))) {
      throw new AppException('STUDENT_NOT_IN_CLASS', 'این هنرجو در این کلاس ثبت‌نام نشده است.', 422);
    }
    const incoming = new Map(input.records.map((r) => [r.studentId, r.status]));
    const prior = new Map(s.attendance.map((a) => [String(a.studentId), a.status]));
    const merged = [
      ...s.attendance.filter((a) => !incoming.has(String(a.studentId))).map((a) => ({ studentId: a.studentId, status: a.status })),
      ...input.records.map((r) => ({ studentId: oid(r.studentId), status: r.status })),
    ];
    const updated = await this.sessions
      .findOneAndUpdate({ _id: s._id }, { $set: { attendance: merged, recordedAt: new Date() } }, { returnDocument: 'after' })
      .exec();
    const changed = input.records.filter((r) => prior.get(r.studentId) !== r.status);
    for (const r of changed) {
      this.events.emit(DomainEvents.GameActivity, { userId: r.studentId, kind: 'attendance', ref: s.id as string, day: s.date, undo: r.status === 'absent' } satisfies GameActivityEvent);
    }
    this.afterRecord(c?.title ?? '', updated!, changed).catch((e) => this.log.error(`after attendance failed: ${e}`));
    return this.detailDto(updated!);
  }

  /** Notifies students and their linked parents; awards attendance milestones. */
  private async afterRecord(classTitle: string, s: ClassSessionDocument, changed: { studentId: string; status: AttendanceStatus }[]) {
    if (!changed.length) return;
    const ids = changed.map((r) => oid(r.studentId));
    const [people, links] = await Promise.all([
      this.roster.people(ids, 'student'),
      this.parentLinks.find({ studentId: { $in: ids } }).lean(),
    ]);
    for (const r of changed) {
      const name = people.get(r.studentId)?.name.split(' ')[0] ?? '';
      const data = { sessionId: s.id, classId: String(s.classId), status: r.status, studentId: r.studentId };
      await this.notifications.notify(r.studentId, {
        type: 'attendance_recorded',
        title: 'حضور و غیاب ثبت شد',
        body: `وضعیت شما در جلسهٔ «${classTitle}»: ${STATUS_FA[r.status]}.`,
        link: '/student/attendance',
        data,
      });
      const parents = links.filter((l) => String(l.studentId) === r.studentId).map((l) => l.parentId);
      await this.notifications.notifyMany(parents, {
        type: 'attendance_recorded',
        title: r.status === 'absent' ? `${name} امروز غایب بود` : `${name} امروز سر کلاس ${STATUS_FA[r.status]} بود`,
        body: `کلاس «${classTitle}» · ساعت ${s.start}`,
        link: '/parent',
        data,
      });
      if (r.status !== 'absent') await this.badges.checkAttendanceMilestones(r.studentId);
    }
  }

  dto(s: ClassSessionDocument) {
    return {
      id: s.id as string,
      classId: String(s.classId),
      date: s.date,
      start: s.start,
      end: s.end,
      startsAt: s.startsAt,
      recorded: !!s.recordedAt,
      recordedAt: s.recordedAt,
      counts: countMarks(s.attendance),
    };
  }

  async detailDto(s: ClassSessionDocument) {
    const c = await this.classModel.findById(s.classId).lean();
    const ids: Types.ObjectId[] = [...(c?.studentIds ?? [])];
    for (const a of s.attendance) if (!ids.some((x) => x.equals(a.studentId))) ids.push(a.studentId);
    const [people, rates, streaks] = await Promise.all([
      this.roster.people(ids, 'student'),
      this.insights.attendanceByStudent(ids, { coachId: s.coachId }),
      this.absentStreaks(s.coachId, ids),
    ]);
    const marks = new Map(s.attendance.map((a) => [String(a.studentId), a.status]));
    return {
      ...this.dto(s),
      classTitle: c?.title ?? '',
      location: c?.location,
      students: ids.map((id) => {
        const key = String(id);
        const p = people.get(key);
        return {
          id: key,
          name: p?.name ?? '',
          ...(p?.photoFileId ? { photoFileId: p.photoFileId } : {}),
          status: marks.get(key) ?? null,
          attendanceRate: rates.get(key)!.rate,
          absentStreak: streaks.get(key) ?? 0,
        };
      }),
    };
  }

  /** Consecutive most recent absences per student (in this coach's sessions). */
  async absentStreaks(coachId: Id, studentIds: Types.ObjectId[]) {
    const rows = await this.sessions.aggregate<{ _id: Types.ObjectId; marks: AttendanceStatus[] }>([
      { $match: { coachId: oid(coachId), 'attendance.studentId': { $in: studentIds } } },
      { $sort: { startsAt: -1 } },
      { $unwind: '$attendance' },
      { $match: { 'attendance.studentId': { $in: studentIds } } },
      { $group: { _id: '$attendance.studentId', marks: { $push: '$attendance.status' } } },
    ]);
    const out = new Map<string, number>();
    for (const r of rows) {
      const firstNonAbsent = r.marks.findIndex((m) => m !== 'absent');
      out.set(String(r._id), firstNonAbsent === -1 ? r.marks.length : firstNonAbsent);
    }
    return out;
  }
}
