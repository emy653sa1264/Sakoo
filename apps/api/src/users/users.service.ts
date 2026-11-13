import { Injectable } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, type Connection, type Model } from 'mongoose';
import { AppError } from '../common/errors';
import { normalizeDigits } from '../common/input-rules';
import {
  canTransition,
  isAdminOnlyTransition,
  isAdminRole,
  type AccountStatus,
  type Actor,
  type Role,
} from './account-status';
import { AccountStatusHistory } from './account-status-history.schema';
import { User } from './user.schema';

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
}

type Raw = Partial<User> & { _id: { toString(): string } };

function toView(u: Raw): UserView {
  return {
    id: u._id.toString(),
    nationalId: u.nationalId!,
    mobile: u.mobile!,
    role: u.role!,
    status: u.status!,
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

/** Maps a Mongo duplicate-key error to an AppError. Never copies the duplicate value or Mongo's message. */
function mapDuplicate(err: unknown): AppError | null {
  const e = err as { code?: number; keyPattern?: Record<string, unknown>; message?: string };
  if (e?.code !== 11000) return null;
  const keys = Object.keys(e.keyPattern ?? {});
  if (keys.includes('nationalId')) return new AppError('NATIONAL_ID_TAKEN', 409);
  if (keys.includes('mobile')) return new AppError('MOBILE_TAKEN', 409);
  // keyPattern missing: fall back to the index name in the message (value-free part only)
  const idx = /index: (\w+?)_1\b/.exec(e.message ?? '')?.[1];
  if (idx === 'nationalId') return new AppError('NATIONAL_ID_TAKEN', 409);
  if (idx === 'mobile') return new AppError('MOBILE_TAKEN', 409);
  return new AppError('CONFLICT', 409);
}

@Injectable()
export class UsersService {
  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(AccountStatusHistory.name) private readonly history: Model<AccountStatusHistory>,
    @InjectConnection() private readonly conn: Connection,
  ) {}

  async create(dto: CreateUserDto): Promise<UserView> {
    try {
      const doc = await this.users.create({
        ...dto,
        nationalId: normalizeDigits(dto.nationalId),
        mobile: normalizeDigits(dto.mobile),
      });
      return toView(doc.toObject() as Raw);
    } catch (err) {
      throw mapDuplicate(err) ?? err;
    }
  }

  async findById(id: string): Promise<UserView | null> {
    if (!isValidObjectId(id)) return null;
    const u = await this.users.findById(id).lean<Raw>();
    return u ? toView(u) : null;
  }

  async findByNationalId(nationalId: string): Promise<UserView | null> {
    const u = await this.users.findOne({ nationalId: normalizeDigits(nationalId) }).lean<Raw>();
    return u ? toView(u) : null;
  }

  async findByMobile(mobile: string): Promise<UserView | null> {
    const u = await this.users.findOne({ mobile: normalizeDigits(mobile) }).lean<Raw>();
    return u ? toView(u) : null;
  }

  /** For the auth module only: the one read path that returns passwordHash. */
  async findAuthByNationalId(nationalId: string): Promise<UserAuthView | null> {
    const u = await this.users
      .findOne({ nationalId: normalizeDigits(nationalId) })
      .select('+passwordHash')
      .lean<Raw>();
    return u ? { id: u._id.toString(), role: u.role!, status: u.status!, passwordHash: u.passwordHash! } : null;
  }

  async isActive(id: string): Promise<boolean> {
    if (!isValidObjectId(id)) return false;
    const u = await this.users.findById(id).select('status').lean<Raw>();
    return !!u && u.status !== 'suspended' && u.status !== 'blocked';
  }

  /** Status update + history row in one transaction; the update is conditional on the status we validated against. */
  async setStatus(id: string, to: AccountStatus, actor: Actor, reason?: string): Promise<void> {
    if (!isValidObjectId(id)) throw new AppError('USER_NOT_FOUND', 404);
    const cur = await this.users.findById(id).select('status').lean<Raw>();
    if (!cur) throw new AppError('USER_NOT_FOUND', 404);
    const from = cur.status!;
    if (!canTransition(from, to)) throw new AppError('INVALID_STATUS_TRANSITION', 409);
    if (isAdminOnlyTransition(from) && !(actor.id && isAdminRole(actor.role))) throw new AppError('FORBIDDEN', 403);

    await this.conn.transaction(async (session) => {
      const r = await this.users.updateOne({ _id: id, status: from }, { $set: { status: to } }, { session });
      if (r.matchedCount !== 1) throw new AppError('INVALID_STATUS_TRANSITION', 409);
      await this.history.create([{ userId: id, from, to, actorId: actor.id, ...(reason ? { reason } : {}) }], { session });
    });
  }
}
