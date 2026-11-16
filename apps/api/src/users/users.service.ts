import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, Types } from 'mongoose';
import { hash, verify } from '@node-rs/argon2';
import { normalizeMobile } from '@seko/shared';
import { User, UserDocument, RoleEntry } from './user.schema.js';
import { AppException } from '../common/errors.js';

@Injectable()
export class UsersService {
  constructor(@InjectModel(User.name) private readonly users: Model<User>) {}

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
    if (await this.users.exists({ mobile })) throw new AppException('MOBILE_TAKEN', 'این شماره قبلاً ثبت شده است.', 409);
    const passwordHash = input.password ? await hash(input.password) : undefined;
    return this.users.create({ mobile, passwordHash, firstName: input.firstName, lastName: input.lastName, roles: [] });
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
    const user = await this.users.findById(userId);
    if (!user) throw new AppException('USER_NOT_FOUND', 'کاربر یافت نشد.', 404);
    user.roles = [...user.roles.filter((r) => r.role !== entry.role), entry];
    if (extra.firstName) user.firstName = extra.firstName;
    if (extra.lastName) user.lastName = extra.lastName;
    if (entry.status === 'approved' && !user.activeRole) user.activeRole = entry.role;
    await user.save();
    return user;
  }

  async setActiveRole(user: UserDocument, role: string): Promise<UserDocument> {
    const entry = user.roles.find((r) => r.role === role && r.status === 'approved');
    if (!entry) throw new AppException('ROLE_NOT_APPROVED', 'این نقش هنوز برای شما تأیید نشده است.', 403);
    user.activeRole = entry.role;
    await user.save();
    return user;
  }
}
