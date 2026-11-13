import { Inject, Injectable } from '@nestjs/common';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import type { OtpPurpose, OtpSender } from '../auth/otp.service';
import { SmsService } from './sms.service';

@Injectable()
export class SmsOtpSender implements OtpSender {
  constructor(private readonly sms: SmsService, @Inject(ENV) private readonly env: Pick<Env, 'KAVENEGAR_OTP_TEMPLATE'>) {}
  send(mobile: string, code: string, _purpose: OtpPurpose): Promise<void> {
    return this.sms.sendOtp(mobile, code, this.env.KAVENEGAR_OTP_TEMPLATE);
  }
}
