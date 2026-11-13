import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { retryInitialConnect } from './mongo-connect';
import { mongoOptions } from './mongo-options';
import { ConfigModule, ENV } from './config/config.module';
import type { Env } from './config/env';
import { HealthController } from './health/health.controller';
import { RedisModule } from './redis/redis.module';
import { AdminModule } from './admin/admin.module';
import { AuditModule } from './audit/audit.module';
import { StorageModule } from './storage/storage.module';
import { AuthModule } from './auth/auth.module';
import { DocumentsModule } from './documents/documents.module';
import { RegistrationModule } from './registration/registration.module';
import { PanelModule } from './panel/panel.module';
import { GeoModule } from './geo/geo.module';
import { SettingsModule } from './settings/settings.module';
import { DevModule } from './dev/dev.module';
import { SmsModule } from './sms/sms.module';
import { UsersModule } from './users/users.module';
import { HealthService } from './health/health.service';

@Module({
  imports: [
    ConfigModule,
    RedisModule,
    AuditModule,
    StorageModule,
    UsersModule,
    AuthModule,
    PanelModule,
    SettingsModule,
    GeoModule,
    AdminModule,
    DocumentsModule,
    RegistrationModule,
    SmsModule,
    DevModule.register(process.env),
    MongooseModule.forRootAsync({
      inject: [ENV],
      useFactory: (env: Env) => ({
        uri: env.MONGO_URI,
        ...mongoOptions,
        connectionFactory: (c: Parameters<typeof retryInitialConnect>[0]) =>
          retryInitialConnect(c, env.MONGO_URI, mongoOptions),
        // Boot even when Mongo is unreachable; mongoose keeps reconnecting in the background.
        lazyConnection: true,
        retryAttempts: 0,
      }),
    }),
  ],
  controllers: [HealthController],
  providers: [HealthService],
})
export class AppModule {}
