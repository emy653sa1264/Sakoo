import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, Types } from 'mongoose';
import type { AttendanceStatus } from '@seko/shared';
import { Badge, ClassSession, SkillProgress, StudentProfile, TrainingClass } from './training.schemas.js';
import { type Id, oid } from './roster.service.js';

export interface AttendanceSummary {
  present: number;
  late: number;
  absent: number;
  /** (present + late) / marks, 0-100 rounded; null when nothing is recorded. */
  rate: number | null;
}

export const rateOf = (attended: number, total: number) => (total ? Math.round((attended / total) * 100) : null);

/** Read models shared by the coach, student and parent views of one student. */
@Injectable()
export class InsightsService {
  constructor(
    @InjectModel(TrainingClass.name) private readonly classes: Model<TrainingClass>,
    @InjectModel(ClassSession.name) private readonly sessions: Model<ClassSession>,
    @InjectModel(SkillProgress.name) private readonly progress: Model<SkillProgress>,
    @InjectModel(Badge.name) private readonly badgeModel: Model<Badge>,
    @InjectModel(StudentProfile.name) private readonly profiles: Model<StudentProfile>,
  ) {}

  /** Attendance counts per student, optionally from a Tehran date (inclusive) and limited to a coach. */
  async attendanceByStudent(studentIds: Id[], opts: { from?: string; to?: string; coachId?: Id } = {}) {
    const ids = studentIds.map(oid);
    const match: Record<string, unknown> = { 'attendance.studentId': { $in: ids } };
    if (opts.coachId) match.coachId = oid(opts.coachId);
    if (opts.from || opts.to) match.date = { ...(opts.from ? { $gte: opts.from } : {}), ...(opts.to ? { $lte: opts.to } : {}) };
    const rows = await this.sessions.aggregate<{ _id: { s: Types.ObjectId; st: AttendanceStatus }; n: number }>([
      { $match: match },
      { $unwind: '$attendance' },
      { $match: { 'attendance.studentId': { $in: ids } } },
      { $group: { _id: { s: '$attendance.studentId', st: '$attendance.status' }, n: { $sum: 1 } } },
    ]);
    const out = new Map<string, AttendanceSummary>();
    for (const id of ids) out.set(String(id), { present: 0, late: 0, absent: 0, rate: null });
    for (const r of rows) out.get(String(r._id.s))![r._id.st] = r.n;
    for (const s of out.values()) s.rate = rateOf(s.present + s.late, s.present + s.late + s.absent);
    return out;
  }

  async attendance(studentId: Id, opts: { from?: string; to?: string; coachId?: Id } = {}): Promise<AttendanceSummary> {
    return (await this.attendanceByStudent([studentId], opts)).get(String(studentId))!;
  }

  /** Most recent attendance marks of a student. */
  async recentAttendance(studentId: Id, limit = 10) {
    const sid = oid(studentId);
    const list = await this.sessions
      .find({ 'attendance.studentId': sid })
      .sort({ startsAt: -1 })
      .limit(limit)
      .lean();
    const titles = await this.classTitles(list.map((s) => s.classId));
    return list.map((s) => ({
      sessionId: String(s._id),
      classId: String(s.classId),
      classTitle: titles.get(String(s.classId)) ?? '',
      date: s.date,
      start: s.start,
      status: s.attendance.find((a) => a.studentId.equals(sid))!.status,
    }));
  }

  async classTitles(ids: Types.ObjectId[]) {
    const list = await this.classes.find({ _id: { $in: ids } }, { title: 1 }).lean();
    return new Map(list.map((c) => [String(c._id), c.title]));
  }

  classesOf(studentId: Id) {
    return this.classes.find({ studentIds: oid(studentId), active: true }).sort({ createdAt: 1 }).exec();
  }

  async skills(studentId: Id) {
    const list = await this.progress.find({ studentId: oid(studentId) }).sort({ value: -1, skillKey: 1 }).lean();
    return list.map((p) => ({
      skillKey: p.skillKey,
      skillName: p.skillName,
      value: p.value,
      lastDelta: p.history.at(-1)?.delta ?? 0,
      updatedAt: p.updatedAt,
    }));
  }

  async badges(studentId: Id) {
    const list = await this.badgeModel.find({ studentId: oid(studentId) }).sort({ awardedAt: -1 }).lean();
    return list.map((b) => ({ id: String(b._id), key: b.key, kind: b.kind, title: b.title, awardedAt: b.awardedAt }));
  }

  async profile(studentId: Id) {
    const p = await this.profiles.findOne({ studentId: oid(studentId) }).lean();
    return { belt: p?.belt, level: p?.level };
  }

  async profilesOf(studentIds: Id[]) {
    const list = await this.profiles.find({ studentId: { $in: studentIds.map(oid) } }).lean();
    return new Map(list.map((p) => [String(p.studentId), { belt: p.belt, level: p.level }]));
  }
}
