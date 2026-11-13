import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module';
import { City, CitySchema } from '../geo/city.schema';
import { Province, ProvinceSchema } from '../geo/province.schema';
import { Sport, SportSchema } from '../geo/sport.schema';
import { AccountStatusHistory, AccountStatusHistorySchema } from '../users/account-status-history.schema';
import { ClubManagerProfile, ClubManagerProfileSchema } from '../users/profiles/club-manager-profile.schema';
import { OrganizationProfile, OrganizationProfileSchema } from '../users/profiles/organization-profile.schema';
import { RefereeProfile, RefereeProfileSchema } from '../users/profiles/referee-profile.schema';
import { StudentProfile, StudentProfileSchema } from '../users/profiles/student-profile.schema';
import { TrainerProfile, TrainerProfileSchema } from '../users/profiles/trainer-profile.schema';
import { User, UserSchema } from '../users/user.schema';
import { NoopUserNotifier, USER_DOCUMENTS, USER_NOTIFIER } from './admin-ports';
import { DocumentsModule } from '../documents/documents.module';
import { DocumentsService } from '../documents/documents.service';
import { AdminDocumentsController } from './admin-documents.controller';
import { AdminUsersController } from './admin-users.controller';
import { AdminUsersService } from './admin-users.service';

@Module({
  imports: [
    AuthModule, // UsersModule (UsersService) + SessionStore
    DocumentsModule,
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: AccountStatusHistory.name, schema: AccountStatusHistorySchema },
      { name: Province.name, schema: ProvinceSchema },
      { name: City.name, schema: CitySchema },
      { name: Sport.name, schema: SportSchema },
      { name: StudentProfile.name, schema: StudentProfileSchema },
      { name: TrainerProfile.name, schema: TrainerProfileSchema },
      { name: ClubManagerProfile.name, schema: ClubManagerProfileSchema },
      { name: OrganizationProfile.name, schema: OrganizationProfileSchema },
      { name: RefereeProfile.name, schema: RefereeProfileSchema },
    ]),
  ],
  controllers: [AdminUsersController, AdminDocumentsController],
  providers: [
    AdminUsersService,
    // Task 16 binds the SMS-backed notifier; DocumentsService is the real lister (Task 15).
    { provide: USER_NOTIFIER, useClass: NoopUserNotifier },
    { provide: USER_DOCUMENTS, useExisting: DocumentsService },
  ],
})
export class AdminModule {}
