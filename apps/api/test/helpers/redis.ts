import { randomUUID } from 'node:crypto';
import type Redis from 'ioredis';
import { createRedis } from '../../src/redis';
import { repoEnvValue, requireEnv } from './env';

/**
 * Safe Redis access for integration specs. There is deliberately NO flush and NO `KEYS` here or anywhere
 * else in test/ or src/ (guarded by no-unsafe-db-drop.spec.ts); bulk deletes use SCAN + UNLINK only.
 *
 * Safety model:
 *  - the connection must point at the SAME host:port as the repo .env (never a shell/default port that
 *    may belong to another project);
 *  - each spec uses its own dedicated db index; before the first write we claim it with a sentinel
 *    `sakko:itest:owner` (SET NX). A db that already holds keys but has no sentinel is refused;
 *  - cleanTestKeys() refuses to run without our sentinel and only touches the app prefixes below.
 */
export const SENTINEL = 'sakko:itest:owner';
export const APP_PREFIXES = ['sess:', 'user_sessions:', 'rl:', 'otp:', 'lock:', 'sms:'] as const;
const SENTINEL_VALUE_PREFIX = 'sakko-itest:';

/** Dedicated db index per spec file. */
export const TEST_DBS = { adminUsers: 3, sessionStore: 11, auth: 12, otp: 13, otpScan: 14, rateLimiter: 10, helper: 9, login: 8, panel: 7, settings: 6, geo: 5, documents: 4, adminDocuments: 2, registration: 1, sms: 15 } as const;

/** A sentinel whose owning process is alive and younger than this is never adopted by another process. */
export const SENTINEL_STALE_MS = 3_600_000;

const owners = new WeakMap<Redis, string>();

/** REDIS_URL (from .env) pointing at the given db index. */
export function testRedisUrl(db: number): string {
  const u = new URL(requireEnv('REDIS_URL'));
  const repo = repoEnvValue('REDIS_URL');
  if (!repo) throw new Error('repo .env must define REDIS_URL');
  if (new URL(repo).host !== u.host) throw new Error('REDIS_URL host:port differs from the repo .env; refusing');
  u.pathname = `/${db}`;
  return u.toString();
}

export function newSentinelValue(now: number = Date.now(), pid: number = process.pid): string {
  return `${SENTINEL_VALUE_PREFIX}${randomUUID()}:${pid}:${now}`;
}

export function parseSentinel(value: string | null): { pid: number; at: number } | null {
  const m = /^sakko-itest:[0-9a-f-]{36}:(\d+):(\d+)$/.exec(value ?? '');
  return m ? { pid: Number(m[1]), at: Number(m[2]) } : null;
}

function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM'; // exists but not ours
  }
}

export interface ClaimDeps {
  now?: () => number;
  pid?: number;
  isAlive?: (pid: number) => boolean;
}

/** The subset of ioredis the claim needs (a fake in unit tests). */
export type ClaimClient = Pick<Redis, 'set' | 'get' | 'dbsize' | 'unlink' | 'scan'>;

/**
 * Claims the db for this run. Returns the owner value.
 *  - empty db: claim it (the sentinel must be the only key);
 *  - leftover sentinel of this project: adopt it ONLY if its owner pid is dead, or it is older than 1 h, or it is
 *    this very process, AND a full SCAN finds no key outside the app prefixes (a sentinel in a db that holds
 *    foreign data is refused: someone else's data, or a copied sentinel);
 *  - anything else is refused.
 */
export async function claimTestDb(redis: ClaimClient, db: number, deps: ClaimDeps = {}): Promise<string> {
  const now = (deps.now ?? Date.now)();
  const pid = deps.pid ?? process.pid;
  const alive = deps.isAlive ?? pidAlive;
  const owner = newSentinelValue(now, pid);
  const claimed = await redis.set(SENTINEL, owner, 'NX');
  if (claimed === 'OK') {
    // freshly claimed: only fine if the db was empty (the sentinel itself is the one key)
    if ((await redis.dbsize()) !== 1) {
      await redis.unlink(SENTINEL);
      throw new Error(`redis db ${db} holds keys but no test sentinel; refusing to use it`);
    }
    return owner;
  }
  const existing = await redis.get(SENTINEL);
  const parsed = parseSentinel(existing);
  if (!existing || !parsed) throw new Error(`redis db ${db} has a foreign sentinel; refusing`);
  if (parsed.pid !== pid && alive(parsed.pid) && now - parsed.at < SENTINEL_STALE_MS) {
    throw new Error(`redis db ${db} is in use by a live test process (pid ${parsed.pid}); refusing`);
  }
  const foreign = (await scanKeys(redis, '*')).filter((k) => !APP_PREFIXES.some((p) => k.startsWith(p)));
  if (foreign.length > 0) throw new Error(`redis db ${db} holds ${foreign.length} key(s) outside the app prefixes; refusing to adopt it`);
  return existing;
}

export async function connectTestRedis(db: number): Promise<Redis> {
  if (!Number.isInteger(db) || db < 1 || db > 15) throw new Error('test redis db must be 1..15');
  const redis = createRedis(testRedisUrl(db));
  if (redis.status !== 'ready') await new Promise<void>((r) => redis.once('ready', () => r()));
  try {
    if (redis.options.db !== db) throw new Error('unexpected redis db');
    owners.set(redis, await claimTestDb(redis, db));
  } catch (e) {
    redis.disconnect();
    throw e;
  }
  return redis;
}

async function assertOwned(redis: Redis): Promise<void> {
  const owner = owners.get(redis);
  if (!owner || (await redis.get(SENTINEL)) !== owner) throw new Error('refusing to touch a redis db this run does not own');
}

/** Read-only listing via SCAN (never KEYS). The sentinel is excluded. */
export async function scanKeys(redis: Pick<Redis, 'scan'>, pattern: string): Promise<string[]> {
  const found: string[] = [];
  let cursor = '0';
  do {
    const [next, batch] = await redis.scan(cursor, 'MATCH', pattern, 'COUNT', 500);
    cursor = next;
    found.push(...batch);
  } while (cursor !== '0');
  return [...new Set(found)].filter((k) => k !== SENTINEL);
}

/** SCAN + UNLINK, only for the known app prefixes, only in a db whose sentinel is ours. */
export async function cleanTestKeys(redis: Redis, patterns: readonly string[] = APP_PREFIXES.map((p) => `${p}*`)): Promise<void> {
  await assertOwned(redis);
  for (const pattern of patterns) {
    if (!APP_PREFIXES.some((p) => pattern.startsWith(p))) throw new Error(`pattern outside the app prefixes: ${pattern}`);
    const keys = await scanKeys(redis, pattern);
    if (keys.length) await redis.unlink(...keys);
  }
}

/** Cleans our keys, releases the sentinel and disconnects. */
export async function dropTestRedis(redis: Redis): Promise<void> {
  try {
    await cleanTestKeys(redis);
    await redis.unlink(SENTINEL);
  } finally {
    redis.disconnect();
  }
}
