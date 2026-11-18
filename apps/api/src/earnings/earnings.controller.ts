import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Put, Query } from '@nestjs/common';
import { CommissionOverrideInput, CommissionPlatformInput, EarningsQuery, type CommissionOverrideScope } from '@seko/shared';
import { z } from 'zod';
import { Roles } from '../auth/roles.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';
import { EarningsService } from './earnings.service.js';
import { CommissionService } from './commission.service.js';

const Scope = z.enum(['space', 'owner'], { message: 'نوع استثنا معتبر نیست.' });
const DateRangeQuery = EarningsQuery.pick({ from: true, to: true });

/** Space owners see only their own earnings. */
@Controller('earnings')
@Roles('club_manager', 'coach')
export class OwnerEarningsController {
  constructor(private readonly earnings: EarningsService) {}

  @Get('mine')
  mine(@CurrentUser() user: UserDocument, @Query() query: unknown) {
    return this.earnings.mine(user._id, parse(EarningsQuery, query));
  }
}

/** Super admin: platform commission, per-space / per-owner overrides, history and totals. */
@Controller('admin')
@Roles('super_admin')
export class AdminCommissionController {
  constructor(
    private readonly commission: CommissionService,
    private readonly earnings: EarningsService,
  ) {}

  private actor = (a: UserDocument) => ({ id: String(a.id), role: 'super_admin' });

  @Get('commission')
  get() {
    return this.commission.get();
  }

  @Patch('commission')
  set(@CurrentUser() admin: UserDocument, @Body() body: unknown) {
    return this.commission.setPlatform(parse(CommissionPlatformInput, body ?? {}), this.actor(admin));
  }

  @Get('commission/history')
  history() {
    return this.commission.history();
  }

  @Put('commission/overrides/:scope/:id')
  setOverride(@CurrentUser() admin: UserDocument, @Param('scope') scope: string, @Param('id') id: string, @Body() body: unknown) {
    return this.commission.setOverride(parse(Scope, scope) as CommissionOverrideScope, id, parse(CommissionOverrideInput, body).percent, this.actor(admin));
  }

  @Delete('commission/overrides/:scope/:id')
  @HttpCode(200)
  clearOverride(@CurrentUser() admin: UserDocument, @Param('scope') scope: string, @Param('id') id: string) {
    return this.commission.clearOverride(parse(Scope, scope) as CommissionOverrideScope, id, this.actor(admin));
  }

  @Get('earnings/overview')
  overview(@Query() query: unknown) {
    return this.earnings.overview(parse(DateRangeQuery, query));
  }
}
