import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, isValidObjectId } from 'mongoose';
import type { ClassInput, ClassPatch } from '@seko/shared';
import { StudentProfile, TrainingClass, TrainingClassDocument } from './training.schemas.js';
import { RosterService, type Id, oid, type Person } from './roster.service.js';
import { InsightsService } from './insights.service.js';
import { ReferenceService } from '../reference/reference.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { AppException } from '../common/errors.js';

export const classNotFound = () => new AppException('CLASS_NOT_FOUND', 'کلاس یافت نشد.', 404);

@Injectable()
export class ClassesService {
  constructor(
    @InjectModel(TrainingClass.name) private readonly classes: Model<TrainingClass>,
    @InjectModel(StudentProfile.name) private readonly profiles: Model<StudentProfile>,
    private readonly roster: RosterService,
    private readonly insights: InsightsService,
    private readonly ref: ReferenceService,
    private readonly notifications: NotificationsService,
  ) {}

  private checkDiscipline(id: string | undefined) {
    if (id !== undefined && !this.ref.isValidDiscipline(id)) {
      throw new AppException('UNKNOWN_DISCIPLINE', 'رشتهٔ ورزشی انتخاب‌شده معتبر نیست.', 422);
    }
  }

  async create(coachId: Id, input: ClassInput) {
    this.checkDiscipline(input.disciplineId);
    const c = await this.classes.create({ ...input, coachId: oid(coachId) });
    return this.detailDto(c);
  }

  async list(coachId: Id, all = false) {
    const list = await this.classes
      .find({ coachId: oid(coachId), ...(all ? {} : { active: true }) })
      .sort({ createdAt: 1 })
      .exec();
    return list.map((c) => this.dto(c));
  }

  /** The coach's class or 404 (also for another coach's class). */
  async find(coachId: Id, id: string): Promise<TrainingClassDocument> {
    const c = isValidObjectId(id) ? await this.classes.findOne({ _id: id, coachId: oid(coachId) }).exec() : null;
    if (!c) throw classNotFound();
    return c;
  }

  async get(coachId: Id, id: string) {
    return this.detailDto(await this.find(coachId, id));
  }

  async update(coachId: Id, id: string, patch: ClassPatch) {
    await this.find(coachId, id);
    this.checkDiscipline(patch.disciplineId);
    const filter: Record<string, unknown> = { _id: oid(id), coachId: oid(coachId) };
    if (patch.capacity !== undefined) filter.$expr = { $lte: [{ $size: '$studentIds' }, patch.capacity] };
    const c = await this.classes.findOneAndUpdate(filter, { $set: patch }, { returnDocument: 'after' }).exec();
    if (!c) throw new AppException('CAPACITY_BELOW_ENROLLED', 'ظرفیت نمی‌تواند از تعداد هنرجویان فعلی کمتر باشد.', 422);
    return this.detailDto(c);
  }

  async archive(coachId: Id, id: string) {
    const c = await this.find(coachId, id);
    c.active = false;
    await c.save();
  }

  async enroll(coachId: Id, id: string, studentIds: string[]) {
    const before = await this.find(coachId, id);
    const ids = await this.roster.assertStudentsOf(coachId, studentIds);
    const c = await this.classes
      .findOneAndUpdate(
        {
          _id: before._id,
          coachId: oid(coachId),
          $expr: { $lte: [{ $size: { $setUnion: ['$studentIds', ids] } }, '$capacity'] },
        },
        { $addToSet: { studentIds: { $each: ids } } },
        { returnDocument: 'after' },
      )
      .exec();
    if (!c) throw new AppException('CLASS_FULL', 'ظرفیت این کلاس تکمیل است.', 422);
    const added = ids.filter((s) => !before.studentIds.some((x) => x.equals(s)));
    this.notifications.notifyQuietly(added, {
      type: 'class_enrolled',
      title: 'کلاس جدید',
      body: `شما در کلاس «${c.title}» ثبت شدید.`,
      link: '/student/classes',
      data: { classId: c.id },
    });
    return this.detailDto(c);
  }

  async unenroll(coachId: Id, id: string, studentId: string) {
    const c = await this.find(coachId, id);
    if (!isValidObjectId(studentId)) throw classNotFound();
    const updated = await this.classes
      .findOneAndUpdate({ _id: c._id }, { $pull: { studentIds: oid(studentId) } }, { returnDocument: 'after' })
      .exec();
    return this.detailDto(updated!);
  }

  dto(c: TrainingClassDocument) {
    return {
      id: c.id as string,
      title: c.title,
      disciplineId: c.disciplineId,
      disciplineName: this.ref.disciplineName(c.disciplineId) ?? c.disciplineId,
      level: c.level,
      location: c.location,
      schedule: c.schedule.map((s) => ({ weekday: s.weekday, start: s.start, end: s.end })),
      capacity: c.capacity,
      feeToman: c.feeToman,
      studentCount: c.studentIds.length,
      programId: c.programId ? String(c.programId) : undefined,
      active: c.active,
      createdAt: c.createdAt,
    };
  }

  async detailDto(c: TrainingClassDocument) {
    const people = await this.roster.people(c.studentIds, 'student');
    return {
      ...this.dto(c),
      students: c.studentIds.map((s) => {
        const p: Person = people.get(String(s)) ?? { id: String(s), name: '' };
        return { id: p.id, name: p.name, ...(p.photoFileId ? { photoFileId: p.photoFileId } : {}) };
      }),
    };
  }

  // ---- roster views ----

  async students(coachId: Id) {
    const ids = await this.roster.studentIdsOf(coachId);
    const [people, classes, attendance, profiles] = await Promise.all([
      this.roster.people(ids, 'student'),
      this.classes.find({ coachId: oid(coachId), active: true, studentIds: { $in: ids } }, { title: 1, studentIds: 1 }).lean(),
      this.insights.attendanceByStudent(ids, { coachId }),
      this.insights.profilesOf(ids),
    ]);
    return ids
      .map((id) => {
        const key = String(id);
        const p = people.get(key)!;
        return {
          id: key,
          name: p.name,
          ...(p.photoFileId ? { photoFileId: p.photoFileId } : {}),
          belt: profiles.get(key)?.belt,
          level: profiles.get(key)?.level,
          classes: classes.filter((c) => c.studentIds.some((s) => s.equals(id))).map((c) => ({ id: String(c._id), title: c.title })),
          attendanceRate: attendance.get(key)!.rate,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'fa'));
  }

  async student(coachId: Id, studentId: string) {
    const sid = await this.roster.assertStudentOf(coachId, studentId);
    const [person, profile, classes, skills, badges, attendance, recent] = await Promise.all([
      this.roster.person(sid, 'student'),
      this.insights.profile(sid),
      this.classes.find({ coachId: oid(coachId), studentIds: sid, active: true }, { title: 1 }).lean(),
      this.insights.skills(sid),
      this.insights.badges(sid),
      this.insights.attendance(sid, { coachId }),
      this.insights.recentAttendance(sid),
    ]);
    return {
      ...person,
      ...profile,
      classes: classes.map((c) => ({ id: String(c._id), title: c.title })),
      skills,
      badges,
      attendance: { ...attendance, recent },
    };
  }

  async updateStudent(coachId: Id, studentId: string, patch: { belt?: string; level?: string }) {
    const sid = await this.roster.assertStudentOf(coachId, studentId);
    const p = await this.profiles
      .findOneAndUpdate({ studentId: sid }, { $set: patch }, { upsert: true, returnDocument: 'after' })
      .lean();
    return { id: String(sid), belt: p!.belt, level: p!.level };
  }
}
