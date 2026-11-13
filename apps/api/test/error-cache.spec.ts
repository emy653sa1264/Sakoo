import { Controller, Get, Header, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppError } from '../src/common/errors';
import { AppExceptionFilter } from '../src/common/http-exception.filter';
import { SettingsController } from '../src/settings/settings.controller';
import { SettingsService } from '../src/settings/settings.service';

@Controller('t')
class CacheProbe {
  @Get('ok') @Header('Cache-Control', 'public, max-age=300') ok() { return { ok: true }; }
  @Get('nf') @Header('Cache-Control', 'public, max-age=300') nf() { throw new AppError('NOT_FOUND', 404); }
  @Get('down') @Header('Cache-Control', 'public, max-age=300') down() { throw new AppError('SERVICE_UNAVAILABLE', 503); }
  @Get('boom') @Header('Cache-Control', 'public, max-age=300') boom(): never { throw new Error('x'); }
}

const settings = { get: jest.fn(), getVersionPolicy: jest.fn() };

describe('error responses are never publicly cacheable', () => {
  let app: INestApplication;
  beforeAll(async () => {
    const mod = await Test.createTestingModule({ controllers: [CacheProbe, SettingsController], providers: [{ provide: SettingsService, useValue: settings }] }).compile();
    app = mod.createNestApplication({ logger: false });
    app.useGlobalFilters(new AppExceptionFilter());
    await app.init();
  });
  afterAll(() => app.close());

  it('success keeps the controller header', async () => {
    const r = await request(app.getHttpServer()).get('/t/ok').expect(200);
    expect(r.headers['cache-control']).toBe('public, max-age=300');
  });

  it.each([['nf', 404], ['down', 503], ['boom', 500]])('/t/%s (%i) -> no-store, no public', async (p, status) => {
    const r = await request(app.getHttpServer()).get(`/t/${p}`).expect(status);
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.headers['cache-control']).not.toMatch(/public/);
  });

  it('unknown routes and malformed JSON bodies are no-store too', async () => {
    expect((await request(app.getHttpServer()).get('/nope').expect(404)).headers['cache-control']).toBe('no-store');
    const r = await request(app.getHttpServer()).post('/t/ok').set('Content-Type', 'application/json').send('{bad').expect((x) => { if (x.status < 400) throw new Error('expected error'); });
    expect(r.headers['cache-control']).toBe('no-store');
  });

  it('public settings endpoints: 200 keeps public, 60; a 503 is no-store', async () => {
    settings.get.mockResolvedValue({});
    settings.getVersionPolicy.mockResolvedValue({ minSupportedBuild: 1 });
    expect((await request(app.getHttpServer()).get('/settings/public').expect(200)).headers['cache-control']).toBe('public, max-age=60');
    expect((await request(app.getHttpServer()).get('/app/version-policy').expect(200)).headers['cache-control']).toBe('public, max-age=60');
    settings.get.mockRejectedValue(new AppError('SERVICE_UNAVAILABLE', 503));
    settings.getVersionPolicy.mockRejectedValue(new AppError('SERVICE_UNAVAILABLE', 503));
    for (const p of ['/settings/public', '/app/version-policy']) {
      const r = await request(app.getHttpServer()).get(p).expect(503);
      expect(r.headers['cache-control']).toBe('no-store');
    }
  });
});
