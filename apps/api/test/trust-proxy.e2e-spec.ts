import { Controller, Get, Req, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Request } from 'express';
import request from 'supertest';
import { configureApp } from '../src/configure-app';
import { loadEnv } from '../src/config/env';

@Controller('whoami')
class WhoAmI {
  @Get() ip(@Req() req: Request) {
    return { ip: req.ip };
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
  NODE_ENV: 'test',
};

async function ipFor(hops: string | undefined, xff: string): Promise<string> {
  const mod = await Test.createTestingModule({ controllers: [WhoAmI] }).compile();
  const app: INestApplication = mod.createNestApplication({ logger: false });
  configureApp(app, loadEnv(hops === undefined ? base : { ...base, TRUST_PROXY_HOPS: hops }));
  await app.init();
  try {
    return (await request(app.getHttpServer()).get('/api/whoami').set('x-forwarded-for', xff).expect(200)).body.ip;
  } finally {
    await app.close();
  }
}

describe('TRUST_PROXY_HOPS', () => {
  const xff = '203.0.113.1, 198.51.100.2';
  it('defaults to 1 hop: the rightmost X-Forwarded-For entry (the one the trusted proxy appended)', async () => {
    expect(await ipFor(undefined, xff)).toBe('198.51.100.2');
    expect(await ipFor('1', xff)).toBe('198.51.100.2');
  });
  it('0 ignores X-Forwarded-For and uses the socket address', async () => {
    expect(await ipFor('0', xff)).toMatch(/127\.0\.0\.1$/);
  });
  it('2 trusts two hops', async () => {
    expect(await ipFor('2', xff)).toBe('203.0.113.1');
  });
  it('parses the env table: blank means the default 1, never 0', () => {
    const hops = (v: string) => loadEnv({ ...base, TRUST_PROXY_HOPS: v }).TRUST_PROXY_HOPS;
    expect(hops('')).toBe(1);
    expect(hops('  ')).toBe(1);
    expect(hops('0')).toBe(0);
    expect(hops('3')).toBe(3);
  });
  it('rejects out-of-range or non-integer values', () => {
    for (const bad of ['-1', '4', '1.5', 'abc']) expect(() => loadEnv({ ...base, TRUST_PROXY_HOPS: bad })).toThrow(/TRUST_PROXY_HOPS/);
  });
});
