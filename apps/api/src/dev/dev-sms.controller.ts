import { Controller, Get, HttpException, Inject, Query } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Public } from '../auth/decorators/public.decorator';
import { FakeSmsProvider } from '../sms/fake.provider';
import { SMS_PROVIDER, type SmsProvider } from '../sms/sms.types';

/** Dev-only (see DevModule): exposes the last fake-provider SMS so the end-to-end smoke script can read the OTP. Not in OpenAPI. */
@ApiExcludeController()
@Controller('dev')
export class DevSmsController {
  constructor(@Inject(SMS_PROVIDER) private readonly provider: SmsProvider) {}

  @Public()
  @Get('last-sms')
  lastSms(@Query('mobile') mobile?: string): { to: string; templateCode: string; token?: string; text: string } {
    if (typeof mobile !== 'string' || !/^\d{11}$/.test(mobile)) throw new HttpException('mobile required', 400);
    if (!(this.provider instanceof FakeSmsProvider)) throw new HttpException('Not Found', 404);
    const m = [...this.provider.sent].reverse().find((s) => s.to === mobile);
    if (!m) throw new HttpException('Not Found', 404);
    return { to: m.to, templateCode: m.templateCode, text: m.text, ...(m.token ? { token: m.token } : {}) };
  }
}
