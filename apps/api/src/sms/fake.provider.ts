import type { SmsMessage, SmsProvider } from './sms.types';

/** Default when SMS_PROVIDER=fake: keeps messages in memory only (dev/test; never contacts anyone). */
export class FakeSmsProvider implements SmsProvider {
  readonly sent: SmsMessage[] = [];
  /** Test hook: number of upcoming sends that should fail. */
  failNext = 0;

  async send(msg: SmsMessage): Promise<{ providerMessageId?: string }> {
    if (this.failNext > 0) {
      this.failNext -= 1;
      throw new Error('fake provider failure');
    }
    this.sent.push(msg);
    return { providerMessageId: `fake-${this.sent.length}` };
  }
}
