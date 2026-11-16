import { Controller, Get, Query } from '@nestjs/common';
import { z } from 'zod';
import { WalletService } from './wallet.service.js';
import { toEntryDto } from './wallet.schema.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';

export const PageQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

@Controller('wallet')
export class WalletController {
  constructor(private readonly wallet: WalletService) {}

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
}
