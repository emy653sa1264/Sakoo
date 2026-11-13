import type Redis from 'ioredis';
import { createRedis } from '../../src/redis';
import { requireEnv } from './env';

/** Redis db index reserved for throwaway integration data (flushed freely). */
export const TEST_REDIS_DB = 13;

/** REDIS_URL pointing at the throwaway db. */
export function testRedisUrl(): string {
  const u = new URL(requireEnv('REDIS_URL'));
  u.pathname = `/${TEST_REDIS_DB}`;
  return u.toString();
}

export async function connectTestRedis(): Promise<Redis> {
  const redis = createRedis(testRedisUrl());
  if (redis.status !== 'ready') await new Promise<void>((r) => redis.once('ready', () => r()));
  if (redis.options.db !== TEST_REDIS_DB) throw new Error('refusing to use a non-throwaway redis db');
  await redis.flushdb();
  return redis;
}

export async function dropTestRedis(redis: Redis): Promise<void> {
  try {
    if (redis.options.db === TEST_REDIS_DB) await redis.flushdb();
  } finally {
    redis.disconnect();
  }
}
