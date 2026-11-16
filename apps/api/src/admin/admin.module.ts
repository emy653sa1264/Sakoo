import { StoresModule } from '../shop/stores.module.js';
import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { AdminUsersController } from './admin-users.controller.js';
import { AdminReportsController } from './admin-reports.controller.js';

/** Super-admin pages that read across modules: users, reports, platform settings. */
@Module({
  imports: [UsersModule, AuthModule, StoresModule],
  controllers: [AdminUsersController, AdminReportsController],
})
export class AdminModule {}
