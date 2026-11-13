import Redis from 'ioredis';

export function createRedis(url: string): Redis {
  const redis = new Redis(url, { maxRetriesPerRequest: 1, enableOfflineQueue: false });
  // Unhandled 'error' events would crash the process; health reports it and ioredis reconnects.
  redis.on('error', () => undefined);
  return redis;
}
