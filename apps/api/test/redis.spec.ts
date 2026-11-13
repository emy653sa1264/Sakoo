import { createRedis } from '../src/redis';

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
