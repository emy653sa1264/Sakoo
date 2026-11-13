import { Global, Module, type INestApplication } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import type Redis from 'ioredis';
import type { Connection } from 'mongoose';
import { AuditModule } from '../src/audit/audit.module';
import { ConfigModule, ENV } from '../src/config/config.module';
import { loadEnv, type Env } from '../src/config/env';
import { RedisModule } from '../src/redis/redis.module';
import { SettingsModule } from '../src/settings/settings.module';
import { FakeSmsProvider } from '../src/sms/fake.provider';
import { SmsAccountEvents } from '../src/sms/sms-account-events';
import { SmsOtpSender } from '../src/sms/sms-otp-sender';
import { SmsModule } from '../src/sms/sms.module';
import { SMS_OPTIONS, SmsService } from '../src/sms/sms.service';
import { SMS_PROVIDER } from '../src/sms/sms.types';
import { loadTestEnv } from './helpers/env';
import { connectTestMongo, dropTestDb } from './helpers/mongo';
import { TEST_DBS, connectTestRedis, dropTestRedis, testRedisUrl } from './helpers/redis';

loadTestEnv();
process.env.REDIS_URL = testRedisUrl(TEST_DBS.sms);

const OFFSET = 210 * 60_000;
/** Tehran wall clock on 2026-11-13. */
const at = (h: number, m = 0) => new Date(Date.UTC(2026, 10, 13, h, m) - OFFSET);
let seq = 0;
const mobile = () => `0919${String(7000000 + ++seq).padStart(7, '0')}`;

describe('SMS module (real Mongo + Redis + BullMQ)', () => {
  let conn: Connection;
  let app: INestApplication;
  let testRedis: Redis;
  let sms: SmsService;
  let provider: FakeSmsProvider;
  const env = (): Env => loadEnv(process.env);
  const col = (n: string) => conn.db!.collection(n);
  const rows = (to: string, eventCode?: string) => col('sms_log').find({ to, ...(eventCode ? { eventCode } : {}) }).toArray();

  async function waitFor<T>(fn: () => Promise<T | false | null | undefined>, ms = 8000): Promise<T> {
    const end = Date.now() + ms;
    for (;;) {
      const v = await fn();
      if (v) return v;
      if (Date.now() > end) throw new Error('waitFor timed out');
      await new Promise((r) => setTimeout(r, 50));
    }
  }
  async function user(over: Record<string, unknown> = {}) {
    const m = mobile();
    const r = await col('users').insertOne({
      nationalId: `99${String(++seq).padStart(8, '0')}`, mobile: m, passwordHash: 'x', role: 'trainer', status: 'pending_review',
      smsInformational: true, createdAt: new Date(), ...over,
    });
    return { id: String(r.insertedId), mobile: m };
  }
  const withStatus = async (to: string, status: string) => {
    const r = (await rows(to))[0];
    return r?.status === status ? r : false;
  };

  beforeAll(async () => {
    testRedis = await connectTestRedis(TEST_DBS.sms);
    conn = await connectTestMongo('sms');
    @Global()
    @Module({
      providers: [{ provide: getConnectionToken(), useValue: conn }, { provide: SMS_OPTIONS, useValue: { backoffMs: 30, attempts: 3 } }],
      exports: [getConnectionToken(), SMS_OPTIONS],
    })
    class TestMongoModule {}
    const mod = await Test.createTestingModule({
      imports: [ConfigModule, RedisModule, TestMongoModule, AuditModule, SettingsModule, SmsModule],
    })
      .overrideProvider(ENV)
      .useValue(env())
      .compile();
    app = mod.createNestApplication({ logger: false });
    await app.init();
    await conn.model('SmsLog').init();
    sms = app.get(SmsService);
    provider = app.get<FakeSmsProvider>(SMS_PROVIDER);
    sms.startWorker();
  });

  afterAll(async () => {
    try {
      await app?.close();
    } finally {
      // BullMQ keys live under the dedicated `sms:` prefix of this spec's own redis db.
      let cursor = '0';
      do {
        const [next, keys] = await testRedis.scan(cursor, 'MATCH', 'sms:*', 'COUNT', 500);
        cursor = next;
        if (keys.length) await testRedis.unlink(...keys);
      } while (cursor !== '0');
      await dropTestRedis(testRedis);
      await dropTestDb(conn);
    }
  });

  it('queues, then the worker sends and marks the row sent', async () => {
    const to = mobile();
    expect(await sms.send('SMS-03', to, {}, { now: at(10) })).toBe('queued');
    const row = await waitFor(() => withStatus(to, 'sent'));
    expect(row.providerMessageId).toMatch(/^fake-/);
    expect(row.attempts).toBe(1);
    expect(provider.sent.find((m) => m.to === to)?.text).toContain('مدارک شما تأیید شد');
  });

  it('outside 08:00-22:00 the row is scheduled for the next 08:00 and nothing is sent yet', async () => {
    const to = mobile();
    expect(await sms.send('SMS-03', to, {}, { now: at(23, 30) })).toBe('queued');
    const [row] = await rows(to);
    expect(row.status).toBe('queued');
    expect(row.scheduledFor).toEqual(new Date(at(8).getTime() + 86_400_000));
    await new Promise((r) => setTimeout(r, 300));
    expect(provider.sent.some((m) => m.to === to)).toBe(false);
  });

  it('enforces the daily cap per recipient and code (2nd SMS-03 -> skipped_cap, logged)', async () => {
    const to = mobile();
    expect(await sms.send('SMS-03', to, {}, { now: at(10) })).toBe('queued');
    expect(await sms.send('SMS-03', to, {}, { now: at(11) })).toBe('skipped_cap');
    const statuses = (await rows(to, 'SMS-03')).map((r) => r.status);
    expect(statuses).toContain('skipped_cap');
    expect(statuses).toHaveLength(2);
    // next Tehran day: the counter has rolled over
    expect(await sms.send('SMS-03', to, {}, { now: new Date(at(10).getTime() + 86_400_000) })).toBe('queued');
  });

  it('skips users who opted out of informational SMS, but always sends the OTP', async () => {
    const u = await user({ smsInformational: false });
    expect(await sms.send('SMS-03', u.mobile, {}, { userId: u.id, now: at(10) })).toBe('skipped_opt_out');
    expect((await rows(u.mobile, 'SMS-03'))[0].status).toBe('skipped_opt_out');
    await app.get(SmsOtpSender).send(u.mobile, '123456', 'login');
    expect(provider.sent.find((m) => m.to === u.mobile)).toMatchObject({ token: '123456' });
    const [otp] = await rows(u.mobile, 'SMS-02');
    expect(otp.status).toBe('sent');
    expect(JSON.stringify(otp)).not.toContain('123456'); // the code is never stored
  });

  it('a duplicate dedupeKey is not sent twice', async () => {
    const to = mobile();
    const key = `dk-${to}`;
    expect(await sms.send('SMS-06', to, { id: 'A1' }, { dedupeKey: key, now: at(10) })).toBe('queued');
    expect(await sms.send('SMS-06', to, { id: 'A1' }, { dedupeKey: key, now: at(10) })).toBe('deduped');
    expect(await rows(to)).toHaveLength(1);
  });

  it('retries a failing provider 3 times, then logs failed', async () => {
    const to = mobile();
    provider.failNext = 3;
    await sms.send('SMS-06', to, { id: 'F1' }, { now: at(10) });
    const row = await waitFor(() => withStatus(to, 'failed'));
    expect(row.attempts).toBe(3);
    expect(row.error).toBe('Error');
    expect(provider.sent.some((m) => m.to === to)).toBe(false);
  });

  it('recovers when the provider fails once', async () => {
    const to = mobile();
    provider.failNext = 1;
    await sms.send('SMS-06', to, { id: 'R1' }, { now: at(10) });
    const row = await waitFor(() => withStatus(to, 'sent'));
    expect(row.attempts).toBe(2);
  });

  it('an OTP delivery failure is logged failed and propagates', async () => {
    const to = mobile();
    provider.failNext = 1;
    await expect(app.get(SmsOtpSender).send(to, '654321', 'login')).rejects.toThrow();
    expect((await rows(to, 'SMS-02'))[0].status).toBe('failed');
  });

  it('a missing template param throws and logs nothing', async () => {
    const to = mobile();
    await expect(sms.send('SMS-04', to, {}, { now: at(10) })).rejects.toThrow();
    expect(await rows(to)).toHaveLength(0);
  });

  it('SMS-04 text carries the rejection reason', async () => {
    const to = mobile();
    await sms.send('SMS-04', to, { reason: 'تصویر نامشخص' }, { now: at(10) });
    await waitFor(() => withStatus(to, 'sent'));
    expect(provider.sent.find((m) => m.to === to)!.text).toContain('تصویر نامشخص');
  });

  it('account events: one SMS-03 row on approval, SMS-04 carries the reason', async () => {
    const events = app.get(SmsAccountEvents);
    const u = await user();
    await events.accountApproved(u.id);
    expect(await rows(u.mobile, 'SMS-03')).toHaveLength(1);
    const v = await user();
    await events.accountRejected(v.id, 'x'); // real clock: may be scheduled for the morning, so only the log row is asserted
    expect(await rows(v.mobile, 'SMS-04')).toHaveLength(1);
    await events.registrationSubmitted(v.id);
    expect(await rows(v.mobile, 'SMS-01')).toHaveLength(1);
  });
});
