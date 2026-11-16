import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { env } from './config/env.js';
import { RedisModule } from './common/redis.module.js';
import { HealthController } from './health/health.controller.js';

@Module({
  imports: [
    MongooseModule.forRootAsync({ useFactory: () => ({ uri: env().MONGO_URI }) }),
    EventEmitterModule.forRoot(),
    RedisModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
