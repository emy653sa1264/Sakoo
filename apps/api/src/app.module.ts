import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { env } from './config/env.js';
import { RedisModule } from './common/redis.module.js';
import { HealthController } from './health/health.controller.js';
import { UsersModule } from './users/users.module.js';
import { AuthModule } from './auth/auth.module.js';
import { AdminPingController } from './admin/admin-ping.controller.js';
import { SmsModule } from './sms/sms.provider.js';
import { ReferenceModule } from './reference/reference.controller.js';
import { FilesModule } from './files/files.controller.js';
import { RegistrationsModule } from './registrations/registrations.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { TrainingModule } from './training/training.module.js';
import { ProClubsModule } from './pro-clubs/pro-clubs.module.js';
import { SportClubsModule } from './sport-clubs/sport-clubs.module.js';

@Module({
  imports: [
    MongooseModule.forRootAsync({ useFactory: () => ({ uri: env().MONGO_URI }) }),
    EventEmitterModule.forRoot(),
    RedisModule,
    SmsModule,
    ReferenceModule,
    FilesModule,
    RegistrationsModule,
    ProClubsModule,
    SportClubsModule,
    UsersModule,
    AuthModule,
    NotificationsModule,
    TrainingModule,
  ],
  controllers: [HealthController, AdminPingController],
})
export class AppModule {}
