import { createHmac, randomInt } from 'node:crypto';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import type Redis from 'ioredis';
import { AppError } from '../common/errors';
import { ipBucket } from '../common/ip';
import { isValidIranMobile, normalizeDigits } from '../common/input-rules';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { RateLimiter, RateLimiterUnavailableError } from '../redis/rate-limiter';
import { logRedisFailure } from '../redis/redis-errors';
import { REDIS } from '../redis/redis.token';

export type OtpPurpose = 'registration' | 'login';

/** Delivers the plaintext code; the only place the code may go. Task 16 binds the real SMS provider. */
export interface OtpSender {
  send(mobile: string, code: string, purpose: OtpPurpose): Promise<void>;
}
export const OTP_SENDER = Symbol('OTP_SENDER');
export const NoopOtpSender: OtpSender = { send: async () => undefined };

export interface OtpOptions {
  now?: () => number; // epoch ms
  ttlSeconds?: number;
  cooldownSeconds?: number;
}
export const OTP_OPTIONS = Symbol('OTP_OPTIONS');

/** The single source of the OTP numbers; the admin settings screen displays these read-only (settings `otp.limits`). */
export const OTP_LIMITS = {
  codeLength: 6,
  ttlSeconds: 120,
  resendCooldownSeconds: 60,
  maxRequestsPerDay: 5,
  maxAttemptsPerCode: 5,
  ipRequestsPerHour: 20,
  ipVerifyPerHour: 60, // verify attempts per IP bucket per hour, on top of the per-mobile budgets
  failedVerifiesPerIpMobilePer24h: 10,
} as const;

const DEFAULT_TTL_SECONDS = OTP_LIMITS.ttlSeconds;
const DEFAULT_COOLDOWN_SECONDS = OTP_LIMITS.resendCooldownSeconds;
const MAX_ATTEMPTS = OTP_LIMITS.maxAttemptsPerCode;
const DAILY_LIMIT = OTP_LIMITS.maxRequestsPerDay;
const DAY_SECONDS = 86_400;
const IP_LIMIT = OTP_LIMITS.ipRequestsPerHour;
const VERIFY_IP_LIMIT = OTP_LIMITS.ipVerifyPerHour;
const HOUR_SECONDS = 3_600;
const FAIL_LIMIT = OTP_LIMITS.failedVerifiesPerIpMobilePer24h;
const FAIL_WINDOW_SECONDS = 86_400;
const PURPOSES: readonly string[] = ['login', 'registration'];

/**
 * KEYS: [record, cooldown]; ARGV: [nowMs, hmac, ttlMs, cooldownMs]. Returns {1,0} stored, or {0,retryAfterSeconds}.
 * Cooldown check + store are one atomic step so concurrent requests cannot both pass.
 * Expiry is judged by the supplied clock (`exp` field); PEXPIRE is the storage backstop.
 */
export const REQUEST_SCRIPT = `
local now = tonumber(ARGV[1])
local untilMs = tonumber(redis.call('GET', KEYS[2]))
if untilMs and untilMs > now then
  return {0, math.ceil((untilMs - now) / 1000)}
end
local ttl = tonumber(ARGV[3])
redis.call('DEL', KEYS[1])
redis.call('HSET', KEYS[1], 'h', ARGV[2], 'a', 0, 'exp', now + ttl)
redis.call('PEXPIRE', KEYS[1], ttl)
redis.call('SET', KEYS[2], now + tonumber(ARGV[4]), 'PX', ARGV[4])
return {1, 0}
`;

/**
 * KEYS: [record, failCounter]; ARGV: [nowMs, submittedHmac, maxAttempts, failLimit, failWindowSeconds].
 * Returns {1,0} success (record deleted), {0,0} wrong/expired/absent, {2,secondsLeft} code locked,
 * {3,secondsLeft} the mobile's cumulative failure budget is spent (checked first, so even the right code is refused).
 * Check, attempt increment, failure count and delete happen in this single script, so concurrent correct
 * verifies yield exactly one success and concurrent wrong ones cannot overshoot the budgets. A success
 * neither counts as a failure nor resets the counter. The HMAC strings (fixed 64 hex chars) are compared
 * with an XOR-accumulate loop that never exits early (constant time for equal lengths).
 */
export const VERIFY_SCRIPT = `
local fails = tonumber(redis.call('GET', KEYS[2]) or '0')
if fails >= tonumber(ARGV[4]) then
  local ttl = redis.call('TTL', KEYS[2])
  if ttl < 0 then ttl = tonumber(ARGV[5]) end
  return {3, ttl}
end
local function bad()
  local c = redis.call('INCR', KEYS[2])
  if c == 1 or redis.call('TTL', KEYS[2]) < 0 then redis.call('EXPIRE', KEYS[2], ARGV[5]) end
  return {0, 0}
end
local r = redis.call('HMGET', KEYS[1], 'h', 'a', 'exp')
if not r[1] then return bad() end
local now = tonumber(ARGV[1])
local exp = tonumber(r[3])
if now >= exp then
  redis.call('DEL', KEYS[1])
  return bad()
end
local attempts = tonumber(r[2])
local maxAttempts = tonumber(ARGV[3])
if attempts >= maxAttempts then
  return {2, math.ceil((exp - now) / 1000)}
end
local a, b = r[1], ARGV[2]
local diff = #a - #b
if diff < 0 then diff = -diff end
local n = #a
if #b < n then n = #b end
for i = 1, n do
  diff = bit.bor(diff, bit.bxor(string.byte(a, i), string.byte(b, i)))
end
if diff == 0 then
  redis.call('DEL', KEYS[1])
  return {1, 0}
end
redis.call('HINCRBY', KEYS[1], 'a', 1)
return bad()
`;

const logger = new Logger('OtpService');

/** Redis failures fail closed. Logs only the error class name (messages can embed URLs/credentials). */
function unavailable(err: unknown): RateLimiterUnavailableError {
  logRedisFailure(logger, err);
  return new RateLimiterUnavailableError();
}

@Injectable()
export class OtpService {
  private readonly hmacKey: Buffer;
  private readonly now: () => number;
  private readonly ttlSeconds: number;
  private readonly cooldownSeconds: number;

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    private readonly limiter: RateLimiter,
    @Inject(ENV) env: Pick<Env, 'JWT_ACCESS_SECRET'>,
    @Inject(OTP_SENDER) private readonly sender: OtpSender,
    @Optional() @Inject(OTP_OPTIONS) options?: OtpOptions,
  ) {
    // Domain-separated key: the access-token secret itself never keys the OTP HMAC directly.
    this.hmacKey = createHmac('sha256', env.JWT_ACCESS_SECRET).update('sakko-otp-v1').digest();
    this.now = options?.now ?? Date.now;
    this.ttlSeconds = options?.ttlSeconds ?? DEFAULT_TTL_SECONDS;
    this.cooldownSeconds = options?.cooldownSeconds ?? DEFAULT_COOLDOWN_SECONDS;
  }

  async request(
    mobileRaw: string,
    purpose: OtpPurpose,
    ctx: { ip?: string; deliver?: boolean; onSendError?: (err: unknown) => void },
  ): Promise<{ expiresInSeconds: number; resendAfterSeconds: number }> {
    this.assertPurpose(purpose);
    const mobile = this.normalizeMobile(mobileRaw);
    if (!mobile) throw new AppError('VALIDATION_FAILED', 400);

    // Cheap read-only cooldown check first so too-soon requests burn neither the IP nor the daily quota.
    const now = this.now();
    let untilRaw: string | null;
    try {
      untilRaw = await this.redis.get(this.cooldownKey(purpose, mobile));
    } catch (err) {
      throw unavailable(err);
    }
    const until = untilRaw === null ? NaN : Number(untilRaw);
    if (until > now) throw this.tooSoon(until - now);

    // A missing/unparseable ip shares one 'unknown' bucket: the limit is never skipped.
    const ipHit = await this.limiter.hit(`otp:ip:${ipBucket(ctx?.ip)}`, IP_LIMIT, HOUR_SECONDS);
    if (!ipHit.allowed) throw new AppError('OTP_IP_LIMIT', 429, { retryAfterSeconds: ipHit.retryAfterSeconds });

    const day = await this.limiter.hit(`otp:day:${mobile}`, DAILY_LIMIT, DAY_SECONDS);
    if (!day.allowed) throw new AppError('OTP_DAILY_LIMIT', 429, { retryAfterSeconds: day.retryAfterSeconds });

    const code = String(randomInt(0, 10 ** OTP_LIMITS.codeLength)).padStart(OTP_LIMITS.codeLength, '0');
    const recordKey = this.recordKey(purpose, mobile);
    const cooldownKey = this.cooldownKey(purpose, mobile);
    let stored: [number, number];
    try {
      stored = (await this.redis.eval(
        REQUEST_SCRIPT,
        2,
        recordKey,
        cooldownKey,
        String(now),
        this.mac(purpose, mobile, code),
        String(this.ttlSeconds * 1000),
        String(this.cooldownSeconds * 1000),
      )) as [number, number];
    } catch (err) {
      throw unavailable(err);
    }
    if (stored[0] !== 1) throw this.tooSoon(stored[1] * 1000);

    // deliver:false (unknown or ineligible mobile): everything above ran identically, the code is stored but nobody
    // can know it and no SMS leaves. Callers use it to keep the public response indistinguishable.
    if (ctx?.deliver === false) return { expiresInSeconds: this.ttlSeconds, resendAfterSeconds: this.cooldownSeconds };

    try {
      await this.sender.send(mobile, code, purpose);
    } catch (err) {
      if (ctx?.onSendError) {
        // Caller opted to hide delivery failures (public login route): state stays exactly as for an unknown mobile.
        ctx.onSendError(err);
        return { expiresInSeconds: this.ttlSeconds, resendAfterSeconds: this.cooldownSeconds };
      }
      // Undelivered code must not occupy the cooldown or remain verifiable.
      try {
        await this.redis.del(recordKey, cooldownKey);
      } catch {
        // best effort; the record expires on its own
      }
      throw err;
    }
    return { expiresInSeconds: this.ttlSeconds, resendAfterSeconds: this.cooldownSeconds };
  }

  /**
   * Failure budget is per (ip bucket, mobile): 10 failed verifies / 24 h, then OTP_LOCKED for THAT address only.
   * There is deliberately NO global per-mobile lock (it would let anyone lock a victim out). The global bound on
   * guessing one mobile is the daily request limit (5 codes) x attempts per code (5) = 25 guesses/day.
   * request() is never blocked by any failure budget. Keys are bounded: only valid mobiles reach the script and
   * the ip is bucketed, with the per-IP verify limit (60/h) capping how many keys one address can mint.
   *
   * true only for a correct, unexpired, unlocked code (consumed atomically). Wrong, expired or
   * never-requested codes are indistinguishable (false). A locked code throws OTP_LOCKED.
   */
  async verify(mobileRaw: string, purpose: OtpPurpose, codeRaw: string, ctx: { ip?: string } = {}): Promise<boolean> {
    this.assertPurpose(purpose);
    // Per-IP budget first (every verify counts, valid mobile or not): one address cannot spray guesses over many
    // mobiles. A missing/unparseable ip shares the 'unknown' bucket, so the limit is never skipped.
    const ipHit = await this.limiter.hit(`otp:vip:${ipBucket(ctx?.ip)}`, VERIFY_IP_LIMIT, HOUR_SECONDS);
    if (!ipHit.allowed) throw new AppError('OTP_IP_LIMIT', 429, { retryAfterSeconds: ipHit.retryAfterSeconds });
    const mobile = this.normalizeMobile(mobileRaw);
    if (!mobile) return false;
    // Malformed codes still go through the script (they can never match) so they spend the failure budget too.
    const code = typeof codeRaw === 'string' ? normalizeDigits(codeRaw).slice(0, 32) : '';
    let res: [number, number];
    try {
      res = (await this.redis.eval(
        VERIFY_SCRIPT,
        2,
        this.recordKey(purpose, mobile),
        `otp:fail:${ipBucket(ctx?.ip)}:${mobile}`,
        String(this.now()),
        this.mac(purpose, mobile, code),
        String(MAX_ATTEMPTS),
        String(FAIL_LIMIT),
        String(FAIL_WINDOW_SECONDS),
      )) as [number, number];
    } catch (err) {
      throw unavailable(err);
    }
    if (res[0] === 3) throw new AppError('OTP_LOCKED', 429, { retryAfterSeconds: Math.max(1, res[1]) });
    if (res[0] === 2) throw new AppError('OTP_LOCKED', 429, { retryAfterSeconds: Math.max(1, res[1]) });
    return res[0] === 1;
  }

  private assertPurpose(purpose: unknown): asserts purpose is OtpPurpose {
    if (typeof purpose !== 'string' || !PURPOSES.includes(purpose)) throw new AppError('VALIDATION_FAILED', 400);
  }

  private normalizeMobile(raw: string): string | null {
    if (typeof raw !== 'string' || !isValidIranMobile(raw)) return null;
    return normalizeDigits(raw);
  }

  private tooSoon(remainingMs: number): AppError {
    return new AppError('OTP_TOO_SOON', 429, { retryAfterSeconds: Math.max(1, Math.ceil(remainingMs / 1000)) });
  }

  private mac(purpose: OtpPurpose, mobile: string, code: string): string {
    return createHmac('sha256', this.hmacKey).update(`${purpose}:${mobile}:${code}`).digest('hex');
  }

  private recordKey(purpose: OtpPurpose, mobile: string): string {
    return `otp:rec:${purpose}:${mobile}`;
  }

  private cooldownKey(purpose: OtpPurpose, mobile: string): string {
    return `otp:cd:${purpose}:${mobile}`;
  }
}
