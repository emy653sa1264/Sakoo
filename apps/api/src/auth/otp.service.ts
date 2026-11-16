import { Inject, Injectable, Logger } from '@nestjs/common';
import { randomInt, timingSafeEqual } from 'node:crypto';
import { Redis } from 'ioredis';
import { REDIS } from '../common/redis.module.js';
import { SMS_PROVIDER, SmsProvider, SmsRecipientError } from '../sms/sms.provider.js';
import { AppException } from '../common/errors.js';

export type OtpPurpose = 'signup' | 'login';

export const OTP_TTL_SECONDS = 120;
export const OTP_COOLDOWN_SECONDS = 60;
export const OTP_MAX_PER_HOUR = 5;
export const OTP_MAX_ATTEMPTS = 5;
/** Set after a definite SMS failure, cleared by the next success; while set, undeliverable requests answer 502 too. */
const SMS_DOWN_KEY = 'sms:down';
const SMS_DOWN_SECONDS = 300;
/** Timeouts in a row (within SMS_DOWN_SECONDS) that count as an outage: an unreachable gateway only ever times out. */
const SMS_TIMEOUTS_KEY = 'sms:timeouts';
const SMS_TIMEOUTS_FOR_OUTAGE = 3;
/** Numbers with a gateway-level failure in the last SMS_DOWN_SECONDS; this many distinct ones make an outage. */
const SMS_FAILURES_KEY = 'sms:failures';
const SMS_FAILURES_FOR_OUTAGE = 2;

const isTimeout = (e: unknown) => ['TimeoutError', 'AbortError'].includes((e as { name?: string } | null)?.name ?? '');

@Injectable()
export class OtpService {
  private readonly log = new Logger('Otp');
  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(SMS_PROVIDER) private readonly sms: SmsProvider,
  ) {}

  /**
   * Generates and sends a code. `deliver: false` (a login request for a number with no account) applies the same
   * cooldown, hourly cap and outage answer but sends nothing. Login delivery is asynchronous (see below); signup
   * waits for the gateway so it can answer 502 at once.
   */
  async send(mobile: string, purpose: OtpPurpose, opts: { deliver?: boolean } = {}): Promise<void> {
    const cooldown = await this.redis.set(`otp:cd:${mobile}`, '1', 'EX', OTP_COOLDOWN_SECONDS, 'NX');
    if (cooldown !== 'OK') {
      throw new AppException('OTP_COOLDOWN', 'برای ارسال دوباره کد، یک دقیقه صبر کنید.', 429);
    }
    const hourKey = `otp:hr:${mobile}`;
    // One MULTI: the counter can never exist without a TTL (EXPIRE NX also heals a counter orphaned earlier).
    const [[, count]] = (await this.redis.multi().incr(hourKey).expire(hourKey, 3600, 'NX').exec()) as [[null, number], unknown];
    if (count > OTP_MAX_PER_HOUR) {
      throw new AppException('OTP_RATE_LIMIT', 'تعداد درخواست کد بیش از حد مجاز است. بعداً تلاش کنید.', 429);
    }
    // Login answers the same way for every number: the outage check comes first, and delivery runs in the
    // background, so neither the status nor the response time shows whether the number has an account.
    if (purpose === 'login' && (await this.redis.exists(SMS_DOWN_KEY))) throw await this.liftAndFail(mobile);
    if (opts.deliver === false) return;
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await this.redis
      .multi()
      .set(`otp:${purpose}:${mobile}`, code, 'EX', OTP_TTL_SECONDS)
      .del(`otp:att:${purpose}:${mobile}`)
      .exec();
    if (purpose === 'login') {
      void this.deliver(mobile, purpose, code).catch(() => undefined); // failures are recorded by deliver()
      return;
    }
    await this.deliver(mobile, purpose, code);
  }

  /** Sends the code. A timeout counts as sent; a definite failure drops the code, flags the outage and throws 502. */
  private async deliver(mobile: string, purpose: OtpPurpose, code: string): Promise<void> {
    try {
      await this.sms.sendOtp(mobile, code);
      await this.redis.del(SMS_DOWN_KEY, SMS_TIMEOUTS_KEY, SMS_FAILURES_KEY);
    } catch (e) {
      const masked = `${mobile.slice(0, 4)}***`;
      if (isTimeout(e)) {
        // The gateway may have accepted the SMS before the timeout: keep the code and the cooldown, as if it went out.
        const [[, timeouts]] = (await this.redis.multi().incr(SMS_TIMEOUTS_KEY).expire(SMS_TIMEOUTS_KEY, SMS_DOWN_SECONDS).exec()) as [[null, number], unknown];
        if (timeouts >= SMS_TIMEOUTS_FOR_OUTAGE) {
          await this.redis.set(SMS_DOWN_KEY, '1', 'EX', SMS_DOWN_SECONDS);
          this.log.error(`OTP SMS to ${masked} timed out (${timeouts} in a row): the SMS gateway looks unreachable`);
        } else {
          this.log.warn(`OTP SMS to ${masked} timed out; treating it as sent`);
        }
        return;
      }
      // A definite failure: the user never received this code, so drop it; the hourly counter stays.
      await this.redis.del(`otp:${purpose}:${mobile}`);
      if (e instanceof SmsRecipientError) {
        // About this number only: never an outage for everyone else.
        this.log.warn(`OTP SMS to ${masked} refused for this recipient: ${e.message}`);
        if (purpose === 'login') return; // background: keep the cooldown, like an unknown number
        await this.redis.del(`otp:cd:${mobile}`);
        throw new AppException('SMS_RECIPIENT_REJECTED', 'ارسال پیامک به این شماره ممکن نشد. شماره را بررسی کنید.', 422);
      }
      this.log.error(`OTP SMS to ${masked} failed: ${String(e)}`);
      // One gateway-level failure could still be about that number; failures for distinct numbers are an outage.
      const [, , [, failing]] = (await this.redis
        .multi()
        .sadd(SMS_FAILURES_KEY, mobile)
        .expire(SMS_FAILURES_KEY, SMS_DOWN_SECONDS)
        .scard(SMS_FAILURES_KEY)
        .exec()) as [unknown, unknown, [null, number]];
      if (failing >= SMS_FAILURES_FOR_OUTAGE) await this.redis.set(SMS_DOWN_KEY, '1', 'EX', SMS_DOWN_SECONDS);
      // Login delivery runs in the background: keep the cooldown, so a known number answers a retry exactly like an
      // unknown one (429 now, then 502 while the outage lasts). Signup tells the user at once and lets them retry.
      if (purpose === 'login') return;
      throw await this.liftAndFail(mobile);
    }
  }

  /** Lifts the cooldown (nothing was sent) and returns the outage error. */
  private async liftAndFail(mobile: string): Promise<AppException> {
    await this.redis.del(`otp:cd:${mobile}`);
    return new AppException('SMS_UNAVAILABLE', 'ارسال پیامک ممکن نشد. چند دقیقهٔ دیگر دوباره تلاش کنید.', 502);
  }

  /** Burns the code on success. Throws OTP_INVALID / OTP_LOCKED / OTP_EXPIRED. */
  async verify(mobile: string, purpose: OtpPurpose, code: string): Promise<void> {
    const key = `otp:${purpose}:${mobile}`;
    const attKey = `otp:att:${purpose}:${mobile}`;
    // Count the attempt atomically *before* comparing, so parallel guesses cannot exceed the limit.
    const [[, attempts]] = (await this.redis.multi().incr(attKey).expire(attKey, OTP_TTL_SECONDS, 'NX').exec()) as [[null, number], unknown];
    if (attempts > OTP_MAX_ATTEMPTS) {
      throw new AppException('OTP_LOCKED', 'تعداد تلاش‌ها بیش از حد بود. کد جدید بگیرید.', 429);
    }
    const stored = await this.redis.get(key);
    if (!stored) throw new AppException('OTP_EXPIRED', 'کد منقضی شده است. کد جدید بگیرید.', 400);
    const a = Buffer.from(stored);
    const b = Buffer.from(code);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new AppException('OTP_INVALID', 'کد واردشده درست نیست.', 400);
    }
    await this.redis.del(key, attKey);
  }
}
