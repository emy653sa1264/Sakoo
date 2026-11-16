import { Global, Inject, Injectable, Logger, Module } from '@nestjs/common';
import { Redis } from 'ioredis';
import { REDIS } from '../common/redis.module.js';
import { env } from '../config/env.js';
import { KavenegarSmsProvider } from './kavenegar.provider.js';

/** SMS gateway port. SMS_DRIVER picks MockSmsProvider or KavenegarSmsProvider. */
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
  providers: [
    {
      provide: SMS_PROVIDER,
      inject: [REDIS],
      useFactory: (redis: Redis): SmsProvider => {
        const e = env();
        return e.SMS_DRIVER === 'kavenegar'
          ? new KavenegarSmsProvider({
              apiKey: e.KAVENEGAR_API_KEY!,
              otpTemplate: e.KAVENEGAR_OTP_TEMPLATE!,
              sender: e.KAVENEGAR_SENDER,
              baseUrl: e.KAVENEGAR_BASE_URL,
            })
          : new MockSmsProvider(redis);
      },
    },
  ],
  exports: [SMS_PROVIDER],
})
export class SmsModule {}
