import { safe } from '../src/health/health.service';

describe('safe()', () => {
  afterEach(() => jest.useRealTimers());

  it('returns true when the probe resolves', async () => {
    await expect(safe(async () => 'pong')).resolves.toBe(true);
  });

  it('returns false when the probe rejects', async () => {
    await expect(safe(() => Promise.reject(new Error('x')))).resolves.toBe(false);
  });

  it('returns false when the probe throws synchronously', async () => {
    await expect(safe(() => { throw new Error('x'); })).resolves.toBe(false);
  });

  it('returns false after the timeout when the probe never resolves', async () => {
    jest.useFakeTimers();
    const p = safe(() => new Promise(() => undefined));
    await jest.advanceTimersByTimeAsync(2000);
    await expect(p).resolves.toBe(false);
  });
});
