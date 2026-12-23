import { Inject, Injectable } from '@nestjs/common';
import { Redis } from 'ioredis';
import { REDIS } from '../common/redis.module.js';
import { rateLimitWait, tooManyRequests } from '../common/rate-limit.js';
import { InjectModel } from '@nestjs/mongoose';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { type Model, Types, isValidObjectId } from 'mongoose';
import { randomInt } from 'node:crypto';
import {
  ApplicationItemKey,
  ItemFileField,
  RoleApplicationInput,
  guardianIssue,
  normalizePersianText,
  RegistrationStatus,
} from '@seko/shared';
import {
  Application,
  ApplicationDocument,
  ApplicationEvents,
  ApplicationItem,
  ApplicationStatusChangedEvent,
} from './application.schema.js';
import { User, UserDocument } from '../users/user.schema.js';
import { UsersService, nationalIdMismatch } from '../users/users.service.js';
import { FilesService } from '../files/files.service.js';
import { ReferenceService } from '../reference/reference.service.js';
import { AppException } from '../common/errors.js';

export const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const OPEN_STATUSES: RegistrationStatus[] = ['pending', 'correction_required'];

/** Item keys an application of this data carries (personal is always present). */
export function itemKeysFor(data: Record<string, unknown>): ApplicationItemKey[] {
  const keys: ApplicationItemKey[] = ['personal'];
  for (const [key, field] of Object.entries(ItemFileField) as [ApplicationItemKey, string][]) {
    if (data[field]) keys.push(key);
  }
  return keys;
}

/** Comparable snapshot of the data an item covers: its file id, or every non-file field for `personal`. */
export function itemFingerprint(key: ApplicationItemKey, data: Record<string, unknown>): string {
  const field = ItemFileField[key];
  if (field) return String(data[field] ?? '');
  const fileFields = new Set(Object.values(ItemFileField));
  const personal = Object.keys(data)
    .filter((k) => !fileFields.has(k))
    .sort()
    .map((k) => [k, data[k]]);
  return JSON.stringify(personal);
}

export function fileIdsOf(data: Record<string, unknown>): string[] {
  return Object.values(ItemFileField)
    .map((f) => data[f as string])
    .filter((v): v is string => typeof v === 'string');
}

export interface CoachSearchQuery {
  q?: string;
  disciplineId?: string;
  provinceId?: string;
  cityId?: string;
}

/** «این کد ملی متعلق به حساب دیگری است» answers one account may receive per day (each names a masked number). */
export const NID_CONFLICTS_PER_DAY = 5;

@Injectable()
export class RegistrationsService {
  constructor(
    @InjectModel(Application.name) readonly applications: Model<Application>,
    @InjectModel(User.name) private readonly userModel: Model<User>,
    private readonly users: UsersService,
    private readonly files: FilesService,
    private readonly ref: ReferenceService,
    private readonly events: EventEmitter2,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  /** The caller's identity for prefilling the form; `locked` = verified by an admin, so it cannot be changed. */
  identity(user: UserDocument) {
    const out: { firstName?: string; lastName?: string; nationalId?: string; birthDate?: string; locked: boolean } = { locked: !!user.identityVerified };
    if (user.firstName) out.firstName = user.firstName;
    if (user.lastName) out.lastName = user.lastName;
    if (user.nationalId) out.nationalId = user.nationalId;
    if (user.birthDate) out.birthDate = user.birthDate;
    return out;
  }

  /** A first birth date counts at once; a different one posted later counts only when an admin approves the application. */
  private async firstBirthDate(userId: Types.ObjectId, birthDate: string) {
    await this.userModel.updateOne({ _id: userId, birthDate: { $exists: false } }, { $set: { birthDate } });
  }

  /**
   * One person = one account = one national id. The posted id must match the account's own one (if it has one) and
   * must not be bound to another account (pending applications reserve nothing). A verified identity's names replace
   * the posted ones.
   */
  private async withIdentity<T extends RoleApplicationInput>(user: UserDocument, posted: T): Promise<T> {
    // Like the names, a birth date on a verified identity stays as it is.
    const input = user.identityVerified && user.birthDate && posted.role === 'student' ? { ...posted, birthDate: user.birthDate } : posted;
    if (user.nationalId) {
      if (user.nationalId !== input.nationalId) throw nationalIdMismatch();
      if (!user.identityVerified) return input;
      return {
        ...input,
        ...(user.firstName ? { firstName: user.firstName } : {}),
        ...(user.lastName ? { lastName: user.lastName } : {}),
      };
    }
    const held = await this.users.nationalIdHeldElsewhere(input.nationalId, user._id, true);
    if (held) {
      // The answer names a (masked) number, so cap how many of these one account can collect.
      if (await rateLimitWait(this.redis, `nid-conflict:${user._id}`, NID_CONFLICTS_PER_DAY, 86_400)) throw tooManyRequests();
      throw held;
    }
    return input;
  }

  async submit(user: UserDocument, posted: RoleApplicationInput): Promise<ApplicationDocument> {
    const entry = user.roles.find((r) => r.role === posted.role);
    if (entry?.status === 'approved') {
      throw new AppException('ROLE_ALREADY_APPROVED', 'این نقش قبلاً برای شما تأیید شده است.', 409);
    }
    if (await this.applications.exists({ userId: user._id, role: posted.role, status: { $in: OPEN_STATUSES } })) {
      throw new AppException('APPLICATION_EXISTS', 'درخواست شما برای این نقش در حال بررسی است.', 409);
    }
    const input = await this.withIdentity(user, posted);
    const { role, ...data } = input;
    const extra = await this.validateData(user, input);
    const now = new Date();
    const app = await this.createWithUniqueTracking({
      userId: user._id,
      role,
      status: 'pending',
      open: true,
      data: { ...data, ...extra },
      searchName: normalizePersianText(`${data.firstName} ${data.lastName}`),
      items: itemKeysFor(data).map((key) => ({ key, status: 'pending' as const })),
      history: [{ status: 'pending', at: now }],
      submittedAt: now,
    });
    await this.users.addOrUpdateRole(
      user._id,
      { role, status: 'pending', applicationId: app._id },
      { firstName: data.firstName, lastName: data.lastName },
    );
    if ('birthDate' in data) await this.firstBirthDate(user._id, data.birthDate);
    this.emit(app);
    return app;
  }

  /** Owner fixes an application that needs correction; it goes back to the review queue. */
  async resubmit(user: UserDocument, id: string, patch: Record<string, unknown>): Promise<ApplicationDocument> {
    const app = await this.findOwned(user, id);
    if (app.status !== 'correction_required') {
      throw new AppException('NOT_EDITABLE', 'این درخواست فعلاً قابل ویرایش نیست.', 409);
    }
    const { role: _ignored, ...rest } = patch;
    const parsed = RoleApplicationInput.safeParse({ ...app.data, ...rest, role: app.role, termsAccepted: true });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new AppException('VALIDATION_ERROR', `${issue.path.join('.')}: ${issue.message}`, 400);
    }
    const input = await this.withIdentity(user, parsed.data);
    const { role, ...data } = input;
    const extra = await this.validateData(user, input);
    const keys = itemKeysFor(data);
    const before = app.data as Record<string, unknown>;
    const after = { ...data, ...extra } as Record<string, unknown>;
    app.items = keys.map((key) => {
      const prev = app.items.find((i) => i.key === key);
      // An item keeps its approval only if the data behind it is unchanged.
      const keep = prev?.status === 'ok' && itemFingerprint(key, before) === itemFingerprint(key, after);
      return { key, status: keep ? 'ok' : 'pending' } as ApplicationItem;
    });
    app.data = after as ApplicationDocument['data'];
    app.searchName = normalizePersianText(`${data.firstName} ${data.lastName}`);
    app.status = 'pending';
    app.adminMessage = undefined;
    app.decidedAt = undefined;
    app.decidedBy = undefined;
    app.submittedAt = new Date();
    app.history.push({ status: 'pending', at: new Date(), note: 'ارسال دوباره پس از اصلاح' });
    await app.save();
    await this.users.addOrUpdateRole(
      user._id,
      { role, status: 'pending', applicationId: app._id },
      { firstName: data.firstName, lastName: data.lastName },
    );
    if ('birthDate' in data) await this.firstBirthDate(user._id, data.birthDate);
    this.emit(app);
    return app;
  }

  mine(user: UserDocument): Promise<ApplicationDocument[]> {
    return this.applications.find({ userId: user._id }).sort({ submittedAt: -1 }).exec();
  }

  async findOwned(user: UserDocument, id: string): Promise<ApplicationDocument> {
    const app = isValidObjectId(id) ? await this.applications.findById(id) : null;
    if (!app || !app.userId.equals(user._id)) throw new AppException('APPLICATION_NOT_FOUND', 'درخواست یافت نشد.', 404);
    return app;
  }

  async searchCoaches(query: CoachSearchQuery) {
    const filter: Record<string, unknown> = { role: 'coach', status: 'approved' };
    if (query.q?.trim()) filter.searchName = { $regex: escapeRegex(normalizePersianText(query.q)) };
    if (query.disciplineId) filter['data.disciplines'] = query.disciplineId;
    if (query.provinceId) filter['data.provinceId'] = query.provinceId;
    if (query.cityId) filter['data.cityId'] = query.cityId;
    const apps = await this.applications.find(filter).sort({ searchName: 1 }).limit(20).exec();
    const owners = await this.userModel.find({ _id: { $in: apps.map((a) => a.userId) } }).exec();
    const codeOf = new Map(owners.map((u) => [u.id, u.roles.find((r) => r.role === 'coach' && r.status === 'approved')?.coachCode]));
    return apps
      .filter((a) => codeOf.get(String(a.userId)))
      .map((a) => {
        const d = a.data as Record<string, any>;
        return {
          userId: String(a.userId),
          name: a.searchName,
          coachCode: codeOf.get(String(a.userId))!,
          disciplines: (d.disciplines as string[]).map((id) => this.ref.disciplineName(id) ?? id),
          city: this.ref.cityName(d.cityId) ?? '',
          photoFileId: d.photoFileId as string,
          verified: true,
        };
      });
  }

  /** Cross-field validation shared by submit and resubmit. Returns extra fields to store (e.g. coachUserId). */
  private async validateData(user: UserDocument, input: RoleApplicationInput): Promise<Record<string, unknown>> {
    const d = input as Record<string, any>;
    if (d.provinceId !== undefined && !this.ref.isValidCity(d.provinceId, d.cityId)) {
      throw new AppException('INVALID_LOCATION', 'شهر انتخاب‌شده با استان مطابقت ندارد.', 422);
    }
    const disciplines: string[] = input.role === 'coach' ? input.disciplines : input.role === 'parent' ? [input.disciplineId] : [];
    // A pending (suggested) sport is accepted only from the user who suggested it.
    if (!disciplines.every((id) => this.ref.isValidDiscipline(id, user._id))) {
      throw new AppException('INVALID_DISCIPLINE', 'رشتهٔ ورزشی انتخاب‌شده معتبر نیست.', 422);
    }
    await this.files.assertOwned(fileIdsOf(d), user._id);
    if (input.role === 'student') {
      const issue = guardianIssue(input, user.mobile);
      if (issue) throw new AppException('GUARDIAN_REQUIRED', issue.message, 422);
      const coach = await this.userModel.findOne({
        roles: { $elemMatch: { role: 'coach', status: 'approved', coachCode: input.coachCode } },
      });
      if (!coach) throw new AppException('COACH_NOT_FOUND', 'مربی با این کد پیدا نشد. با نام جست‌وجو کنید.', 422);
      return { coachUserId: coach._id };
    }
    return {};
  }

  private async createWithUniqueTracking(doc: Partial<Application>): Promise<ApplicationDocument> {
    for (let i = 0; i < 10; i++) {
      try {
        return await this.applications.create({ ...doc, trackingCode: String(randomInt(10000, 100000)) });
      } catch (e: any) {
        if (e?.code === 11000 && e?.keyPattern?.userId) {
          throw new AppException('APPLICATION_EXISTS', 'درخواست شما برای این نقش در حال بررسی است.', 409);
        }
        if (e?.code !== 11000 || !e?.keyPattern?.trackingCode) throw e;
      }
    }
    throw new AppException('INTERNAL_ERROR', 'ثبت درخواست ممکن نشد. دوباره تلاش کنید.', 500);
  }

  emit(app: ApplicationDocument) {
    const event: ApplicationStatusChangedEvent = {
      applicationId: app.id,
      userId: String(app.userId),
      role: app.role,
      status: app.status,
    };
    this.events.emit(ApplicationEvents.StatusChanged, event);
  }
}

export function toApplicationDto(a: ApplicationDocument) {
  return {
    id: a.id,
    role: a.role,
    status: a.status,
    trackingCode: a.trackingCode,
    data: a.data,
    items: a.items,
    adminMessage: a.adminMessage,
    history: a.history,
    submittedAt: a.submittedAt,
    decidedAt: a.decidedAt,
  };
}

export type { Types };
