import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Application, ApplicationSchema } from './application.schema.js';
import { RegistrationsService } from './registrations.service.js';
import { RegistrationsController, CoachesController } from './registrations.controller.js';
import { UsersModule } from '../users/users.module.js';
import { FilesModule } from '../files/files.controller.js';

@Module({
  imports: [MongooseModule.forFeature([{ name: Application.name, schema: ApplicationSchema }]), UsersModule, FilesModule],
  providers: [RegistrationsService],
  controllers: [RegistrationsController, CoachesController],
  exports: [RegistrationsService],
})
export class RegistrationsModule {}
