import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { User, UserSchema } from './user.schema.js';
import { LoginDay, LoginDaySchema } from './login-day.schema.js';
import { UsersService } from './users.service.js';
import { SuperAdminSeeder } from './super-admin.seeder.js';

@Module({
  imports: [MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: LoginDay.name, schema: LoginDaySchema },
    ])],
  providers: [UsersService, SuperAdminSeeder],
  exports: [UsersService, MongooseModule],
})
export class UsersModule {}
