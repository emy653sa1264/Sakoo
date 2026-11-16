import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import type { Redis } from 'ioredis';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp, parseTrustProxy } from '../src/main.config.js';
import { REDIS } from '../src/common/redis.module.js';

describe('TRUST_PROXY', () => {
  it('parses false / true / hop counts / address lists', () => {
    expect(parseTrustProxy(undefined)).toBe(false);
    expect(parseTrustProxy('')).toBe(false);
    expect(parseTrustProxy('false')).toBe(false);
    expect(parseTrustProxy('0')).toBe(false);
    expect(parseTrustProxy('true')).toBe(true);
    expect(parseTrustProxy('1')).toBe(1);
    expect(parseTrustProxy(' 2 ')).toBe(2);
    expect(parseTrustProxy('loopback, 10.0.0.0/8')).toBe('loopback, 10.0.0.0/8');
  });

  describe('with one trusted hop, req.ip is the X-Forwarded-For client', () => {
    let app: INestApplication;
    let redis: Redis;
    beforeAll(async () => {
      const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
      app = moduleRef.createNestApplication({ logger: ['error'] });
      configureApp(app, { trustProxy: 1 });
      await app.init();
      redis = app.get<Redis>(REDIS);
    });
    afterAll(async () => { await app.close(); });
    beforeEach(async () => { await redis.flushdb(); });

    it('clients behind the proxy get their own rate-limit bucket', async () => {
      const http = () => request(app.getHttpServer());
      for (let i = 0; i < 30; i++) await http().get('/api/v1/verify/SK-180-0001').set('X-Forwarded-For', '203.0.113.1');
      await http().get('/api/v1/verify/SK-180-0001').set('X-Forwarded-For', '203.0.113.1').expect(429);
      const other = await http().get('/api/v1/verify/SK-180-0001').set('X-Forwarded-For', '203.0.113.2');
      expect(other.status).not.toBe(429);
      const keys = (await redis.keys('ratelimit:verify:*')).sort();
      expect(keys.some((k) => k.includes('203.0.113.1'))).toBe(true);
      expect(keys.some((k) => k.includes('203.0.113.2'))).toBe(true);
    });
  });
});
