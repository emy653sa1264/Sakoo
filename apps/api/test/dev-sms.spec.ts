import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DevModule, devRoutesEnabled } from '../src/dev/dev.module';
import { DevSmsController } from '../src/dev/dev-sms.controller';
import { FakeSmsProvider } from '../src/sms/fake.provider';
import { SMS_PROVIDER, type SmsProvider } from '../src/sms/sms.types';

describe('dev last-sms route gating', () => {
  const combos: [string | undefined, string | undefined, boolean][] = [
    ['development', 'fake', true],
    [undefined, undefined, true], // both default to development / fake in loadEnv
    ['production', 'fake', false],
    ['test', 'fake', false],
    ['development', 'kavenegar', false],
    ['production', 'kavenegar', false],
  ];
  it.each(combos)('NODE_ENV=%s SMS_PROVIDER=%s -> enabled=%s', (NODE_ENV, SMS_PROVIDER, expected) => {
    expect(devRoutesEnabled({ NODE_ENV, SMS_PROVIDER })).toBe(expected);
    expect((DevModule.register({ NODE_ENV, SMS_PROVIDER }).controllers ?? []).length).toBe(expected ? 1 : 0);
  });

  async function appWith(provider: SmsProvider, controllers: unknown[]): Promise<INestApplication> {
    const mod = await Test.createTestingModule({ controllers: controllers as never[], providers: [{ provide: SMS_PROVIDER, useValue: provider }] }).compile();
    const app = mod.createNestApplication({ logger: false });
    app.setGlobalPrefix('api');
    await app.init();
    return app;
  }

  it('returns the last message sent to the mobile and 404 for others', async () => {
    const fake = new FakeSmsProvider();
    await fake.send({ to: '09190000001', templateCode: 't', text: '', token: '111111' });
    await fake.send({ to: '09190000001', templateCode: 't', text: '', token: '222222' });
    const app = await appWith(fake, [DevSmsController]);
    const ok = await request(app.getHttpServer()).get('/api/dev/last-sms').query({ mobile: '09190000001' });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ to: '09190000001', token: '222222' });
    expect((await request(app.getHttpServer()).get('/api/dev/last-sms').query({ mobile: '09190000002' })).status).toBe(404);
    expect((await request(app.getHttpServer()).get('/api/dev/last-sms')).status).toBe(400);
    await app.close();
  });

  it('is 404 when the provider is not the fake one, and absent when the controller is not registered', async () => {
    const real = await appWith({ send: async () => ({}) }, [DevSmsController]);
    expect((await request(real.getHttpServer()).get('/api/dev/last-sms').query({ mobile: '09190000001' })).status).toBe(404);
    await real.close();
    const none = await appWith(new FakeSmsProvider(), []);
    expect((await request(none.getHttpServer()).get('/api/dev/last-sms').query({ mobile: '09190000001' })).status).toBe(404);
    await none.close();
  });
});
