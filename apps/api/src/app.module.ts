import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import Redis from 'ioredis';
import { loadEnv } from './config/env';
import { HealthController } from './health/health.controller';
import { HealthService, REDIS } from './health/health.service';

const env = loadEnv(process.env);

@Module({
  imports: [
    MongooseModule.forRoot(env.MONGO_URI, { serverSelectionTimeoutMS: 2000 }),
  ],
  controllers: [HealthController],
  providers: [
    HealthService,
    {
      provide: REDIS,
      useFactory: () =>
        new Redis(env.REDIS_URL, { maxRetriesPerRequest: 1, enableOfflineQueue: false }),
    },
  ],
})
export class AppModule {}
