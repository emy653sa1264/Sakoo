import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, Types, isValidObjectId } from 'mongoose';
import { randomInt } from 'node:crypto';
import { ApplicantRole, ApplicationItemKey, RegistrationStatus, normalizePersianText, toAsciiDigits, toPersianDigits } from '@seko/shared';
import { Application, ApplicationDocument, ApplicationItem } from './application.schema.js';
import { RegistrationsService, escapeRegex, fileIdsOf, toApplicationDto } from './registrations.service.js';
import { User, UserDocument } from '../users/user.schema.js';
import { UsersService } from '../users/users.service.js';
import { FilesService } from '../files/files.service.js';
import { toFileDto } from '../files/file.schema.js';
import { ReferenceService } from '../reference/reference.service.js';
import { AppException } from '../common/errors.js';
import { StoresService } from '../shop/stores.service.js';
import { tehranDate, tehranInstant } from '../training/tehran.js';

/** Documents each role must provide (the "۲ از ۲" column on board 06). */
export const REQUIRED_DOCS: Record<ApplicantRole, ApplicationItemKey[]> = {
  coach: ['photo', 'certificate'],
  student: ['photo'],
  club_manager: ['photo', 'license'],
  parent: [],
  legal_entity: ['photo', 'appointment'],
  seller: ['photo'],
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

/** Sport ids an application refers to (coach: up to three; parent: one). */
const disciplineIdsOf = (d: Record<string, unknown>): string[] =>
  (d.disciplines as string[] | undefined) ?? (d.disciplineId ? [d.disciplineId as string] : []);

@Injectable()
export class AdminRegistrationsService {
  constructor(
    @InjectModel(Application.name) private readonly applications: Model<Application>,
    @InjectModel(User.name) private readonly userModel: Model<User>,
    private readonly registrations: RegistrationsService,
    private readonly users: UsersService,
    private readonly files: FilesService,
    private readonly ref: ReferenceService,
    private readonly stores: StoresService,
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
    // «امروز» is the Tehran calendar day, whatever the server's time zone.
    const startOfDay = tehranInstant(tehranDate(now), '00:00');
    const weekAgo = new Date(now.getTime() - 7 * 24 * HOUR);
    const [pending, pendingOver48h, approvedToday, awaitingCorrection, unreadable, review, byRole, pendingWithdrawals] = await Promise.all([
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
      this.applications.aggregate<{ avg: number; n: number }>([
        { $match: { decidedAt: { $gte: weekAgo }, status: { $in: ['approved', 'rejected', 'correction_required'] } } },
        { $group: { _id: null, avg: { $avg: { $subtract: ['$decidedAt', '$submittedAt'] } }, n: { $sum: 1 } } },
      ]),
      this.applications.aggregate<{ _id: ApplicantRole; n: number }>([
        { $match: { createdAt: { $gte: weekAgo } } },
        { $group: { _id: '$role', n: { $sum: 1 } } },
      ]),
      // Admin nav badge «برداشت‌ها» (read directly: the wallet module is not a dependency here).
      this.applications.db.collection('withdrawals').countDocuments({ status: 'pending' }),
    ]);
    const byRoleThisWeek: Record<ApplicantRole, number> = { student: 0, parent: 0, coach: 0, club_manager: 0, legal_entity: 0, seller: 0 };
    byRole.forEach((r) => (byRoleThisWeek[r._id] = r.n));
    return {
      pending,
      pendingOver48h,
      approvedToday,
      avgReviewMinutes: Math.round((review[0]?.avg ?? 0) / 60_000),
      reviewedThisWeek: review[0]?.n ?? 0,
      pendingWithdrawals,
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
      disciplineNames: disciplineIdsOf(d).map(
        (x) => `${this.ref.disciplineName(x) ?? x}${this.ref.isPendingDiscipline(x) ? ' (پیشنهاد جدید)' : ''}`,
      ),
      files: files.map(toFileDto),
    };
  }

  async approve(id: string, admin: UserDocument) {
    const before = await this.findPending(id);
    const items = before.items.map((i) => ({ key: i.key, status: 'ok' as const }));
    const app = await this.transition(before, 'approved', admin, undefined, items);
    try {
      // Documents checked: the national id now belongs to this account (one person = one account).
      const nationalId = (app.data as Record<string, unknown>).nationalId;
      if (typeof nationalId === 'string' && nationalId) await this.bindNationalId(app, nationalId);
      const birthDate = (app.data as Record<string, unknown>).birthDate;
      if (app.role === 'student' && typeof birthDate === 'string') await this.userModel.updateOne({ _id: app.userId }, { $set: { birthDate } });
      if (app.role === 'coach') {
        await this.approveCoachRole(app);
        await this.files.publishPhotos([String((app.data as Record<string, unknown>).photoFileId)]);
      } else {
        if (app.role === 'seller') await this.createStore(app);
        await this.users.addOrUpdateRole(app.userId, { role: app.role, status: 'approved', applicationId: app._id });
      }
      // Sports the applicant suggested become public once their application is approved.
      await this.ref.approveDisciplines(disciplineIdsOf(app.data as Record<string, unknown>));
    } catch (e) {
      await this.revert(app, before);
      throw e;
    }
    this.registrations.emit(app);
    return toApplicationDto(app);
  }

  async reject(id: string, admin: UserDocument, message: string) {
    const before = await this.findPending(id);
    const app = await this.transition(before, 'rejected', admin, message, before.items);
    await this.writeRoleOrRevert(app, before, 'rejected');
    this.registrations.emit(app);
    return toApplicationDto(app);
  }

  async requestCorrection(id: string, admin: UserDocument, message: string, flaggedItems: { key: ApplicationItemKey; note?: string }[]) {
    const before = await this.findPending(id);
    const flagged = new Map(flaggedItems.map((i) => [i.key, i.note]));
    if (![...flagged.keys()].every((k) => before.items.some((i) => i.key === k))) {
      throw new AppException('UNKNOWN_ITEM', 'بخش انتخاب‌شده در این درخواست وجود ندارد.', 400);
    }
    const items = before.items.map((i) => ({
      key: i.key,
      status: flagged.has(i.key) ? ('rejected' as const) : ('ok' as const),
      ...(flagged.get(i.key) ? { note: flagged.get(i.key) } : {}),
    }));
    const app = await this.transition(before, 'correction_required', admin, message, items);
    await this.writeRoleOrRevert(app, before, 'correction_required');
    this.registrations.emit(app);
    return toApplicationDto(app);
  }

  /** Atomically moves a still-pending application to `status`; a concurrent decision gets 409. */
  private async transition(
    before: ApplicationDocument,
    status: RegistrationStatus,
    admin: UserDocument,
    message: string | undefined,
    items: ApplicationItem[],
  ): Promise<ApplicationDocument> {
    const now = new Date();
    const app = await this.applications.findOneAndUpdate(
      { _id: before._id, status: 'pending' },
      {
        $set: { status, open: status === 'correction_required', items, adminMessage: message, decidedAt: now, decidedBy: admin._id },
        $push: { history: { status, at: now, by: admin._id, ...(message ? { note: message } : {}) } },
      },
      { new: true },
    );
    if (!app) throw notPending();
    return app;
  }

  /** Compensates a transition whose follow-up write failed, so the request goes back to the queue. */
  private async revert(app: ApplicationDocument, before: ApplicationDocument) {
    await this.applications.updateOne(
      { _id: app._id, status: app.status },
      {
        $set: { status: 'pending', open: true, items: before.items, adminMessage: before.adminMessage },
        $unset: { decidedAt: 1, decidedBy: 1 },
        $pop: { history: 1 },
      },
    );
  }

  private async writeRoleOrRevert(app: ApplicationDocument, before: ApplicationDocument, status: RegistrationStatus) {
    try {
      await this.users.addOrUpdateRole(app.userId, { role: app.role, status, applicationId: app._id });
    } catch (e) {
      await this.revert(app, before);
      throw e;
    }
  }

  /** The user-facing refusals reworded for the reviewer; the application stays in the queue (approve reverts). */
  private async bindNationalId(app: ApplicationDocument, nationalId: string) {
    try {
      await this.users.bindNationalId(app.userId, nationalId);
    } catch (e) {
      if (e instanceof AppException && e.code === 'NATIONAL_ID_IN_USE') {
        const holder = await this.userModel.findOne({ nationalId }, { mobile: 1 }).lean();
        throw new AppException(
          'NATIONAL_ID_IN_USE',
          `کد ملی این درخواست به حساب دیگری${holder ? ` (${toPersianDigits(holder.mobile)})` : ''} تعلق دارد؛ درخواست تأیید نشد.`,
          409,
        );
      }
      if (e instanceof AppException && e.code === 'NATIONAL_ID_MISMATCH') {
        throw new AppException('NATIONAL_ID_MISMATCH', 'کد ملی این درخواست با کد ملی ثبت‌شده در حساب متقاضی یکی نیست؛ درخواست تأیید نشد.', 422);
      }
      throw e;
    }
  }

  /** An approved seller gets their store; the application photo becomes its (public) logo. */
  private async createStore(app: ApplicationDocument) {
    const d = app.data as Record<string, unknown>;
    const logo = typeof d.photoFileId === 'string' ? d.photoFileId : undefined;
    if (logo) await this.files.publishPhotos([logo]);
    await this.stores.createFor({
      ownerId: app.userId,
      name: String(d.storeName),
      description: typeof d.storeDescription === 'string' ? d.storeDescription : '',
      logoFileId: logo,
      provinceId: String(d.provinceId),
      cityId: String(d.cityId),
    });
  }

  /** Writes the approved coach role with a fresh unique 4-digit code, retrying on a code collision. */
  private async approveCoachRole(app: ApplicationDocument) {
    for (let i = 0; i < 20; i++) {
      const coachCode = String(randomInt(1000, 10000));
      if (await this.userModel.exists({ 'roles.coachCode': coachCode })) continue;
      try {
        await this.users.addOrUpdateRole(app.userId, { role: 'coach', status: 'approved', applicationId: app._id, coachCode });
        return;
      } catch (e: any) {
        if (e?.code !== 11000) throw e;
      }
    }
    throw new AppException('INTERNAL_ERROR', 'ساخت کد مربی ممکن نشد. دوباره تلاش کنید.', 500);
  }

  private async find(id: string): Promise<ApplicationDocument> {
    const app = isValidObjectId(id) ? await this.applications.findById(id) : null;
    if (!app) throw new AppException('APPLICATION_NOT_FOUND', 'درخواست یافت نشد.', 404);
    return app;
  }

  private async findPending(id: string): Promise<ApplicationDocument> {
    const app = await this.find(id);
    if (app.status !== 'pending') throw notPending();
    return app;
  }
}

const notPending = () => new AppException('NOT_PENDING', 'این درخواست قبلاً بررسی شده است.', 409);

export type { Types };
