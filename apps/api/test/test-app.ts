import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getConnectionToken } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
import { Redis } from 'ioredis';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/main.config.js';
import { REDIS } from '../src/common/redis.module.js';
import { SuperAdminSeeder } from '../src/users/super-admin.seeder.js';

export interface TestApp {
  app: INestApplication;
  http: () => ReturnType<typeof request>;
  mongo: Connection;
  redis: Redis;
  reset(): Promise<void>;
  close(): Promise<void>;
}

export async function createTestApp(): Promise<TestApp> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication({ logger: ['error'] });
  configureApp(app);
  await app.init();
  await Promise.all(app.get<Connection>(getConnectionToken()).modelNames().map((n) => app.get<Connection>(getConnectionToken()).model(n).init()));
  const mongo = app.get<Connection>(getConnectionToken());
  const redis = app.get<Redis>(REDIS);
  const http = () => request(app.getHttpServer());
  const reset = async () => {
    await Promise.all(Object.values(mongo.collections).map((c) => c.deleteMany({})));
    await redis.flushdb();
    await app.get(SuperAdminSeeder).run();
  };
  return { app, http, mongo, redis, reset, close: () => app.close() };
}
