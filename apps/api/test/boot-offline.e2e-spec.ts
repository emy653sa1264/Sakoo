import type { INestApplication } from '@nestjs/common';
import request from 'supertest';

describe('boot with Mongo and Redis unreachable', () => {
  let app: INestApplication;

  beforeAll(() => {
    Object.assign(process.env, {
      MONGO_URI: 'mongodb://localhost:1/sakko?directConnection=true',
      REDIS_URL: 'redis://localhost:1',
      S3_ENDPOINT: 'http://localhost:1',
      S3_ACCESS_KEY: 'a',
      S3_SECRET_KEY: 'b',
      JWT_ACCESS_SECRET: 'c',
      JWT_REFRESH_SECRET: 'd',
      ZIBAL_MERCHANT: 'z',
      KAVENEGAR_API_KEY: 'k',
    });
  });
  afterAll(async () => app?.close());

  it('boots, reports degraded, and exports OpenAPI', async () => {
    const { NestFactory } = await import('@nestjs/core');
    const { AppModule } = await import('../src/app.module');
    const { configureApp } = await import('../src/configure-app');
    const { createOpenApiDocument } = await import('../src/openapi');
    const { loadEnv } = await import('../src/config/env');
    const start = Date.now();
    app = await NestFactory.create(AppModule, { logger: false });
    configureApp(app, loadEnv(process.env));
    await app.init();
    expect(Date.now() - start).toBeLessThan(5000);

    const res = await request(app.getHttpServer()).get('/api/health').expect(503);
    expect(res.body).toEqual({ status: 'degraded', mongo: false, redis: false });

    const responses = createOpenApiDocument(app).paths['/api/health'].get!.responses;
    expect(Object.keys(responses)).toEqual(expect.arrayContaining(['200', '503']));
  }, 15000);
});
