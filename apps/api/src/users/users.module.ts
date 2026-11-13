import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AccountStatusHistory, AccountStatusHistorySchema } from './account-status-history.schema';
import { ClubManagerProfile, ClubManagerProfileSchema } from './profiles/club-manager-profile.schema';
import { OrganizationProfile, OrganizationProfileSchema } from './profiles/organization-profile.schema';
import { RefereeProfile, RefereeProfileSchema } from './profiles/referee-profile.schema';
import { StudentProfile, StudentProfileSchema } from './profiles/student-profile.schema';
import { TrainerProfile, TrainerProfileSchema } from './profiles/trainer-profile.schema';
import { User, UserSchema } from './user.schema';
import { UsersService } from './users.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: AccountStatusHistory.name, schema: AccountStatusHistorySchema },
      { name: StudentProfile.name, schema: StudentProfileSchema },
      { name: TrainerProfile.name, schema: TrainerProfileSchema },
      { name: ClubManagerProfile.name, schema: ClubManagerProfileSchema },
      { name: OrganizationProfile.name, schema: OrganizationProfileSchema },
      { name: RefereeProfile.name, schema: RefereeProfileSchema },
    ]),
  ],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
