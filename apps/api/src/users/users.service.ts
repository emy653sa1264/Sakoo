import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, Types } from 'mongoose';
import { hash, verify } from '@node-rs/argon2';
import { normalizeMobile } from '@seko/shared';
import { User, UserDocument, RoleEntry } from './user.schema.js';
import { AppException } from '../common/errors.js';
import { LoginDay } from './login-day.schema.js';
import { tehranDate } from '../training/tehran.js';

@Injectable()
export class UsersService {
  private readonly log = new Logger('Users');
  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(LoginDay.name) private readonly loginDays: Model<LoginDay>,
  ) {}

  findByMobile(mobile: string): Promise<UserDocument | null> {
    const m = normalizeMobile(mobile);
    return m ? this.users.findOne({ mobile: m }).exec() : Promise.resolve(null);
  }

  findById(id: string | Types.ObjectId): Promise<UserDocument | null> {
    return this.users.findById(id).exec();
  }

  async create(input: { mobile: string; password?: string; firstName?: string; lastName?: string }): Promise<UserDocument> {
    const mobile = normalizeMobile(input.mobile);
    if (!mobile) throw new AppException('VALIDATION_ERROR', 'شماره موبایل معتبر نیست.', 400);
    const taken = () => new AppException('MOBILE_TAKEN', 'این شماره قبلاً ثبت شده است.', 409);
    if (await this.users.exists({ mobile })) throw taken();
    const passwordHash = input.password ? await hash(input.password) : undefined;
    try {
      return await this.users.create({ mobile, passwordHash, firstName: input.firstName, lastName: input.lastName, roles: [] });
    } catch (e) {
      // A concurrent create (e.g. the same signupToken submitted twice) won the unique index on mobile.
      if ((e as { code?: number }).code === 11000) throw taken();
      throw e;
    }
  }

  async touchLogin(id: Types.ObjectId): Promise<void> {
    const now = new Date();
    await Promise.all([
      this.users.updateOne({ _id: id }, { $set: { lastLoginAt: now } }),
      // Analytics only: never let it fail a sign-in. 11000 = two sign-ins at once, the other one recorded the day.
      this.loginDays.updateOne({ userId: id, day: tehranDate(now) }, { $setOnInsert: { userId: id, day: tehranDate(now) } }, { upsert: true }).catch((e: { code?: number }) => {
        if (e.code !== 11000) this.log.error(`login day not recorded: ${String(e)}`);
      }),
    ]);
  }

  private dummyHash?: Promise<string>;

  /** Same cost as a real verification; always false. */
  async dummyVerify(password: string): Promise<false> {
    this.dummyHash ??= hash('seko-dummy-password-for-timing');
    await verify(await this.dummyHash, password).catch(() => false);
    return false;
  }

  async verifyPassword(user: UserDocument, password: string): Promise<boolean> {
    if (!user.passwordHash) return false;
    return verify(user.passwordHash, password).catch(() => false);
  }

  /** Insert or replace the entry for `entry.role`. */
  async addOrUpdateRole(
    userId: string | Types.ObjectId,
    entry: RoleEntry,
    extra: Partial<Pick<User, 'firstName' | 'lastName'>> = {},
  ): Promise<UserDocument> {
    // Atomic updates (no read-modify-save) so concurrent writes never hit a VersionError.
    const names: Record<string, string> = {};
    if (extra.firstName) names.firstName = extra.firstName;
    if (extra.lastName) names.lastName = extra.lastName;
    const _id = new Types.ObjectId(String(userId));
    const clean = Object.fromEntries(Object.entries(entry).filter(([, v]) => v !== undefined));
    const replaced = await this.users.updateOne({ _id, 'roles.role': entry.role }, { $set: { 'roles.$': clean, ...names } });
    if (!replaced.matchedCount) {
      const pushed = await this.users.updateOne(
        { _id, 'roles.role': { $ne: entry.role } },
        { $push: { roles: clean }, $set: names },
      );
      if (!pushed.matchedCount) {
        // Either the user is gone or a concurrent writer just added the role: retry the replace once.
        const retry = await this.users.updateOne({ _id, 'roles.role': entry.role }, { $set: { 'roles.$': clean, ...names } });
        if (!retry.matchedCount) throw new AppException('USER_NOT_FOUND', 'کاربر یافت نشد.', 404);
      }
    }
    if (entry.status === 'approved') {
      await this.users.updateOne({ _id, activeRole: { $exists: false } }, { $set: { activeRole: entry.role } });
    }
    return (await this.users.findById(_id))!;
  }

  async setActiveRole(user: UserDocument, role: string): Promise<UserDocument> {
    const entry = user.roles.find((r) => r.role === role && r.status === 'approved');
    if (!entry) throw new AppException('ROLE_NOT_APPROVED', 'این نقش هنوز برای شما تأیید نشده است.', 403);
    user.activeRole = entry.role;
    await user.save();
    return user;
  }
}
