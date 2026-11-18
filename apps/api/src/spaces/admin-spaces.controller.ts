import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { SpaceActiveInput, SpacePatch, SpaceRejectInput, SpaceStatus } from '@seko/shared';
import { Roles } from '../auth/roles.decorator.js';
import { parse } from '../common/zod.js';
import { SpacesService } from './spaces.service.js';

const AdminQuery = z.object({
  status: z.enum(Object.values(SpaceStatus) as [SpaceStatus, ...SpaceStatus[]]).optional(),
  q: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

/** Space moderation queue (super admin). */
@Controller('admin/spaces')
@Roles('super_admin')
export class AdminSpacesController {
  constructor(private readonly spaces: SpacesService) {}

  @Get()
  list(@Query() query: unknown) {
    return this.spaces.adminList(parse(AdminQuery, query));
  }

  @Get(':id')
  one(@Param('id') id: string) {
    return this.spaces.adminGet(id);
  }

  @Post(':id/approve')
  @HttpCode(200)
  approve(@Param('id') id: string) {
    return this.spaces.approve(id);
  }

  @Post(':id/reject')
  @HttpCode(200)
  reject(@Param('id') id: string, @Body() body: unknown) {
    return this.spaces.reject(id, parse(SpaceRejectInput, body).reason);
  }

  @Post(':id/active')
  @HttpCode(200)
  active(@Param('id') id: string, @Body() body: unknown) {
    return this.spaces.adminSetActive(id, parse(SpaceActiveInput, body).active);
  }

  @Patch(':id')
  edit(@Param('id') id: string, @Body() body: unknown) {
    return this.spaces.adminEdit(id, parse(SpacePatch, body));
  }
}
