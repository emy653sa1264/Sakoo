import { Global, Module } from '@nestjs/common';
import { Redis } from 'ioredis';
import { REDIS } from '../common/redis.module.js';
import { env } from '../config/env.js';
import { MockSmsProvider, SMS_PROVIDER, type SmsProvider } from './sms.provider.js';
import { KavenegarSmsProvider } from './kavenegar.provider.js';
import { SmsQueue } from './sms.queue.js';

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
    SmsQueue,
  ],
  exports: [SMS_PROVIDER, SmsQueue],
})
export class SmsModule {}
