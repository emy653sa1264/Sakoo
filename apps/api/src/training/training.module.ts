import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { TRAINING_MODELS } from './training.schemas.js';
import { Application, ApplicationSchema } from '../registrations/application.schema.js';
import { UsersModule } from '../users/users.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { RosterService } from './roster.service.js';
import { InsightsService } from './insights.service.js';
import { ClassesService } from './classes.service.js';
import { CoachClassesController } from './coach.controller.js';

/** Coaching domain: classes, sessions/attendance, programs, progress, badges, student & parent views. */
@Module({
  imports: [
    MongooseModule.forFeature([...TRAINING_MODELS, { name: Application.name, schema: ApplicationSchema }]),
    UsersModule,
    NotificationsModule,
  ],
  providers: [RosterService, InsightsService, ClassesService],
  controllers: [CoachClassesController],
  exports: [RosterService, InsightsService],
})
export class TrainingModule {}
