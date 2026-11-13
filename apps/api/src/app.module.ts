import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { createRedis } from './redis';
import { retryInitialConnect } from './mongo-connect';
import { mongoOptions } from './mongo-options';
import { ConfigModule, ENV } from './config/config.module';
import type { Env } from './config/env';
import { HealthController } from './health/health.controller';
import { HealthService, REDIS } from './health/health.service';

@Module({
  imports: [
    ConfigModule,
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
  providers: [
    HealthService,
    {
      provide: REDIS,
      inject: [ENV],
      useFactory: (env: Env) => createRedis(env.REDIS_URL),
    },
  ],
})
export class AppModule {}
