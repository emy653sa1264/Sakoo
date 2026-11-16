import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, Types, isValidObjectId } from 'mongoose';
import { z } from 'zod';
import { WalletEntryKind, WithdrawalStatus, normalizePersianText, toAsciiDigits } from '@seko/shared';
import { Wallet, WalletEntry, toEntryDto } from './wallet.schema.js';
import { WalletService } from './wallet.service.js';
import { WithdrawalsService } from './withdrawals.service.js';
import { toWithdrawalDto } from './withdrawal.schema.js';
import { PageQuery } from './wallet.controller.js';
import { User } from '../users/user.schema.js';
import { Roles } from '../auth/roles.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';
import { AppException } from '../common/errors.js';

const WalletsQuery = PageQuery.extend({ q: z.string().max(60).optional() });
const LedgerQuery = PageQuery.extend({ kind: z.enum(Object.values(WalletEntryKind) as [WalletEntryKind, ...WalletEntryKind[]]).optional() });
const WithdrawalsQuery = PageQuery.extend({
  status: z.enum(Object.values(WithdrawalStatus) as [WithdrawalStatus, ...WithdrawalStatus[]]).optional(),
});
const ApproveBody = z.object({ bankRef: z.string().trim().max(60).optional() }).default({});
const RejectBody = z.object({ reason: z.string().trim().min(10, 'دلیل را حداقل در ۱۰ کاراکتر بنویسید.').max(500) });

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const userNotFound = () => new AppException('USER_NOT_FOUND', 'کاربر یافت نشد.', 404);

type UserLite = { _id: Types.ObjectId; mobile: string; firstName?: string; lastName?: string };
const userSummary = (u?: UserLite) =>
  u ? { id: String(u._id), mobile: u.mobile, name: [u.firstName, u.lastName].filter(Boolean).join(' ') || undefined } : undefined;

@Controller('admin')
@Roles('super_admin')
export class AdminWalletController {
  constructor(
    private readonly wallet: WalletService,
    private readonly withdrawals: WithdrawalsService,
    @InjectModel(Wallet.name) private readonly wallets: Model<Wallet>,
    @InjectModel(WalletEntry.name) private readonly entries: Model<WalletEntry>,
    @InjectModel(User.name) private readonly users: Model<User>,
  ) {}

  private async usersById(ids: Types.ObjectId[]) {
    const list = await this.users.find({ _id: { $in: ids } }).select({ mobile: 1, firstName: 1, lastName: 1 }).lean<UserLite[]>();
    return new Map(list.map((u) => [String(u._id), u]));
  }

  /** All wallets, richest first. `q` matches mobile digits or first/last name. */
  @Get('wallets')
  async listWallets(@Query() query: unknown) {
    const { q, page, limit } = parse(WalletsQuery, query);
    const filter: Record<string, unknown> = {};
    if (q?.trim()) {
      const digits = toAsciiDigits(q).replace(/\s/g, '');
      const text = escapeRegex(normalizePersianText(q));
      const or: Record<string, unknown>[] = [{ firstName: { $regex: text } }, { lastName: { $regex: text } }];
      if (/^\d+$/.test(digits)) or.push({ mobile: { $regex: escapeRegex(digits) } });
      const ids = await this.users.find({ $or: or }).distinct('_id');
      filter.userId = { $in: ids };
    }
    const [items, total, sum] = await Promise.all([
      this.wallets.find(filter).sort({ balance: -1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
      this.wallets.countDocuments(filter),
      this.wallets.aggregate<{ s: number }>([{ $match: filter }, { $group: { _id: null, s: { $sum: '$balance' } } }]),
    ]);
    const users = await this.usersById(items.map((w) => w.userId));
    return {
      items: items.map((w) => {
        const u = userSummary(users.get(String(w.userId)));
        return { userId: String(w.userId), mobile: u?.mobile, name: u?.name, balance: w.balance, updatedAt: w.updatedAt };
      }),
      total,
      page,
      limit,
      totalBalance: sum[0]?.s ?? 0,
    };
  }

  @Get('wallets/:userId/transactions')
  async userLedger(@Param('userId') userId: string, @Query() query: unknown) {
    const { page, limit } = parse(PageQuery, query);
    if (!isValidObjectId(userId)) throw userNotFound();
    const u = await this.users.findById(userId).lean<UserLite>();
    if (!u) throw userNotFound();
    const [r, balance] = await Promise.all([this.wallet.history(u._id, page, limit), this.wallet.balance(u._id)]);
    return { ...r, user: userSummary(u), balance, items: r.items.map(toEntryDto) };
  }

  /** The platform-wide ledger, newest first. */
  @Get('wallet-transactions')
  async ledger(@Query() query: unknown) {
    const { kind, page, limit } = parse(LedgerQuery, query);
    const filter = kind ? { kind } : {};
    const [items, total] = await Promise.all([
      this.entries.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit),
      this.entries.countDocuments(filter),
    ]);
    const users = await this.usersById(items.map((e) => e.userId));
    return {
      items: items.map((e) => ({ ...toEntryDto(e), userId: String(e.userId), user: userSummary(users.get(String(e.userId))) })),
      total,
      page,
      limit,
    };
  }

  @Get('withdrawals')
  async listWithdrawals(@Query() query: unknown) {
    const { status, page, limit } = parse(WithdrawalsQuery, query);
    const r = await this.withdrawals.list({ status }, page, limit);
    const users = await this.usersById(r.items.map((w) => w.userId));
    return { ...r, items: r.items.map((w) => ({ ...toWithdrawalDto(w), user: userSummary(users.get(String(w.userId))) })) };
  }

  @Post('withdrawals/:id/approve')
  @HttpCode(200)
  async approve(@Param('id') id: string, @CurrentUser() admin: UserDocument, @Body() body: unknown) {
    const { bankRef } = parse(ApproveBody, body ?? {});
    return toWithdrawalDto(await this.withdrawals.approve(id, admin, bankRef));
  }

  @Post('withdrawals/:id/reject')
  @HttpCode(200)
  async reject(@Param('id') id: string, @CurrentUser() admin: UserDocument, @Body() body: unknown) {
    const { reason } = parse(RejectBody, body ?? {});
    return toWithdrawalDto(await this.withdrawals.reject(id, admin, reason));
  }
}
