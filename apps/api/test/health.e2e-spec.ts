import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { HealthController } from '../src/health/health.controller';
import { HealthService } from '../src/health/health.service';
import { createOpenApiDocument } from '../src/openapi';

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
  await app.init();
  return app;
}

describe('GET /health', () => {
  let app: INestApplication;
  afterEach(async () => app.close());

  it('503 degraded when mongo is down', async () => {
    app = await appWith({ mongo: false, redis: true });
    const res = await request(app.getHttpServer()).get('/health').expect(503);
    expect(res.body).toEqual({ status: 'degraded', mongo: false, redis: true });
  });

  it('200 ok when both up, and OpenAPI documents both responses', async () => {
    app = await appWith({ mongo: true, redis: true });
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body.status).toBe('ok');
    const doc = createOpenApiDocument(app);
    const responses = doc.paths['/health'].get!.responses;
    expect(Object.keys(responses)).toEqual(expect.arrayContaining(['200', '503']));
  });
});
