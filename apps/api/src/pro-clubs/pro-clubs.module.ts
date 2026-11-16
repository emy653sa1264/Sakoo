import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ProClub, ProClubSchema } from './pro-club.schema.js';
import { ClubMembership, ClubMembershipSchema } from './membership.schema.js';
import { Certificate, CertificateSchema, Counter, CounterSchema } from './certificate.schema.js';
import { ProClubsService } from './pro-clubs.service.js';
import { MembershipsService } from './memberships.service.js';
import { CertificatesService } from './certificates.service.js';
import { CLUB_PAYMENT_GATEWAY, MockClubPaymentGateway } from './club-payment.gateway.js';
import { AdminProClubsController, CertificatesController, ProClubsController } from './pro-clubs.controller.js';
import { FilesModule } from '../files/files.controller.js';
import { UsersModule } from '../users/users.module.js';

/** Professional clubs (کلوب حرفه‌ای‌ها): catalog, membership → payment → video → review → certificate → public verify. */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: ProClub.name, schema: ProClubSchema },
      { name: ClubMembership.name, schema: ClubMembershipSchema },
      { name: Certificate.name, schema: CertificateSchema },
      { name: Counter.name, schema: CounterSchema },
    ]),
    FilesModule,
    UsersModule,
  ],
  providers: [ProClubsService, MembershipsService, CertificatesService, { provide: CLUB_PAYMENT_GATEWAY, useClass: MockClubPaymentGateway }],
  controllers: [ProClubsController, AdminProClubsController, CertificatesController],
  exports: [ProClubsService, MembershipsService, CertificatesService],
})
export class ProClubsModule {}
