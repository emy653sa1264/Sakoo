import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { HealthController } from '../src/health/health.controller';
import { HealthService } from '../src/health/health.service';
import { configureApp } from '../src/configure-app';
import { loadEnv } from '../src/config/env';
import { createOpenApiDocument } from '../src/openapi';

const testEnv = {
  MONGO_URI: 'mongodb://localhost:1/x',
  REDIS_URL: 'redis://localhost:1',
  S3_ENDPOINT: 'http://localhost:1',
  S3_ACCESS_KEY: 'a',
  S3_SECRET_KEY: 'b',
  JWT_ACCESS_SECRET: 'c',
  JWT_REFRESH_SECRET: 'd',
  ZIBAL_MERCHANT: 'z',
  KAVENEGAR_API_KEY: 'k',
  NODE_ENV: 'test',
};

async function appWith(result: { mongo: boolean; redis: boolean }) {
  const mod = await Test.createTestingModule({
    controllers: [HealthController],
    providers: [
      {
        provide: HealthService,
        useValue: {
          check: async () => ({
            status: result.mongo && result.redis ? 'ok' : 'degraded',
            ...result,
          }),
        },
      },
    ],
  }).compile();
  const app = mod.createNestApplication();
  configureApp(app, loadEnv(testEnv));
  await app.init();
  return app;
}

describe('GET /api/health', () => {
  let app: INestApplication;
  afterEach(async () => app.close());

  it('503 degraded when mongo is down', async () => {
    app = await appWith({ mongo: false, redis: true });
    const res = await request(app.getHttpServer()).get('/api/health').expect(503);
    expect(res.body).toEqual({ status: 'degraded', mongo: false, redis: true });
  });

  it('200 ok when both up, and OpenAPI documents both responses', async () => {
    app = await appWith({ mongo: true, redis: true });
    const res = await request(app.getHttpServer()).get('/api/health').expect(200);
    expect(res.body.status).toBe('ok');
    const doc = createOpenApiDocument(app);
    const responses = doc.paths['/api/health'].get!.responses;
    expect(Object.keys(responses)).toEqual(expect.arrayContaining(['200', '503']));
  });
});
