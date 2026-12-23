import { Body, Controller, Delete, Get, HttpCode, Logger, Param, Patch, Post } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, Types, isValidObjectId } from 'mongoose';
import { revenueBeneficiaryInput } from '@seko/shared';
import { Roles } from '../auth/roles.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { User } from '../users/user.schema.js';
import { parse } from '../common/zod.js';
import { AppException } from '../common/errors.js';
import { WalletService } from '../wallet/wallet.service.js';
import { SettingsService } from '../settings/settings.module.js';
import { RevenueBeneficiary, type RevenueBeneficiaryDocument } from './revenue-beneficiary.schema.js';
import { assertPercentRoom } from './revenue-share.rules.js';

const notFound = () => new AppException('BENEFICIARY_NOT_FOUND', 'ذی‌نفع یافت نشد.', 404);

/**
 * Super-admin management of revenue-share beneficiaries (business owner, other parties). The coach's own rule lives in the
 * platform settings; this only decides who else is credited from each purchase. Wallets stay read-only for the admin.
 */
@Controller('admin/revenue-shares')
@Roles('super_admin')
export class RevenueShareController {
  private readonly log = new Logger(RevenueShareController.name);

  constructor(
    @InjectModel(RevenueBeneficiary.name) private readonly model: Model<RevenueBeneficiary>,
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly wallet: WalletService,
    private readonly settings: SettingsService,
  ) {}

  private async dto(b: RevenueBeneficiaryDocument) {
    const [u, balance] = await Promise.all([
      this.users.findById(b.userId).select({ mobile: 1, firstName: 1, lastName: 1 }).lean<{ mobile: string; firstName?: string; lastName?: string }>(),
      this.wallet.balance(b.userId),
    ]);
    return {
      id: String(b._id),
      name: b.name,
      kind: b.kind,
      active: b.active,
      rules: b.rules ?? {},
      userId: String(b.userId),
      user: u ? { mobile: u.mobile, name: [u.firstName, u.lastName].filter(Boolean).join(' ') || undefined } : undefined,
      balance,
      updatedAt: b.updatedAt,
    };
  }

  /** Validates the body, resolves the wallet owner and checks the percent room against the coach rule and the others. */
  private async prepare(body: unknown, selfId?: string) {
    const input = parse(revenueBeneficiaryInput, body ?? {});
    const user = await this.users.findOne({ mobile: input.mobile }).select({ _id: 1 }).lean();
    if (!user) throw new AppException('USER_NOT_FOUND', 'کاربری با این شمارهٔ موبایل یافت نشد؛ ذی‌نفع باید کاربر ثبت‌نام‌شده باشد.', 404);
    const others = (await this.model.find(selfId ? { _id: { $ne: new Types.ObjectId(selfId) } } : {}).lean()).map((o) => ({ active: o.active, rules: o.rules }));
    const settings = await this.settings.get();
    assertPercentRoom(settings.coachShare, [...others, { active: input.active, rules: input.rules }], settings.revenue.clubJudgesPercent);
    const { mobile: _mobile, ...rest } = input;
    return { ...rest, userId: user._id };
  }

  @Get()
  async list() {
    const items = await this.model.find({}).sort({ createdAt: 1, _id: 1 });
    return { items: await Promise.all(items.map((b) => this.dto(b))) };
  }

  @Post()
  async create(@Body() body: unknown, @CurrentUser() admin: UserDocument) {
    const data = await this.prepare(body);
    const b = await this.model.create(data);
    this.log.log(`revenue beneficiary ${b.id} created by ${admin.id}`);
    return this.dto(b);
  }

  @Patch(':id')
  async update(@Param('id') id: string, @Body() body: unknown, @CurrentUser() admin: UserDocument) {
    if (!isValidObjectId(id)) throw notFound();
    if (!(await this.model.exists({ _id: id }))) throw notFound();
    const data = await this.prepare(body, id);
    const b = await this.model.findByIdAndUpdate(id, { $set: data }, { returnDocument: 'after' });
    if (!b) throw notFound();
    this.log.log(`revenue beneficiary ${id} updated by ${admin.id}`);
    return this.dto(b);
  }

  @Delete(':id')
  @HttpCode(200)
  async remove(@Param('id') id: string, @CurrentUser() admin: UserDocument) {
    if (!isValidObjectId(id)) throw notFound();
    const r = await this.model.deleteOne({ _id: id });
    if (!r.deletedCount) throw notFound();
    this.log.log(`revenue beneficiary ${id} deleted by ${admin.id}`);
    return { ok: true };
  }
}
