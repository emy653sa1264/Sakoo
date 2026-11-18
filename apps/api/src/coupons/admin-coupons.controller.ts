import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { CouponBulkInput, CouponInput, CouponPatch, CouponStatus } from '@seko/shared';
import { Roles } from '../auth/roles.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';
import { CouponsService } from './coupons.service.js';

const ListQuery = z.object({
  status: z.enum(Object.values(CouponStatus) as [CouponStatus, ...CouponStatus[]]).optional(),
  q: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

/** Coupon management (super admin). */
@Controller('admin/coupons')
@Roles('super_admin')
export class AdminCouponsController {
  constructor(private readonly coupons: CouponsService) {}

  @Post()
  create(@CurrentUser() admin: UserDocument, @Body() body: unknown) {
    return this.coupons.create(parse(CouponInput, body), admin.id);
  }

  @Post('bulk')
  bulk(@CurrentUser() admin: UserDocument, @Body() body: unknown) {
    return this.coupons.bulkCreate(parse(CouponBulkInput, body), admin.id);
  }

  @Get('generate-code')
  async generate() {
    return { code: await this.coupons.generateFreeCode() };
  }

  @Get()
  list(@Query() query: unknown) {
    return this.coupons.list(parse(ListQuery, query));
  }

  @Get(':id')
  one(@Param('id') id: string) {
    return this.coupons.get(id);
  }

  @Get(':id/stats')
  stats(@Param('id') id: string) {
    return this.coupons.stats(id);
  }

  @Patch(':id')
  edit(@CurrentUser() admin: UserDocument, @Param('id') id: string, @Body() body: unknown) {
    return this.coupons.update(id, parse(CouponPatch, body), admin.id);
  }

  @Post(':id/pause')
  @HttpCode(200)
  pause(@CurrentUser() admin: UserDocument, @Param('id') id: string) {
    return this.coupons.setPaused(id, true, admin.id);
  }

  @Post(':id/activate')
  @HttpCode(200)
  activate(@CurrentUser() admin: UserDocument, @Param('id') id: string) {
    return this.coupons.setPaused(id, false, admin.id);
  }
}
