import { Injectable, Logger } from '@nestjs/common';
import type { AccountEvents } from '../documents/account-events';
import { UsersService } from '../users/users.service';
import { SmsService } from './sms.service';

/** SMS-01 submitted, SMS-03 approved, SMS-04 rejected. Never throws into the caller. */
@Injectable()
export class SmsAccountEvents implements AccountEvents {
  private readonly logger = new Logger('SmsAccountEvents');
  constructor(private readonly sms: SmsService, private readonly users: UsersService) {}

  registrationSubmitted(userId: string): Promise<void> {
    return this.notify('SMS-01', userId, {});
  }
  accountApproved(userId: string): Promise<void> {
    return this.notify('SMS-03', userId, {});
  }
  accountRejected(userId: string, reason: string): Promise<void> {
    return this.notify('SMS-04', userId, { reason });
  }

  private async notify(code: 'SMS-01' | 'SMS-03' | 'SMS-04', userId: string, params: Record<string, string>): Promise<void> {
    try {
      const target = await this.users.getSmsPreference(userId);
      if (!target) return;
      await this.sms.send(code, target.mobile, params, { userId });
    } catch (err) {
      this.logger.error(`${code} not queued: ${err instanceof Error ? err.name : 'error'}`);
    }
  }
}
