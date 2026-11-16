import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { WALLET_LIMITS, tomanSchema, toPersianDigits } from '@seko/shared';
import { WalletService } from './wallet.service.js';
import { toEntryDto } from './wallet.schema.js';
import { PaymentsService } from '../payments/payments.service.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';

export const PageQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
const fa = (n: number) => toPersianDigits(n.toLocaleString('en-US')).replace(/,/g, '٬');

const TopupBody = z.object({
  amount: tomanSchema.pipe(
    z
      .number()
      .min(WALLET_LIMITS.minTopup, `حداقل مبلغ شارژ ${fa(WALLET_LIMITS.minTopup)} تومان است.`)
      .max(WALLET_LIMITS.maxTopup, `حداکثر مبلغ شارژ ${fa(WALLET_LIMITS.maxTopup)} تومان است.`),
  ),
});

@Controller('wallet')
export class WalletController {
  constructor(
    private readonly wallet: WalletService,
    private readonly payments: PaymentsService,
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
      description: `شارژ کیف پول سِکو — ${fa(amount)} تومان`,
    });
    return { paymentId, redirectUrl };
  }
}
