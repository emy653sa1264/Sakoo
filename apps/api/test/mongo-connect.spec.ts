import { EventEmitter } from 'node:events';
import type { Connection } from 'mongoose';
import { retryInitialConnect } from '../src/mongo-connect';

function fake(first: 'reject' | 'resolve', later: 'reject' | 'resolve' = 'resolve') {
  const conn = new EventEmitter() as EventEmitter & { asPromise: jest.Mock; openUri: jest.Mock };
  conn.asPromise = jest.fn(() => (first === 'reject' ? Promise.reject(new Error('down')) : Promise.resolve(conn)));
  conn.openUri = jest.fn(() => (later === 'reject' ? Promise.reject(new Error('down')) : Promise.resolve(conn)));
  retryInitialConnect(conn as unknown as Connection, 'mongodb://x', {});
  return conn;
}

describe('retryInitialConnect', () => {
  const unhandled: unknown[] = [];
  const onUnhandled = (e: unknown) => unhandled.push(e);
  beforeEach(() => {
    unhandled.length = 0;
    process.on('unhandledRejection', onUnhandled);
    jest.useFakeTimers({ doNotFake: ['setImmediate'] });
  });
  afterEach(() => {
    process.off('unhandledRejection', onUnhandled);
    jest.useRealTimers();
  });
  const flush = () => new Promise((r) => setImmediate(r));

  it('retries via openUri after 3s when the first attempt rejects', async () => {
    const c = fake('reject');
    await flush();
    expect(c.openUri).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(3000);
    expect(c.openUri).toHaveBeenCalledTimes(1);
  });

  it('keeps retrying while attempts fail', async () => {
    const c = fake('reject', 'reject');
    await jest.advanceTimersByTimeAsync(9000);
    expect(c.openUri.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('does not retry after a successful connect', async () => {
    const c = fake('resolve');
    await jest.advanceTimersByTimeAsync(10000);
    expect(c.openUri).not.toHaveBeenCalled();
  });

  it('stops retrying once the connection emits close', async () => {
    const c = fake('reject', 'reject');
    await jest.advanceTimersByTimeAsync(3000);
    const calls = c.openUri.mock.calls.length;
    c.emit('close');
    await jest.advanceTimersByTimeAsync(20000);
    expect(c.openUri.mock.calls.length).toBe(calls);
  });

  it('produces no unhandled rejection', async () => {
    fake('reject', 'reject');
    await jest.advanceTimersByTimeAsync(7000);
    await flush();
    expect(unhandled).toEqual([]);
  });
});
