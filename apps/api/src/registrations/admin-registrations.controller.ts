import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { ApplicantRoles, ApplicationItemKeys } from '@seko/shared';
import { AdminRegistrationsService } from './admin-registrations.service.js';
import { Roles } from '../auth/roles.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';
import { AppException } from '../common/errors.js';

const ListQuery = z.object({
  status: z.enum(['pending', 'approved', 'rejected', 'correction_required']).optional(),
  role: z.enum(ApplicantRoles).optional(),
  provinceId: z.string().optional(),
  disciplineId: z.string().optional(),
  q: z.string().max(60).optional(),
  sort: z.enum(['oldest', 'newest']).default('oldest'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const reasonRequired = () => new AppException('REASON_REQUIRED', 'دلیل را حداقل در ۱۰ کاراکتر بنویسید.', 400);
const message = (body: unknown) => {
  const m = (body as { message?: unknown } | undefined)?.message;
  if (typeof m !== 'string' || m.trim().length < 10) throw reasonRequired();
  return m.trim();
};
const CorrectionItems = z
  .array(z.object({ key: z.enum(ApplicationItemKeys), note: z.string().max(300).optional() }))
  .min(1, 'حداقل یک بخش را برای اصلاح انتخاب کنید.');

@Controller('admin/registrations')
@Roles('super_admin')
export class AdminRegistrationsController {
  constructor(private readonly admin: AdminRegistrationsService) {}

  @Get()
  list(@Query() query: unknown) {
    return this.admin.list(parse(ListQuery, query));
  }

  @Get('stats')
  stats() {
    return this.admin.stats();
  }

  @Get(':id')
  detail(@Param('id') id: string) {
    return this.admin.detail(id);
  }

  @Post(':id/approve')
  @HttpCode(200)
  approve(@Param('id') id: string, @CurrentUser() user: UserDocument) {
    return this.admin.approve(id, user);
  }

  @Post(':id/reject')
  @HttpCode(200)
  reject(@Param('id') id: string, @CurrentUser() user: UserDocument, @Body() body: unknown) {
    return this.admin.reject(id, user, message(body));
  }

  @Post(':id/request-correction')
  @HttpCode(200)
  requestCorrection(@Param('id') id: string, @CurrentUser() user: UserDocument, @Body() body: unknown) {
    const msg = message(body);
    const items = parse(CorrectionItems, (body as { items?: unknown }).items);
    return this.admin.requestCorrection(id, user, msg, items);
  }
}
