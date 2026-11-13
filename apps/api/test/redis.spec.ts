import { createBullConnection, createRedis } from '../src/redis';

describe('createRedis', () => {
  it('does not throw when the client emits an error event', () => {
    const redis = createRedis('redis://localhost:1');
    try {
      expect(() => redis.emit('error', new Error('boom'))).not.toThrow();
    } finally {
      redis.disconnect();
    }
  });
});

describe('createBullConnection', () => {
  it('has no per-request retry cap', () => {
    const c = createBullConnection('redis://localhost:1');
    try {
      expect(c.options.maxRetriesPerRequest).toBeNull();
      expect(c.options.enableOfflineQueue).not.toBe(false);
    } finally {
      c.disconnect();
    }
  });
});
