import { Module, OnModuleInit } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ProClub, ProClubSchema } from './pro-club.schema.js';
import { ClubMembership, ClubMembershipSchema } from './membership.schema.js';
import { Certificate, CertificateSchema, Counter, CounterSchema } from './certificate.schema.js';
import { ClubJudge, ClubJudgeConfig, ClubJudgeConfigSchema, ClubJudgeSchema } from './judge.schema.js';
import { JudgingService } from './judging.service.js';
import { ProClubsService } from './pro-clubs.service.js';
import { MembershipsService } from './memberships.service.js';
import { CertificatesService } from './certificates.service.js';
import { AdminProClubsController, CertificatesController, ProClubsController } from './pro-clubs.controller.js';
import { FilesModule } from '../files/files.controller.js';
import { UsersModule } from '../users/users.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { PaymentsService } from '../payments/payments.service.js';
import { WalletModule } from '../wallet/wallet.module.js';

/** Professional clubs (کلوب حرفه‌ای‌ها): catalog, membership → payment → video → review → certificate → public verify. */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: ProClub.name, schema: ProClubSchema },
      { name: ClubMembership.name, schema: ClubMembershipSchema },
      { name: Certificate.name, schema: CertificateSchema },
      { name: Counter.name, schema: CounterSchema },
      { name: ClubJudge.name, schema: ClubJudgeSchema },
      { name: ClubJudgeConfig.name, schema: ClubJudgeConfigSchema },
    ]),
    FilesModule,
    UsersModule,
    PaymentsModule,
    WalletModule,
  ],
  providers: [ProClubsService, MembershipsService, CertificatesService, JudgingService],
  controllers: [ProClubsController, AdminProClubsController, CertificatesController],
  exports: [ProClubsService, MembershipsService, CertificatesService],
})
export class ProClubsModule implements OnModuleInit {
  constructor(
    private readonly memberships: MembershipsService,
    private readonly payments: PaymentsService,
  ) {}

  onModuleInit() {
    this.payments.registerHandler('club_fee', (p) => this.memberships.onPaymentPaid(p));
    this.payments.registerExpiryHandler('club_fee', (p) => this.memberships.onPaymentExpired(p));
  }
}
