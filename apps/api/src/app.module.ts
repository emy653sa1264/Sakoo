import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { createRedis } from './redis';
import { retryInitialConnect } from './mongo-connect';
import { mongoOptions } from './mongo-options';
import { loadEnv } from './config/env';
import { HealthController } from './health/health.controller';
import { HealthService, REDIS } from './health/health.service';

const env = loadEnv(process.env);

@Module({
  imports: [
    MongooseModule.forRoot(env.MONGO_URI, {
      ...mongoOptions,
      connectionFactory: (c) => retryInitialConnect(c, env.MONGO_URI, mongoOptions),
      // Boot even when Mongo is unreachable; mongoose keeps reconnecting in the background.
      lazyConnection: true,
      retryAttempts: 0,
    }),
  ],
  controllers: [HealthController],
  providers: [
    HealthService,
    {
      provide: REDIS,
      useFactory: () => createRedis(env.REDIS_URL),
    },
  ],
})
export class AppModule {}
