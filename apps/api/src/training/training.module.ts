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
import { SessionsService } from './sessions.service.js';
import { BadgesService } from './badges.service.js';
import { CoachSessionsController } from './sessions.controller.js';
import { ProgramsService } from './programs.service.js';
import { TemplatesController, CoachProgramsController } from './programs.controller.js';
import { ProgressService } from './progress.service.js';
import { CoachProgressController } from './progress.controller.js';
import { FamilyService } from './family.service.js';
import { StudentController, ParentController } from './family.controller.js';
import { CoachDashboardService } from './dashboard.service.js';
import { CoachDashboardController } from './dashboard.controller.js';
import { WalletEntry, WalletEntrySchema } from '../wallet/wallet.schema.js';
import { TuitionPayment, TuitionPaymentSchema } from '../tuition/tuition.schema.js';

/** Coaching domain: classes, sessions/attendance, programs, progress, badges, student & parent views. */
import { CoachStudentsService } from './coach-students.service.js';
import { CoachLinksService } from './coach-links.service.js';

@Module({
  imports: [
    MongooseModule.forFeature([...TRAINING_MODELS, { name: Application.name, schema: ApplicationSchema },
      // read-only here: the coach dashboard's real tuition revenue / overdue fees
      { name: WalletEntry.name, schema: WalletEntrySchema },
      { name: TuitionPayment.name, schema: TuitionPaymentSchema },
    ]),
    UsersModule,
    NotificationsModule,
  ],
  providers: [CoachStudentsService, CoachLinksService, RosterService, InsightsService, ClassesService, SessionsService, BadgesService, ProgramsService, ProgressService, FamilyService, CoachDashboardService],
  controllers: [CoachClassesController, CoachSessionsController, TemplatesController, CoachProgramsController, CoachProgressController, StudentController, ParentController, CoachDashboardController],
  exports: [RosterService, InsightsService, CoachLinksService, BadgesService],
})
export class TrainingModule {}
