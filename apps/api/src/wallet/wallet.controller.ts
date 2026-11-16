import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { WALLET_LIMITS, normalizePersianText, shebaSchema, tomanSchema, toPersianDigits } from '@seko/shared';
import { WalletService } from './wallet.service.js';
import { WithdrawalsService } from './withdrawals.service.js';
import { toEntryDto } from './wallet.schema.js';
import { toWithdrawalDto } from './withdrawal.schema.js';
import { PaymentsService } from '../payments/payments.service.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';
import { AppException } from '../common/errors.js';
import { SettingsService } from '../settings/settings.module.js';

export const PageQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export const faGrouped = (n: number) => toPersianDigits(n.toLocaleString('en-US')).replace(/,/g, '٬');

const TopupBody = z.object({
  amount: tomanSchema.pipe(
    z
      .number()
      .min(WALLET_LIMITS.minTopup, `حداقل مبلغ شارژ ${faGrouped(WALLET_LIMITS.minTopup)} تومان است.`)
      .max(WALLET_LIMITS.maxTopup, `حداکثر مبلغ شارژ ${faGrouped(WALLET_LIMITS.maxTopup)} تومان است.`),
  ),
});
const WithdrawalBody = z.object({
  amount: tomanSchema.pipe(z.number().min(WALLET_LIMITS.minWithdrawal, `حداقل مبلغ برداشت ${faGrouped(WALLET_LIMITS.minWithdrawal)} تومان است.`)),
  sheba: shebaSchema,
  accountHolder: z.string().transform(normalizePersianText).pipe(z.string().min(3, 'نام صاحب حساب را وارد کنید.').max(80)),
});
@Controller('wallet')
export class WalletController {
  constructor(
    private readonly wallet: WalletService,
    private readonly withdrawals: WithdrawalsService,
    private readonly payments: PaymentsService,
    private readonly settings: SettingsService,
  ) {}

  @Get()
  async get(@CurrentUser() user: UserDocument) {
    return { balance: await this.wallet.balance(user._id), currency: 'IRT' };
  }

  @Get('transactions')
  async transactions(@CurrentUser() user: UserDocument, @Query() query: unknown) {
    const { page, limit } = parse(PageQuery, query);
    const r = await this.wallet.history(user._id, page, limit);
    return { ...r, items: r.items.map(toEntryDto) };
  }

  /** Starts a gateway payment; the callback credits the wallet. */
  @Post('topup')
  async topup(@CurrentUser() user: UserDocument, @Body() body: unknown) {
    const { amount } = parse(TopupBody, body);
    const { paymentId, redirectUrl } = await this.payments.start(user, {
      purpose: 'wallet_topup',
      amount,
      description: `شارژ کیف پول سِکو — ${faGrouped(amount)} تومان`,
    });
    return { paymentId, redirectUrl };
  }

  @Get('withdrawals')
  async myWithdrawals(@CurrentUser() user: UserDocument, @Query() query: unknown) {
    const { page, limit } = parse(PageQuery, query);
    const r = await this.withdrawals.listForUser(user._id, page, limit);
    return { ...r, items: r.items.map(toWithdrawalDto) };
  }

  @Post('withdrawals')
  async requestWithdrawal(@CurrentUser() user: UserDocument, @Body() body: unknown) {
    const input = parse(WithdrawalBody, body);
    const { withdrawalMin } = await this.settings.get();
    if (input.amount < withdrawalMin) {
      throw new AppException('VALIDATION_ERROR', `amount: حداقل مبلغ برداشت ${faGrouped(withdrawalMin)} تومان است.`, 400);
    }
    return toWithdrawalDto(await this.withdrawals.request(user, input));
  }
}
