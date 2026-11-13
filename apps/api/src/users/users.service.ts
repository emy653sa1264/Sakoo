import { Injectable } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, type Connection, type Model } from 'mongoose';
import { AppError } from '../common/errors';
import { guardedRead } from '../common/db-guard';
import { normalizeDigits } from '../common/input-rules';
import { searchKey } from '../geo/geo-normalize';
import {
  canTransition,
  isAdminOnlyTransition,
  UNBLOCK_ROLES,
  type AccountStatus,
  type Actor,
  type Role,
} from './account-status';
import { AccountStatusHistory } from './account-status-history.schema';
import { User } from './user.schema';

/** The two indexed admin-search keys derived from the names (undefined parts are treated as empty). */
export function nameSearchKeys(firstName?: string, lastName?: string): { searchName: string; searchNameRev: string } {
  const f = firstName ?? '';
  const l = lastName ?? '';
  return { searchName: searchKey(`${f} ${l}`), searchNameRev: searchKey(`${l} ${f}`) };
}

export interface CreateUserDto {
  nationalId: string;
  mobile: string;
  passwordHash: string;
  role: Role;
  firstName?: string;
  lastName?: string;
  birthDate?: Date;
  gender?: string;
  provinceId?: string;
  cityId?: string;
  sportId?: string;
  smsInformational?: boolean;
  termsAcceptedAt?: Date;
}

/** Public view of a user. Never carries passwordHash. */
export interface UserView {
  id: string;
  nationalId: string;
  mobile: string;
  role: Role;
  status: AccountStatus;
  statusReason?: string;
  firstName?: string;
  lastName?: string;
  birthDate?: Date;
  gender?: string;
  provinceId?: string;
  cityId?: string;
  sportId?: string;
  smsInformational: boolean;
  termsAcceptedAt?: Date;
  createdAt: Date;
  lastLoginAt?: Date;
}

export interface UserAuthView {
  id: string;
  role: Role;
  status: AccountStatus;
  passwordHash: string;
  firstName?: string;
  lastName?: string;
}

type Raw = Partial<User> & { _id: { toString(): string } };

function toView(u: Raw): UserView {
  return {
    id: u._id.toString(),
    nationalId: u.nationalId!,
    mobile: u.mobile!,
    role: u.role!,
    status: u.status!,
    statusReason: u.statusReason,
    firstName: u.firstName,
    lastName: u.lastName,
    birthDate: u.birthDate,
    gender: u.gender,
    provinceId: u.provinceId,
    cityId: u.cityId,
    sportId: u.sportId,
    smsInformational: u.smsInformational!,
    termsAcceptedAt: u.termsAcceptedAt,
    createdAt: u.createdAt!,
    lastLoginAt: u.lastLoginAt,
  };
}

function isDuplicate(err: unknown): boolean {
  return (err as { code?: number })?.code === 11000;
}

/** Field names only; Mongoose validation messages can embed submitted values. */
function validationFields(err: unknown): string[] | null {
  const e = err as { name?: string; errors?: Record<string, unknown> };
  return e?.name === 'ValidationError' ? Object.keys(e.errors ?? {}) : null;
}

@Injectable()
export class UsersService {
  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(AccountStatusHistory.name) private readonly history: Model<AccountStatusHistory>,
    @InjectConnection() private readonly conn: Connection,
  ) {}

  async create(dto: CreateUserDto): Promise<UserView> {
    // Explicit whitelist: runtime-extra fields (status, lastLoginAt, ...) can never reach the document.
    const nationalId = normalizeDigits(dto.nationalId);
    const mobile = normalizeDigits(dto.mobile);
    try {
      const doc = await this.users.create({
        nationalId,
        mobile,
        passwordHash: dto.passwordHash,
        role: dto.role,
        firstName: dto.firstName,
        lastName: dto.lastName,
        birthDate: dto.birthDate,
        gender: dto.gender,
        provinceId: dto.provinceId,
        cityId: dto.cityId,
        sportId: dto.sportId,
        smsInformational: dto.smsInformational,
        termsAcceptedAt: dto.termsAcceptedAt,
        ...nameSearchKeys(dto.firstName, dto.lastName),
      });
      return toView(doc.toObject() as Raw);
    } catch (err) {
      if (isDuplicate(err)) throw await this.duplicateError(err, nationalId, mobile);
      const fields = validationFields(err);
      if (fields) throw new AppError('VALIDATION_FAILED', 400, { fields });
      throw err;
    }
  }

  /** Deterministic priority: nationalId before mobile. Never copies the value or Mongo's message. */
  private async duplicateError(err: unknown, nationalId: string, mobile: string): Promise<AppError> {
    if (await this.users.exists({ nationalId })) return new AppError('NATIONAL_ID_TAKEN', 409);
    if (await this.users.exists({ mobile })) return new AppError('MOBILE_TAKEN', 409);
    const keys = Object.keys((err as { keyPattern?: Record<string, unknown> }).keyPattern ?? {});
    if (keys.includes('nationalId')) return new AppError('NATIONAL_ID_TAKEN', 409);
    if (keys.includes('mobile')) return new AppError('MOBILE_TAKEN', 409);
    return new AppError('CONFLICT', 409);
  }

  /** Newest first; _id breaks createdAt ties. */
  async getHistory(userId: string): Promise<{ from: AccountStatus; to: AccountStatus; actorId: string | null; reason?: string; createdAt: Date }[]> {
    const rows = await this.history.find({ userId }).sort({ createdAt: -1, _id: -1 }).lean();
    return rows.map((r) => ({ from: r.from, to: r.to, actorId: r.actorId, reason: r.reason, createdAt: r.createdAt }));
  }

  async findById(id: string): Promise<UserView | null> {
    if (!isValidObjectId(id)) return null;
    const u = await guardedRead(this.users.findById(id).lean<Raw>());
    return u ? toView(u) : null;
  }

  async findByNationalId(nationalId: string): Promise<UserView | null> {
    const u = await guardedRead(this.users.findOne({ nationalId: normalizeDigits(nationalId) }).lean<Raw>());
    return u ? toView(u) : null;
  }

  async findByMobile(mobile: string): Promise<UserView | null> {
    const u = await guardedRead(this.users.findOne({ mobile: normalizeDigits(mobile) }).lean<Raw>());
    return u ? toView(u) : null;
  }

  /** For the auth module only: the one read path that returns passwordHash. */
  async findAuthByNationalId(nationalId: string): Promise<UserAuthView | null> {
    const u = await guardedRead(
      this.users
        .findOne({ nationalId: normalizeDigits(nationalId) })
        .select('+passwordHash')
        .lean<Raw>(),
    );
    return u
      ? { id: u._id.toString(), role: u.role!, status: u.status!, passwordHash: u.passwordHash!, firstName: u.firstName, lastName: u.lastName }
      : null;
  }

  /** Registration steps only: role, status, mobile and whether the OTP was verified. */
  async getRegistrationSubject(id: string): Promise<{ role: Role; status: AccountStatus; mobile: string; mobileVerified: boolean } | null> {
    if (!isValidObjectId(id)) return null;
    const u = await guardedRead(this.users.findById(id).select('role status mobile mobileVerifiedAt').lean<Raw>());
    return u ? { role: u.role!, status: u.status!, mobile: u.mobile!, mobileVerified: !!u.mobileVerifiedAt } : null;
  }

  /** Conditional on the account still being unverified. Returns whether this call marked it. */
  async markMobileVerified(id: string): Promise<boolean> {
    if (!isValidObjectId(id)) return false;
    const r = await guardedRead(
      this.users.updateOne({ _id: id, status: 'unverified', mobileVerifiedAt: { $exists: false } }, { $set: { mobileVerifiedAt: new Date() } }).exec(),
    );
    return r.modifiedCount === 1;
  }

  /** Unverified accounts created before `cutoff` that hold this national ID or mobile (registration clash resolution). */
  async findStaleUnverifiedByIdentity(nationalId: string, mobile: string, cutoff: Date): Promise<string[]> {
    const rows = await guardedRead(
      this.users
        .find({ status: 'unverified', createdAt: { $lt: cutoff }, $or: [{ nationalId }, { mobile }] })
        .select('_id')
        .lean<Raw[]>(),
    );
    return rows.map((r) => r._id.toString());
  }

  async findStaleUnverifiedIds(cutoff: Date, limit: number): Promise<string[]> {
    const rows = await guardedRead(
      this.users.find({ status: 'unverified', createdAt: { $lt: cutoff } }).select('_id').limit(limit).lean<Raw[]>(),
    );
    return rows.map((r) => r._id.toString());
  }

  /** Deletes an account only while it is still unverified (and, when given, older than `cutoff`). */
  async deleteUnverified(id: string, cutoff?: Date): Promise<boolean> {
    if (!isValidObjectId(id)) return false;
    const r = await this.users.deleteOne({ _id: id, status: 'unverified', ...(cutoff ? { createdAt: { $lt: cutoff } } : {}) });
    return r.deletedCount === 1;
  }

  /** Best effort: a failure here must never fail a login that already succeeded. Returns whether it was written. */
  async touchLastLogin(id: string): Promise<boolean> {
    if (!isValidObjectId(id)) return false;
    try {
      const r = await guardedRead(this.users.updateOne({ _id: id }, { $set: { lastLoginAt: new Date() } }).exec());
      return r.matchedCount === 1;
    } catch {
      return false;
    }
  }

  /** Replaces an outdated password hash, but only if the stored hash is still the one that was verified. */
  async replacePasswordHash(id: string, oldHash: string, newHash: string): Promise<boolean> {
    if (!isValidObjectId(id)) return false;
    try {
      const r = await guardedRead(this.users.updateOne({ _id: id, passwordHash: oldHash }, { $set: { passwordHash: newHash } }).exec());
      return r.modifiedCount === 1;
    } catch {
      return false;
    }
  }

  /** Role and status straight from the database: the auth guard calls this on every request (one indexed _id lookup). */
  async getAuthState(id: string): Promise<{ role: Role; status: AccountStatus } | null> {
    if (!isValidObjectId(id)) return null;
    const u = await guardedRead(this.users.findById(id).select('role status').lean<Raw>());
    return u ? { role: u.role!, status: u.status! } : null;
  }

  /** Where to text a user and whether they accept informational SMS. */
  async getSmsPreference(id: string): Promise<{ mobile: string; smsInformational: boolean } | null> {
    if (!isValidObjectId(id)) return null;
    const u = await guardedRead(this.users.findById(id).select('mobile smsInformational').lean<Raw>());
    return u ? { mobile: u.mobile!, smsInformational: u.smsInformational !== false } : null;
  }

  async isActive(id: string): Promise<boolean> {
    if (!isValidObjectId(id)) return false;
    const u = await guardedRead(this.users.findById(id).select('status').lean<Raw>());
    return !!u && u.status !== 'suspended' && u.status !== 'blocked';
  }

  /** Status update + history row in one transaction; the update is conditional on the status we validated against. */
  async setStatus(id: string, to: AccountStatus, actor: Actor, reason?: string): Promise<AccountStatus> {
    if (!isValidObjectId(id)) throw new AppError('USER_NOT_FOUND', 404);
    const cur = await guardedRead(this.users.findById(id).select('status').lean<Raw>());
    if (!cur) throw new AppError('USER_NOT_FOUND', 404);
    const from = cur.status!;
    if (!canTransition(from, to)) throw new AppError('INVALID_STATUS_TRANSITION', 409);
    if (isAdminOnlyTransition(from) && !(actor.id && actor.role && UNBLOCK_ROLES.includes(actor.role))) throw new AppError('FORBIDDEN', 403);

    await this.conn.transaction(async (session) => {
      // The reason explains the CURRENT restrictive status; approval / resubmission clears it (history keeps every reason).
      const keepReason = reason && (to === 'rejected' || to === 'suspended' || to === 'blocked');
      const update = keepReason
        ? { $set: { status: to, statusReason: reason } }
        : to === 'approved' || to === 'pending_review'
          ? { $set: { status: to }, $unset: { statusReason: 1 as const } }
          : { $set: { status: to } };
      const r = await this.users.updateOne({ _id: id, status: from }, update, { session });
      if (r.matchedCount !== 1) throw new AppError('INVALID_STATUS_TRANSITION', 409);
      await this.history.create([{ userId: id, from, to, actorId: actor.id, ...(reason ? { reason } : {}) }], { session });
    });
    return from;
  }
}
