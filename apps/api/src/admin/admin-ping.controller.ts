import { Controller, Get } from '@nestjs/common';
import { Roles } from '../auth/roles.decorator.js';

@Controller('admin')
@Roles('super_admin')
export class AdminPingController {
  @Get('ping')
  ping() {
    return { ok: true };
  }
}
