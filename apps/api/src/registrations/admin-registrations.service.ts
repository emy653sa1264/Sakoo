import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, Types, isValidObjectId } from 'mongoose';
import { randomInt } from 'node:crypto';
import { ApplicantRole, ApplicationItemKey, RegistrationStatus, normalizePersianText, toAsciiDigits } from '@seko/shared';
import { Application, ApplicationDocument } from './application.schema.js';
import { RegistrationsService, escapeRegex, fileIdsOf, toApplicationDto } from './registrations.service.js';
import { User, UserDocument } from '../users/user.schema.js';
import { UsersService } from '../users/users.service.js';
import { FilesService } from '../files/files.service.js';
import { toFileDto } from '../files/file.schema.js';
import { ReferenceService } from '../reference/reference.service.js';
import { AppException } from '../common/errors.js';

/** Documents each role must provide (the "۲ از ۲" column on board 06). */
export const REQUIRED_DOCS: Record<ApplicantRole, ApplicationItemKey[]> = {
  coach: ['photo', 'certificate'],
  student: ['photo'],
  club_manager: ['photo', 'license'],
  parent: [],
  legal_entity: ['photo', 'appointment'],
};

export interface AdminListQuery {
  status?: RegistrationStatus;
  role?: ApplicantRole;
  provinceId?: string;
  disciplineId?: string;
  q?: string;
  sort: 'oldest' | 'newest';
  page: number;
  limit: number;
}

const HOUR = 3_600_000;

@Injectable()
export class AdminRegistrationsService {
  constructor(
    @InjectModel(Application.name) private readonly applications: Model<Application>,
    @InjectModel(User.name) private readonly userModel: Model<User>,
    private readonly registrations: RegistrationsService,
    private readonly users: UsersService,
    private readonly files: FilesService,
    private readonly ref: ReferenceService,
  ) {}

  async list(query: AdminListQuery) {
    const base: Record<string, unknown> = {};
    if (query.role) base.role = query.role;
    if (query.provinceId) base['data.provinceId'] = query.provinceId;
    if (query.disciplineId) base.$or = [{ 'data.disciplines': query.disciplineId }, { 'data.disciplineId': query.disciplineId }];
    if (query.q?.trim()) {
      const q = query.q.trim();
      const digits = toAsciiDigits(q);
      const textMatch = [
        { searchName: { $regex: escapeRegex(normalizePersianText(q)) } },
        { trackingCode: digits },
        { 'data.nationalId': digits },
      ];
      base.$and = [{ $or: textMatch }];
    }
    const filter = query.status ? { ...base, status: query.status } : base;
    const [items, total, grouped] = await Promise.all([
      this.applications
        .find(filter)
        .sort({ submittedAt: query.sort === 'oldest' ? 1 : -1 })
        .skip((query.page - 1) * query.limit)
        .limit(query.limit)
        .exec(),
      this.applications.countDocuments(filter),
      this.applications.aggregate<{ _id: RegistrationStatus; n: number }>([{ $match: base }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    ]);
    const counts = { pending: 0, correction_required: 0, approved: 0, rejected: 0 };
    grouped.forEach((g) => (counts[g._id] = g.n));
    const now = Date.now();
    return {
      items: items.map((a) => {
        const d = a.data as Record<string, any>;
        const required = REQUIRED_DOCS[a.role];
        return {
          id: a.id,
          name: a.searchName,
          trackingCode: a.trackingCode,
          role: a.role,
          city: d.cityId ? this.ref.cityName(d.cityId) ?? '' : '',
          photoFileId: d.photoFileId,
          docsRequired: required.length,
          docsProvided: required.filter((k) => a.items.some((i) => i.key === k && i.status !== 'rejected')).length,
          waitingHours: Math.floor((now - a.submittedAt.getTime()) / HOUR),
          status: a.status,
        };
      }),
      total,
      counts,
    };
  }

  async stats() {
    const now = new Date();
    const startOfDay = new Date(now);
    startOfDay.setHours(0, 0, 0, 0);
    const weekAgo = new Date(now.getTime() - 7 * 24 * HOUR);
    const [pending, pendingOver48h, approvedToday, awaitingCorrection, unreadable, review, byRole] = await Promise.all([
      this.applications.countDocuments({ status: 'pending' }),
      this.applications.countDocuments({ status: 'pending', submittedAt: { $lt: new Date(now.getTime() - 48 * HOUR) } }),
      this.applications.countDocuments({ status: 'approved', decidedAt: { $gte: startOfDay } }),
      this.applications.countDocuments({ status: 'correction_required' }),
      this.applications.aggregate<{ n: number }>([
        { $match: { status: 'correction_required' } },
        { $unwind: '$items' },
        { $match: { 'items.status': 'rejected', 'items.key': { $ne: 'personal' } } },
        { $count: 'n' },
      ]),
      this.applications.aggregate<{ avg: number }>([
        { $match: { decidedAt: { $gte: weekAgo } } },
        { $group: { _id: null, avg: { $avg: { $subtract: ['$decidedAt', '$submittedAt'] } } } },
      ]),
      this.applications.aggregate<{ _id: ApplicantRole; n: number }>([
        { $match: { createdAt: { $gte: weekAgo } } },
        { $group: { _id: '$role', n: { $sum: 1 } } },
      ]),
    ]);
    const byRoleThisWeek: Record<ApplicantRole, number> = { student: 0, parent: 0, coach: 0, club_manager: 0, legal_entity: 0 };
    byRole.forEach((r) => (byRoleThisWeek[r._id] = r.n));
    return {
      pending,
      pendingOver48h,
      approvedToday,
      avgReviewMinutes: Math.round((review[0]?.avg ?? 0) / 60_000),
      awaitingCorrection,
      unreadableDocs: unreadable[0]?.n ?? 0,
      byRoleThisWeek,
    };
  }

  async detail(id: string) {
    const app = await this.find(id);
    const d = app.data as Record<string, any>;
    const files = await this.files.findMany(fileIdsOf(d));
    const owner = await this.userModel.findById(app.userId).exec();
    return {
      ...toApplicationDto(app),
      mobile: owner?.mobile,
      provinceName: d.provinceId ? this.ref.provinceName(d.provinceId) : undefined,
      cityName: d.cityId ? this.ref.cityName(d.cityId) : undefined,
      disciplineNames: ((d.disciplines as string[] | undefined) ?? (d.disciplineId ? [d.disciplineId] : [])).map(
        (x) => this.ref.disciplineName(x) ?? x,
      ),
      files: files.map(toFileDto),
    };
  }

  async approve(id: string, admin: UserDocument) {
    const app = await this.findPending(id);
    const coachCode = app.role === 'coach' ? await this.uniqueCoachCode() : undefined;
    this.decide(app, 'approved', admin);
    app.items.forEach((i) => (i.status = 'ok'));
    await app.save();
    await this.users.addOrUpdateRole(app.userId, { role: app.role, status: 'approved', applicationId: app._id, coachCode });
    this.registrations.emit(app);
    return toApplicationDto(app);
  }

  async reject(id: string, admin: UserDocument, message: string) {
    const app = await this.findPending(id);
    this.decide(app, 'rejected', admin, message);
    await app.save();
    await this.users.addOrUpdateRole(app.userId, { role: app.role, status: 'rejected', applicationId: app._id });
    this.registrations.emit(app);
    return toApplicationDto(app);
  }

  async requestCorrection(id: string, admin: UserDocument, message: string, items: { key: ApplicationItemKey; note?: string }[]) {
    const app = await this.findPending(id);
    const flagged = new Map(items.map((i) => [i.key, i.note]));
    if (![...flagged.keys()].every((k) => app.items.some((i) => i.key === k))) {
      throw new AppException('UNKNOWN_ITEM', 'بخش انتخاب‌شده در این درخواست وجود ندارد.', 400);
    }
    app.items.forEach((i) => {
      i.status = flagged.has(i.key) ? 'rejected' : 'ok';
      i.note = flagged.get(i.key);
    });
    this.decide(app, 'correction_required', admin, message);
    await app.save();
    await this.users.addOrUpdateRole(app.userId, { role: app.role, status: 'correction_required', applicationId: app._id });
    this.registrations.emit(app);
    return toApplicationDto(app);
  }

  private decide(app: ApplicationDocument, status: RegistrationStatus, admin: UserDocument, message?: string) {
    app.status = status;
    app.adminMessage = message;
    app.decidedAt = new Date();
    app.decidedBy = admin._id;
    app.history.push({ status, at: new Date(), by: admin._id, note: message });
  }

  private async find(id: string): Promise<ApplicationDocument> {
    const app = isValidObjectId(id) ? await this.applications.findById(id) : null;
    if (!app) throw new AppException('APPLICATION_NOT_FOUND', 'درخواست یافت نشد.', 404);
    return app;
  }

  private async findPending(id: string): Promise<ApplicationDocument> {
    const app = await this.find(id);
    if (app.status !== 'pending') throw new AppException('NOT_PENDING', 'این درخواست قبلاً بررسی شده است.', 409);
    return app;
  }

  private async uniqueCoachCode(): Promise<string> {
    for (let i = 0; i < 50; i++) {
      const code = String(randomInt(1000, 10000));
      if (!(await this.userModel.exists({ 'roles.coachCode': code }))) return code;
    }
    throw new AppException('INTERNAL_ERROR', 'ساخت کد مربی ممکن نشد.', 500);
  }
}

export type { Types };
