import { Global, Inject, Injectable, Logger, Module } from '@nestjs/common';
import { Redis } from 'ioredis';
import { REDIS } from '../common/redis.module.js';
import { env } from '../config/env.js';

/** SMS gateway port. Swap MockSmsProvider for a Kavenegar implementation in production. */
export interface SmsProvider {
  sendOtp(mobile: string, code: string): Promise<void>;
  /** Plain informational message (e.g. a payment reminder). Kavenegar: `sms/send`. */
  sendText(mobile: string, text: string): Promise<void>;
}
export const SMS_PROVIDER = Symbol('SMS_PROVIDER');

@Injectable()
export class MockSmsProvider implements SmsProvider {
  private readonly log = new Logger('MockSms');
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  async sendOtp(mobile: string, code: string): Promise<void> {
    if (env().NODE_ENV === 'production') throw new Error('MockSmsProvider must not be used in production');
    this.log.log(`OTP for ${mobile}: ${code}`);
    await this.redis.set(`dev:last-otp:${mobile}`, code, 'EX', 300);
  }

  async sendText(mobile: string, text: string): Promise<void> {
    if (env().NODE_ENV === 'production') throw new Error('MockSmsProvider must not be used in production');
    this.log.log(`SMS to ${mobile}: ${text}`);
    await this.redis.set(`dev:last-sms:${mobile}`, text, 'EX', 3600);
  }
}

@Global()
@Module({
  providers: [{ provide: SMS_PROVIDER, useClass: MockSmsProvider }],
  exports: [SMS_PROVIDER],
})
export class SmsModule {}
