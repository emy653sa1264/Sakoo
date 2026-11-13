import type Redis from 'ioredis';
import { createRedis } from '../src/redis';
import { SENTINEL, TEST_DBS, connectTestRedis, dropTestRedis, newSentinelValue, testRedisUrl } from './helpers/redis';

// Real Redis, dedicated db index. Only the keys planted here are ever removed (UNLINK by name).
describe('connectTestRedis adoption (real Redis)', () => {
  let raw: Redis;
  const planted = [SENTINEL, 'zz:foreign:key', 'rl:ours'];
  beforeAll(async () => {
    raw = createRedis(testRedisUrl(TEST_DBS.helper));
    if (raw.status !== 'ready') await new Promise<void>((r) => raw.once('ready', () => r()));
    // the db must be empty; otherwise another run/project owns it
    expect(await raw.dbsize()).toBe(0);
  });
  afterEach(async () => {
    await raw.unlink(...planted);
  });
  afterAll(async () => {
    await raw.unlink(...planted);
    raw.disconnect();
  });

  it('refuses to adopt a leftover sentinel when a foreign key is present', async () => {
    await raw.set(SENTINEL, newSentinelValue(Date.now() - 2 * 3_600_000, 999_999));
    await raw.set('zz:foreign:key', '1');
    await expect(connectTestRedis(TEST_DBS.helper)).rejects.toThrow(/outside the app prefixes/);
    expect(await raw.get('zz:foreign:key')).toBe('1');
  });

  it('adopts a stale sentinel with only app keys, and drop releases it', async () => {
    await raw.set(SENTINEL, newSentinelValue(Date.now() - 2 * 3_600_000, 999_999));
    await raw.set('rl:ours', '1');
    const r = await connectTestRedis(TEST_DBS.helper);
    await dropTestRedis(r);
    expect(await raw.dbsize()).toBe(0);
  });
});
