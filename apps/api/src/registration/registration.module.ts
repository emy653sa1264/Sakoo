import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module';
import { DocumentsModule } from '../documents/documents.module';
import { GeoModule } from '../geo/geo.module';
import { SmsModule } from '../sms/sms.module';
import { ClubManagerProfile, ClubManagerProfileSchema } from '../users/profiles/club-manager-profile.schema';
import { OrganizationProfile, OrganizationProfileSchema } from '../users/profiles/organization-profile.schema';
import { RefereeProfile, RefereeProfileSchema } from '../users/profiles/referee-profile.schema';
import { StudentProfile, StudentProfileSchema } from '../users/profiles/student-profile.schema';
import { TrainerProfile, TrainerProfileSchema } from '../users/profiles/trainer-profile.schema';
import { RegistrationController } from './registration.controller';
import { RegistrationService } from './registration.service';
import { RegistrationSweeper } from './registration.sweeper';

@Module({
  imports: [
    AuthModule, // UsersService, PasswordService, OtpService, TokenService
    DocumentsModule,
    GeoModule,
    SmsModule, // ACCOUNT_EVENTS (SMS-01)
    MongooseModule.forFeature([
      { name: StudentProfile.name, schema: StudentProfileSchema },
      { name: TrainerProfile.name, schema: TrainerProfileSchema },
      { name: ClubManagerProfile.name, schema: ClubManagerProfileSchema },
      { name: OrganizationProfile.name, schema: OrganizationProfileSchema },
      { name: RefereeProfile.name, schema: RefereeProfileSchema },
    ]),
  ],
  controllers: [RegistrationController],
  providers: [RegistrationService, RegistrationSweeper],
  exports: [RegistrationService],
})
export class RegistrationModule {}
