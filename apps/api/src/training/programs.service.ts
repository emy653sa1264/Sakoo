import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, Types, isValidObjectId } from 'mongoose';
import type { z } from 'zod';
import type { ProgramCreateInput, ProgramPatch } from '@seko/shared';
import { TrainingClass, TrainingProgram, TrainingProgramDocument } from './training.schemas.js';
import { PROGRAM_TEMPLATES, findTemplate, type ProgramTemplate } from './templates.js';
import { RosterService, type Id, oid } from './roster.service.js';
import { classNotFound } from './classes.service.js';
import { ReferenceService } from '../reference/reference.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { AppException } from '../common/errors.js';
import { addDays, tehranDate } from './tehran.js';

const programNotFound = () => new AppException('PROGRAM_NOT_FOUND', 'برنامهٔ تمرینی یافت نشد.', 404);
const templateNotFound = () => new AppException('TEMPLATE_NOT_FOUND', 'قالب برنامه یافت نشد.', 404);

/** 1-based week of a program on a date (clamped to the program length). */
export function currentWeek(p: { startsOn: string; weeks: number }, today = tehranDate()) {
  const days = Math.floor((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${p.startsOn}T00:00:00Z`)) / 86_400_000);
  return Math.min(p.weeks, Math.max(1, Math.floor(days / 7) + 1));
}

@Injectable()
export class ProgramsService {
  constructor(
    @InjectModel(TrainingProgram.name) private readonly programs: Model<TrainingProgram>,
    @InjectModel(TrainingClass.name) private readonly classes: Model<TrainingClass>,
    private readonly roster: RosterService,
    private readonly ref: ReferenceService,
    private readonly notifications: NotificationsService,
  ) {}

  templates(disciplineId?: string) {
    return PROGRAM_TEMPLATES.filter((t) => !disciplineId || t.disciplineId === disciplineId).map((t) => this.templateSummary(t));
  }

  template(id: string) {
    const t = findTemplate(id);
    if (!t) throw templateNotFound();
    return { ...this.templateSummary(t), items: t.items };
  }

  private templateSummary(t: ProgramTemplate) {
    const { items, ...rest } = t;
    return { ...rest, disciplineName: this.ref.disciplineName(t.disciplineId) ?? t.disciplineId, itemCount: items.length };
  }

  async create(coachId: Id, input: z.infer<typeof ProgramCreateInput>) {
    let doc: Partial<TrainingProgram>;
    if ('templateId' in input) {
      const t = findTemplate(input.templateId);
      if (!t) throw templateNotFound();
      doc = {
        templateId: t.id,
        title: input.title ?? t.title,
        disciplineId: t.disciplineId,
        level: t.level,
        description: t.description,
        weeks: t.weeks,
        sessionsPerWeek: t.sessionsPerWeek,
        items: t.items as TrainingProgram['items'],
      };
    } else {
      this.checkDiscipline(input.disciplineId);
      doc = { ...input, items: input.items as TrainingProgram['items'] };
    }
    const p = await this.programs.create({ ...doc, coachId: oid(coachId), startsOn: tehranDate() });
    return this.dto(p);
  }

  private checkDiscipline(id?: string) {
    if (id !== undefined && !this.ref.isValidDiscipline(id)) {
      throw new AppException('UNKNOWN_DISCIPLINE', 'رشتهٔ ورزشی انتخاب‌شده معتبر نیست.', 422);
    }
  }

  async list(coachId: Id) {
    const list = await this.programs.find({ coachId: oid(coachId) }).sort({ createdAt: -1 }).exec();
    return list.map((p) => {
      const { items, ...rest } = this.dto(p);
      return { ...rest, itemCount: items.length };
    });
  }

  async find(coachId: Id, id: string): Promise<TrainingProgramDocument> {
    const p = isValidObjectId(id) ? await this.programs.findOne({ _id: id, coachId: oid(coachId) }).exec() : null;
    if (!p) throw programNotFound();
    return p;
  }

  async get(coachId: Id, id: string) {
    return this.dto(await this.find(coachId, id));
  }

  async update(coachId: Id, id: string, patch: z.infer<typeof ProgramPatch>) {
    const p = await this.find(coachId, id);
    this.checkDiscipline(patch.disciplineId);
    const weeks = patch.weeks ?? p.weeks;
    const items = patch.items ?? p.items;
    if (items.some((i) => i.week > weeks)) {
      throw new AppException('ITEM_WEEK_OUT_OF_RANGE', 'هفتهٔ برخی تمرین‌ها از طول برنامه بیشتر است.', 422);
    }
    p.set(patch);
    await p.save();
    await this.notifyAssigned(p, 'برنامهٔ تمرینی به‌روز شد', `برنامهٔ «${p.title}» توسط مربی به‌روز شد.`);
    return this.dto(p);
  }

  async assign(coachId: Id, id: string, input: { studentIds?: string[]; classIds?: string[] }) {
    const p = await this.find(coachId, id);
    const studentIds = input.studentIds?.length ? await this.roster.assertStudentsOf(coachId, input.studentIds) : [];
    const classIds = (input.classIds ?? []).map((c) => {
      if (!isValidObjectId(c)) throw classNotFound();
      return oid(c);
    });
    if (classIds.length) {
      const owned = await this.classes.countDocuments({ _id: { $in: classIds }, coachId: oid(coachId) });
      if (owned !== new Set(classIds.map(String)).size) throw classNotFound();
      // A class follows one program at a time.
      await this.programs.updateMany({ coachId: oid(coachId), _id: { $ne: p._id } }, { $pull: { classIds: { $in: classIds } } });
      await this.classes.updateMany({ _id: { $in: classIds } }, { $set: { programId: p._id } });
    }
    const updated = (await this.programs
      .findOneAndUpdate(
        { _id: p._id },
        { $addToSet: { studentIds: { $each: studentIds }, classIds: { $each: classIds } } },
        { returnDocument: 'after' },
      )
      .exec())!;
    const classStudents = classIds.length
      ? (await this.classes.find({ _id: { $in: classIds } }, { studentIds: 1 }).lean()).flatMap((c) => c.studentIds)
      : [];
    this.notifications.notifyQuietly([...studentIds, ...classStudents], {
      type: 'program_assigned',
      title: 'برنامهٔ تمرینی جدید',
      body: `برنامهٔ «${updated.title}» برای شما تعیین شد.`,
      link: '/student/program',
      data: { programId: updated.id },
    });
    return this.dto(updated);
  }

  /** Students following a program directly or through one of its classes. */
  private async assignedStudents(p: TrainingProgramDocument): Promise<Types.ObjectId[]> {
    const viaClass = p.classIds.length
      ? (await this.classes.find({ _id: { $in: p.classIds } }, { studentIds: 1 }).lean()).flatMap((c) => c.studentIds)
      : [];
    return [...p.studentIds, ...viaClass];
  }

  private async notifyAssigned(p: TrainingProgramDocument, title: string, body: string) {
    this.notifications.notifyQuietly(await this.assignedStudents(p), {
      type: 'program_assigned',
      title,
      body,
      link: '/student/program',
      data: { programId: p.id },
    });
  }

  /** Programs a student follows (direct or via an active class), newest first. */
  async forStudent(studentId: Id) {
    const sid = oid(studentId);
    const classIds = (await this.classes.find({ studentIds: sid, active: true }, { _id: 1 }).lean()).map((c) => c._id);
    return this.programs.find({ $or: [{ studentIds: sid }, { classIds: { $in: classIds } }] }).sort({ updatedAt: -1 }).exec();
  }

  /** Student-facing view: this week's items. */
  studentView(p: TrainingProgramDocument, today = tehranDate()) {
    const week = currentWeek(p, today);
    return {
      id: p.id as string,
      title: p.title,
      disciplineId: p.disciplineId,
      level: p.level,
      weeks: p.weeks,
      sessionsPerWeek: p.sessionsPerWeek,
      currentWeek: week,
      progressPercent: Math.round((week / p.weeks) * 100),
      endsOn: addDays(p.startsOn, p.weeks * 7 - 1),
      thisWeek: p.items.filter((i) => i.week === week).map((i) => this.itemDto(i)),
    };
  }

  private itemDto(i: TrainingProgram['items'][number]) {
    return { id: String(i._id), week: i.week, title: i.title, detail: i.detail, durationMin: i.durationMin };
  }

  dto(p: TrainingProgramDocument) {
    return {
      id: p.id as string,
      templateId: p.templateId,
      title: p.title,
      disciplineId: p.disciplineId,
      disciplineName: this.ref.disciplineName(p.disciplineId) ?? p.disciplineId,
      level: p.level,
      description: p.description,
      weeks: p.weeks,
      sessionsPerWeek: p.sessionsPerWeek,
      startsOn: p.startsOn,
      currentWeek: currentWeek(p),
      assignedStudentCount: p.studentIds.length,
      studentIds: p.studentIds.map(String),
      classIds: p.classIds.map(String),
      items: p.items.map((i) => this.itemDto(i)),
      updatedAt: p.updatedAt,
    };
  }
}
