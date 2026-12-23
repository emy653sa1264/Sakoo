import { Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import { StoresService } from '../shop/stores.service.js';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { type Connection, type Model, Types, isValidObjectId } from 'mongoose';
import { z } from 'zod';
import { Role, normalizePersianText, toAsciiDigits } from '@seko/shared';
import { User } from '../users/user.schema.js';
import type { UserDocument } from '../users/user.schema.js';
import { Roles } from '../auth/roles.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { AuthService } from '../auth/auth.service.js';
import { parse } from '../common/zod.js';
import { AppException } from '../common/errors.js';

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const roles = Object.values(Role) as [Role, ...Role[]];

const ListQuery = z.object({
  q: z.string().max(60).optional(),
  role: z.enum(roles).optional(),
  status: z.enum(['active', 'suspended']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
const StatusBody = z.object({
  suspended: z.boolean(),
  reason: z.string().transform(normalizePersianText).pipe(z.string().max(300)).optional(),
});

const notFound = () => new AppException('USER_NOT_FOUND', 'کاربر یافت نشد.', 404);

/** Only the fields an admin may see: never the password hash or OTP state. */
type UserLean = {
  birthDate?: string;
  _id: Types.ObjectId;
  mobile: string;
  firstName?: string;
  lastName?: string;
  roles: { role: Role; status: string; coachCode?: string }[];
  activeRole?: Role;
  suspended?: boolean;
  suspendedAt?: Date;
  suspendReason?: string;
  lastLoginAt?: Date;
  createdAt: Date;
};
const SAFE_FIELDS = {
  birthDate: 1,
  mobile: 1,
  firstName: 1,
  lastName: 1,
  roles: 1,
  activeRole: 1,
  suspended: 1,
  suspendedAt: 1,
  suspendReason: 1,
  lastLoginAt: 1,
  createdAt: 1,
} as const;

const nameOf = (u: UserLean) => [u.firstName, u.lastName].filter(Boolean).join(' ') || undefined;
const toRow = (u: UserLean) => ({
  id: String(u._id),
  mobile: u.mobile,
  name: nameOf(u),
  roles: (u.roles ?? []).map((r) => ({ role: r.role, status: r.status, ...(r.coachCode ? { coachCode: r.coachCode } : {}) })),
  activeRole: u.activeRole,
  suspended: !!u.suspended,
  suspendedAt: u.suspendedAt,
  suspendReason: u.suspendReason,
  lastLoginAt: u.lastLoginAt,
  createdAt: u.createdAt,
});

/** Super-admin user management: list, detail, suspend / reactivate. */
@Controller('admin/users')
@Roles('super_admin')
export class AdminUsersController {
  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectConnection() private readonly db: Connection,
    private readonly auth: AuthService,
    private readonly stores: StoresService,
  ) {}

  @Get()
  async list(@Query() query: unknown) {
    const { q, role, status, page, limit } = parse(ListQuery, query);
    const and: Record<string, unknown>[] = [];
    if (role) and.push({ 'roles.role': role });
    if (status === 'suspended') and.push({ suspended: true });
    if (status === 'active') and.push({ suspended: { $ne: true } });
    const text = q?.trim();
    if (text) {
      const digits = toAsciiDigits(text).replace(/\s/g, '');
      const name = escapeRegex(normalizePersianText(text));
      const or: Record<string, unknown>[] = [{ firstName: { $regex: name } }, { lastName: { $regex: name } }];
      const parts = normalizePersianText(text).split(/\s+/).filter(Boolean);
      if (parts.length > 1) {
        or.push({ firstName: { $regex: escapeRegex(parts[0]) }, lastName: { $regex: escapeRegex(parts.slice(1).join(' ')) } });
      }
      if (/^\d+$/.test(digits)) {
        or.push({ mobile: { $regex: escapeRegex(digits) } });
        const byNid = await this.db
          .collection('applications')
          .distinct('userId', { 'data.nationalId': { $regex: escapeRegex(digits) } });
        if (byNid.length) or.push({ _id: { $in: byNid } });
      }
      and.push({ $or: or });
    }
    const filter = and.length ? { $and: and } : {};
    const [items, total] = await Promise.all([
      this.users.find(filter).select(SAFE_FIELDS).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean<UserLean[]>(),
      this.users.countDocuments(filter),
    ]);
    return { items: items.map(toRow), total, page, limit };
  }

  private async find(id: string): Promise<UserLean> {
    if (!isValidObjectId(id)) throw notFound();
    const u = await this.users.findById(id).select(SAFE_FIELDS).lean<UserLean>();
    if (!u) throw notFound();
    return u;
  }

  @Get(':id')
  async detail(@Param('id') id: string) {
    const u = await this.find(id);
    const [apps, wallet, entries, orders] = await Promise.all([
      this.db
        .collection('applications')
        .find({ userId: u._id }, { projection: { role: 1, status: 1, trackingCode: 1, submittedAt: 1, decidedAt: 1, 'data.nationalId': 1 } })
        .sort({ submittedAt: -1 })
        .limit(20)
        .toArray(),
      this.db.collection('wallets').findOne({ userId: u._id }),
      this.db.collection('wallet_entries').find({ userId: u._id }).sort({ createdAt: -1, _id: -1 }).limit(10).toArray(),
      this.db
        .collection('orders')
        .find({ userId: u._id }, { projection: { number: 1, total: 1, status: 1, createdAt: 1 } })
        .sort({ createdAt: -1 })
        .limit(5)
        .toArray(),
    ]);
    const nationalId = apps.map((a) => (a.data as { nationalId?: string } | undefined)?.nationalId).find(Boolean);
    return {
      ...toRow(u),
      nationalId,
      birthDate: u.birthDate,
      walletBalance: (wallet?.balance as number | undefined) ?? 0,
      registrations: apps.map((a) => ({
        id: String(a._id),
        role: a.role,
        status: a.status,
        trackingCode: a.trackingCode,
        submittedAt: a.submittedAt,
        decidedAt: a.decidedAt,
      })),
      recentTransactions: entries.map((e) => ({
        id: String(e._id),
        amount: e.amount,
        kind: e.kind,
        description: e.description,
        createdAt: e.createdAt,
      })),
      recentOrders: orders.map((o) => ({ id: String(o._id), number: o.number, total: o.total, status: o.status, createdAt: o.createdAt })),
    };
  }

  @Patch(':id/status')
  async setStatus(@Param('id') id: string, @CurrentUser() admin: UserDocument, @Body() body: unknown) {
    const u = await this.find(id);
    const { suspended, reason } = parse(StatusBody, body ?? {});
    if (String(u._id) === admin.id || u.roles?.some((r) => r.role === 'super_admin')) {
      throw new AppException('CANNOT_SUSPEND_ADMIN', 'حساب مدیر کل را نمی‌توان مسدود کرد.', 400);
    }
    const update = suspended
      ? reason
        ? { $set: { suspended: true, suspendedAt: new Date(), suspendReason: reason } }
        : { $set: { suspended: true, suspendedAt: new Date() }, $unset: { suspendReason: 1 } }
      : { $set: { suspended: false }, $unset: { suspendedAt: 1, suspendReason: 1 } };
    await this.users.updateOne({ _id: u._id }, update);
    if (suspended) {
      await this.auth.revokeAll(String(u._id));
      await this.stores.closeForOwner(u._id);
    }
    return toRow(await this.find(id));
  }
}
