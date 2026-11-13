import { Body, Controller, Post, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { IsString } from 'class-validator';
import request from 'supertest';
import { configureApp } from '../src/configure-app';
import { loadEnv } from '../src/config/env';
import { HealthController } from '../src/health/health.controller';
import { HealthService } from '../src/health/health.service';
import { messages } from '../src/common/messages.fa';

class EchoDto {
  @IsString() name!: string;
}

@Controller('echo')
class EchoController {
  @Post() echo(@Body() dto: EchoDto) {
    return dto;
  }
}

const base = {
  MONGO_URI: 'mongodb://localhost:1/x',
  REDIS_URL: 'redis://localhost:1',
  S3_ENDPOINT: 'http://localhost:1',
  S3_ACCESS_KEY: 'a',
  S3_SECRET_KEY: 'b',
  JWT_ACCESS_SECRET: 'q7Gx2mZp9LwK4vRt8NsB1cYd6HjF3aUe',
  JWT_REFRESH_SECRET: 'Z5nVb0XcM8rTq2LkW9yHp4JdS7gFa1Eu',
  ZIBAL_MERCHANT: 'z',
  KAVENEGAR_API_KEY: 'k',
};

async function build(nodeEnv: string, ok = true): Promise<INestApplication> {
  const mod = await Test.createTestingModule({
    controllers: [HealthController, EchoController],
    providers: [
      {
        provide: HealthService,
        useValue: { check: async () => ({ status: ok ? 'ok' : 'degraded', mongo: ok, redis: ok }) },
      },
    ],
  }).compile();
  const app = mod.createNestApplication();
  configureApp(app, loadEnv({ ...base, NODE_ENV: nodeEnv }));
  await app.init();
  return app;
}

describe('configureApp', () => {
  let app: INestApplication;
  afterEach(async () => app.close());

  it('serves health under /api (200 and 503) and not at the root', async () => {
    app = await build('test');
    await request(app.getHttpServer()).get('/api/health').expect(200);
    await request(app.getHttpServer()).get('/health').expect(404);
    await app.close();
    app = await build('test', false);
    await request(app.getHttpServer()).get('/api/health').expect(503);
  });

  it('returns NOT_FOUND with a Persian message and no stack', async () => {
    app = await build('test');
    const res = await request(app.getHttpServer()).get('/api/nope').expect(404);
    expect(res.body).toEqual({ code: 'NOT_FOUND', message: messages.NOT_FOUND });
    expect(JSON.stringify(res.body)).not.toContain('stack');
  });

  it('returns VALIDATION_FAILED listing offending fields', async () => {
    app = await build('test');
    const res = await request(app.getHttpServer()).post('/api/echo').send({ name: 5, extra: 1 }).expect(400);
    expect(res.body.code).toBe('VALIDATION_FAILED');
    expect(res.body.message).toBe(messages.VALIDATION_FAILED);
    expect(res.body.details.fields).toEqual(expect.arrayContaining(['name', 'extra']));
    expect(res.body.stack).toBeUndefined();
  });

  it('exposes /api/openapi.json outside production only', async () => {
    app = await build('development');
    const res = await request(app.getHttpServer()).get('/api/openapi.json').expect(200);
    expect(Object.keys(res.body.paths)).toContain('/api/health');
    await app.close();
    app = await build('production');
    await request(app.getHttpServer()).get('/api/openapi.json').expect(404);
  });
});
