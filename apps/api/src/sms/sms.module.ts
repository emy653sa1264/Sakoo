import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { OTP_SENDER } from '../auth/otp.service';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { ACCOUNT_EVENTS } from '../documents/account-events';
import { SettingsModule } from '../settings/settings.module';
import { UsersModule } from '../users/users.module';
import { FakeSmsProvider } from './fake.provider';
import { KavenegarProvider } from './kavenegar.provider';
import { SmsAccountEvents } from './sms-account-events';
import { SmsLog, SmsLogSchema } from './sms-log.schema';
import { SmsOtpSender } from './sms-otp-sender';
import { SmsService } from './sms.service';
import { SMS_PROVIDER } from './sms.types';

@Module({
  imports: [MongooseModule.forFeature([{ name: SmsLog.name, schema: SmsLogSchema }]), SettingsModule, UsersModule],
  providers: [
    {
      provide: SMS_PROVIDER,
      inject: [ENV],
      useFactory: (env: Env) => (env.SMS_PROVIDER === 'kavenegar' ? new KavenegarProvider(env.KAVENEGAR_API_KEY) : new FakeSmsProvider()),
    },
    SmsService,
    SmsAccountEvents,
    SmsOtpSender,
    { provide: OTP_SENDER, useExisting: SmsOtpSender },
    { provide: ACCOUNT_EVENTS, useExisting: SmsAccountEvents },
  ],
  exports: [SmsService, OTP_SENDER, ACCOUNT_EVENTS, SMS_PROVIDER],
})
export class SmsModule {}
