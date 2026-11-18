import { Controller, Get, Query } from '@nestjs/common';
import { z } from 'zod';
import { Roles } from '../auth/roles.decorator.js';
import { parse } from '../common/zod.js';
import { AuditService } from './audit.service.js';

const ListQuery = z.object({
  entity: z.string().max(60).optional(),
  actorId: z.string().max(40).optional(),
  limit: z.coerce.number().int('تعداد باید عدد صحیح باشد.').min(1, 'تعداد نامعتبر است.').optional(),
});

@Controller('admin/audit-logs')
@Roles('super_admin')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  list(@Query() query: unknown) {
    return this.audit.list(parse(ListQuery, query ?? {}));
  }
}
