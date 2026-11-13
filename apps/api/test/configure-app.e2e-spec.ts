import { Body, Controller, Get, HttpException, Logger, Param, Post, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { IsString } from 'class-validator';
import request from 'supertest';
import { configureApp } from '../src/configure-app';
import { loadEnv } from '../src/config/env';
import { HealthController } from '../src/health/health.controller';
import { HealthService } from '../src/health/health.service';
import { AppError } from '../src/common/errors';
import { messages } from '../src/common/messages.fa';

class EchoDto {
  @IsString() name!: string;
}

@Controller('echo')
class EchoController {
  @Post() echo(@Body() dto: EchoDto) {
    return dto;
  }
  @Get('boom') boom() {
    throw new Error('nationalId 0123456789 dup key secret');
  }
  @Get('app-error') appError() {
    throw new AppError('FORBIDDEN', 403, { reason: 'x' });
  }
  @Get('app-500') app500() {
    throw new AppError('INTERNAL_ERROR', 500);
  }
  @Get('http/:status') http(@Param('status') status: string) {
    throw new HttpException('nope', Number(status));
  }
  @Get('limited') limited() {
    throw new HttpException({ message: 'slow', retryAfterSeconds: 42 }, 429);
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

  describe('error filter', () => {
    let errorLog: jest.SpyInstance;
    beforeEach(() => {
      errorLog = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    });
    afterEach(() => errorLog.mockRestore());

    it('hides unexpected errors: exact 500 body, scrubbed log', async () => {
      app = await build('test');
      const res = await request(app.getHttpServer()).get('/api/echo/boom?token=abc').expect(500);
      expect(res.body).toEqual({ code: 'INTERNAL_ERROR', message: messages.INTERNAL_ERROR });
      const logged = JSON.stringify(errorLog.mock.calls);
      expect(logged).not.toContain('0123456789');
      expect(logged).not.toContain('secret');
      expect(logged).not.toContain('abc');
      expect(logged).toContain('Error');
      expect(logged).toContain('/api/echo/boom');
    });

    it('logs 5xx AppErrors and HttpExceptions, not 4xx', async () => {
      app = await build('test');
      await request(app.getHttpServer()).get('/api/echo/app-500').expect(500);
      await request(app.getHttpServer()).get('/api/echo/http/503').expect(503);
      expect(errorLog).toHaveBeenCalledTimes(2);
      await request(app.getHttpServer()).get('/api/echo/app-error').expect(403);
      expect(errorLog).toHaveBeenCalledTimes(2);
    });

    it('passes AppError details through', async () => {
      app = await build('test');
      const res = await request(app.getHttpServer()).get('/api/echo/app-error').expect(403);
      expect(res.body).toEqual({ code: 'FORBIDDEN', message: messages.FORBIDDEN, details: { reason: 'x' } });
    });

    it('maps 401, 403, 409 and unmapped 418', async () => {
      app = await build('test');
      const get = (s: number) => request(app.getHttpServer()).get(`/api/echo/http/${s}`);
      expect((await get(401).expect(401)).body.code).toBe('UNAUTHORIZED');
      expect((await get(403).expect(403)).body.code).toBe('FORBIDDEN');
      expect((await get(409).expect(409)).body.code).toBe('CONFLICT');
      const teapot = await get(418).expect(418);
      expect(teapot.body).toEqual({ code: 'BAD_REQUEST', message: messages.BAD_REQUEST });
    });

    it('maps 429 to RATE_LIMITED with Retry-After', async () => {
      app = await build('test');
      const res = await request(app.getHttpServer()).get('/api/echo/limited').expect(429);
      expect(res.headers['retry-after']).toBe('42');
      expect(res.body).toEqual({
        code: 'RATE_LIMITED',
        message: messages.RATE_LIMITED,
        details: { retryAfterSeconds: 42 },
      });
    });

    it('returns 413 PAYLOAD_TOO_LARGE for an oversized JSON body', async () => {
      app = await build('test');
      const res = await request(app.getHttpServer())
        .post('/api/echo')
        .send({ name: 'x'.repeat(200_000) })
        .expect(413);
      expect(res.body).toEqual({ code: 'PAYLOAD_TOO_LARGE', message: messages.PAYLOAD_TOO_LARGE });
    });

    it('returns 400 BAD_REQUEST for malformed JSON', async () => {
      app = await build('test');
      const res = await request(app.getHttpServer())
        .post('/api/echo')
        .set('Content-Type', 'application/json')
        .send('{bad')
        .expect(400);
      expect(res.body).toEqual({ code: 'BAD_REQUEST', message: messages.BAD_REQUEST });
    });
  });
});
