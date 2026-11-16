import { Controller, Get } from '@nestjs/common';
import { Roles } from '../auth/roles.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { CoachDashboardService } from './dashboard.service.js';

@Controller('coach/dashboard')
@Roles('coach')
export class CoachDashboardController {
  constructor(private readonly dashboard: CoachDashboardService) {}

  @Get()
  get(@CurrentUser() user: UserDocument) {
    return this.dashboard.build(user);
  }
}
