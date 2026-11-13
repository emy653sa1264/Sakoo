import { SENTINEL, SENTINEL_STALE_MS, claimTestDb, newSentinelValue, parseSentinel, type ClaimClient } from './helpers/redis';

class FakeClient {
  kv = new Map<string, string>();
  async set(k: string, v: string, _nx: 'NX') {
    if (this.kv.has(k)) return null;
    this.kv.set(k, v);
    return 'OK';
  }
  async get(k: string) {
    return this.kv.get(k) ?? null;
  }
  async dbsize() {
    return this.kv.size;
  }
  async unlink(...ks: string[]) {
    ks.forEach((k) => this.kv.delete(k));
    return ks.length;
  }
  async scan(_cursor: string, ..._rest: unknown[]) {
    return ['0', [...this.kv.keys()]] as [string, string[]];
  }
  asClient() {
    return this as unknown as ClaimClient;
  }
}

const NOW = 1_800_000_000_000;
const deps = (over: { pid?: number; alive?: boolean } = {}) => ({ now: () => NOW, pid: over.pid ?? 100, isAlive: () => over.alive ?? false });

describe('test redis claim (sentinel adoption)', () => {
  it('sentinel carries pid and timestamp and round-trips', () => {
    const v = newSentinelValue(NOW, 4242);
    expect(parseSentinel(v)).toEqual({ pid: 4242, at: NOW });
    expect(parseSentinel('sakko-itest:old-format')).toBeNull();
    expect(parseSentinel('other')).toBeNull();
    expect(parseSentinel(null)).toBeNull();
  });

  it('claims an empty db and writes a pid/timestamp sentinel', async () => {
    const c = new FakeClient();
    const owner = await claimTestDb(c.asClient(), 5, deps());
    expect(c.kv.get(SENTINEL)).toBe(owner);
    expect(parseSentinel(owner)).toEqual({ pid: 100, at: NOW });
  });

  it('refuses (and removes its own sentinel) when the db already holds keys', async () => {
    const c = new FakeClient();
    c.kv.set('someone:else', '1');
    await expect(claimTestDb(c.asClient(), 5, deps())).rejects.toThrow(/holds keys/);
    expect(c.kv.has(SENTINEL)).toBe(false);
    expect(c.kv.has('someone:else')).toBe(true);
  });

  it('adopts a leftover sentinel of a dead process when only app-prefixed keys exist', async () => {
    const c = new FakeClient();
    const old = newSentinelValue(NOW - 10_000, 555);
    c.kv.set(SENTINEL, old);
    for (const k of ['sess:a', 'user_sessions:u', 'rl:x', 'otp:y']) c.kv.set(k, '1');
    expect(await claimTestDb(c.asClient(), 5, deps({ alive: false }))).toBe(old);
  });

  it('REFUSES adoption when any key outside the app prefixes exists', async () => {
    const c = new FakeClient();
    c.kv.set(SENTINEL, newSentinelValue(NOW - 10_000, 555));
    c.kv.set('sess:a', '1');
    c.kv.set('bull:queue:1', '1');
    await expect(claimTestDb(c.asClient(), 5, deps())).rejects.toThrow(/outside the app prefixes/);
    expect(c.kv.get('bull:queue:1')).toBe('1'); // nothing was touched
  });

  it('refuses a sentinel whose owner is alive and younger than 1 h', async () => {
    const c = new FakeClient();
    c.kv.set(SENTINEL, newSentinelValue(NOW - 60_000, 555));
    await expect(claimTestDb(c.asClient(), 5, deps({ alive: true }))).rejects.toThrow(/live test process/);
  });

  it('adopts when the owner is alive but the sentinel is older than 1 h (pid reuse)', async () => {
    const c = new FakeClient();
    const old = newSentinelValue(NOW - SENTINEL_STALE_MS - 1, 555);
    c.kv.set(SENTINEL, old);
    expect(await claimTestDb(c.asClient(), 5, deps({ alive: true }))).toBe(old);
  });

  it('adopts a live sentinel when it is this very process', async () => {
    const c = new FakeClient();
    const mine = newSentinelValue(NOW - 1000, 100);
    c.kv.set(SENTINEL, mine);
    expect(await claimTestDb(c.asClient(), 5, deps({ pid: 100, alive: true }))).toBe(mine);
  });

  it('refuses foreign or legacy-format sentinels', async () => {
    for (const v of ['hello', 'sakko-itest:no-pid', 'x'.repeat(40)]) {
      const c = new FakeClient();
      c.kv.set(SENTINEL, v);
      await expect(claimTestDb(c.asClient(), 5, deps())).rejects.toThrow(/foreign sentinel/);
    }
  });
});
