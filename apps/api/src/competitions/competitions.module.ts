import { Module, OnModuleInit } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  AthleteCard,
  AthleteCardSchema,
  Competition,
  CompetitionBracket,
  CompetitionBracketSchema,
  CompetitionCategory,
  CompetitionCategorySchema,
  CompetitionEarning,
  CompetitionEarningSchema,
  CompetitionMatch,
  CompetitionMatchSchema,
  CompetitionRegistration,
  CompetitionRegistrationSchema,
  CompetitionSchema,
} from './competition.schema.js';
import { ParentLink, ParentLinkSchema } from '../training/training.schemas.js';
import { User, UserSchema } from '../users/user.schema.js';
import { SportClub, SportClubSchema } from '../sport-clubs/sport-club.schema.js';
import { FilesModule } from '../files/files.controller.js';
import { ReferenceModule } from '../reference/reference.controller.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { WalletModule } from '../wallet/wallet.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { PaymentsService } from '../payments/payments.service.js';
import { SettingsModule } from '../settings/settings.module.js';
import { EarningsModule } from '../earnings/earnings.module.js';
import { CoachShareModule } from '../coach-share/coach-share.module.js';
import { CompetitionsService } from './competitions.service.js';
import { RegistrationsService } from './registrations.service.js';
import { BracketsService } from './brackets.service.js';
import { CardsService } from './cards.service.js';
import { CompetitionEarningsService } from './competition-earnings.service.js';
import { CompetitionsJob } from './competitions.job.js';
import {
  AdminCompetitionsController,
  AthleteCompetitionsController,
  ManageCompetitionsController,
  PublicCardsController,
  PublicCompetitionsController,
  RefereeCompetitionsController,
} from './competitions.controllers.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Competition.name, schema: CompetitionSchema },
      { name: CompetitionCategory.name, schema: CompetitionCategorySchema },
      { name: CompetitionRegistration.name, schema: CompetitionRegistrationSchema },
      { name: CompetitionBracket.name, schema: CompetitionBracketSchema },
      { name: CompetitionMatch.name, schema: CompetitionMatchSchema },
      { name: AthleteCard.name, schema: AthleteCardSchema },
      { name: CompetitionEarning.name, schema: CompetitionEarningSchema },
      { name: ParentLink.name, schema: ParentLinkSchema },
      { name: User.name, schema: UserSchema },
      { name: SportClub.name, schema: SportClubSchema },
    ]),
    FilesModule,
    ReferenceModule,
    NotificationsModule,
    WalletModule,
    PaymentsModule,
    SettingsModule,
    EarningsModule,
    CoachShareModule,
  ],
  providers: [CompetitionsService, RegistrationsService, BracketsService, CardsService, CompetitionEarningsService, CompetitionsJob],
  // Static prefixes (`manage`, `registrations`, `cards`, `matches`, ...) are registered before the public `competitions/:id`.
  controllers: [ManageCompetitionsController, AthleteCompetitionsController, RefereeCompetitionsController, AdminCompetitionsController, PublicCompetitionsController, PublicCardsController],
  exports: [CompetitionsService, RegistrationsService, BracketsService],
})
export class CompetitionsModule implements OnModuleInit {
  constructor(
    private readonly registrations: RegistrationsService,
    private readonly payments: PaymentsService,
  ) {}

  onModuleInit() {
    this.payments.registerHandler('competition_registration', (p) => this.registrations.onPaymentPaid(p));
  }
}
