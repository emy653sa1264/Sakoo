import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Application, ApplicationSchema } from './application.schema.js';
import { RegistrationsService } from './registrations.service.js';
import { RegistrationsController, CoachesController } from './registrations.controller.js';
import { AdminRegistrationsService } from './admin-registrations.service.js';
import { AdminRegistrationsController } from './admin-registrations.controller.js';
import { IdentityBackfill } from './identity-backfill.js';
import { UsersModule } from '../users/users.module.js';
import { FilesModule } from '../files/files.controller.js';
import { StoresModule } from '../shop/stores.module.js';

@Module({
  imports: [MongooseModule.forFeature([{ name: Application.name, schema: ApplicationSchema }]), UsersModule, FilesModule, StoresModule],
  providers: [RegistrationsService, AdminRegistrationsService, IdentityBackfill],
  controllers: [RegistrationsController, CoachesController, AdminRegistrationsController],
  exports: [RegistrationsService],
})
export class RegistrationsModule {}
