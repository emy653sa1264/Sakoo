import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { User, UserSchema } from './user.schema.js';
import { UsersService } from './users.service.js';
import { SuperAdminSeeder } from './super-admin.seeder.js';

@Module({
  imports: [MongooseModule.forFeature([{ name: User.name, schema: UserSchema }])],
  providers: [UsersService, SuperAdminSeeder],
  exports: [UsersService, MongooseModule],
})
export class UsersModule {}
