import { SmsRecipientError, type SmsProvider } from './sms.provider.js';

export interface KavenegarConfig {
  apiKey: string;
  /** Verify/lookup template name registered in the Kavenegar panel; its %token% is the OTP code. */
  otpTemplate: string;
  /** Dedicated sender line for plain messages; Kavenegar's default line is used when omitted. */
  sender?: string;
  /** https://api.kavenegar.com */
  baseUrl: string;
}

const TIMEOUT_MS = 10_000;
/** Kavenegar statuses about the recipient, not the gateway: 411 = invalid receptor. */
const RECIPIENT_STATUSES = new Set([411]);

/** Real Kavenegar adapter (https://kavenegar.com/rest.html). The API key is part of the URL, so it never appears in errors. */
export class KavenegarSmsProvider implements SmsProvider {
  constructor(
    private readonly cfg: KavenegarConfig,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  private async call(method: string, params: Record<string, string>): Promise<void> {
    const res = await this.fetchImpl(`${this.cfg.baseUrl}/v1/${encodeURIComponent(this.cfg.apiKey)}/${method}.json`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(params).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    let status = res.status;
    let message = '';
    try {
      const body = (await res.json()) as { return?: { status?: number; message?: string } };
      status = body.return?.status ?? status;
      message = body.return?.message ?? '';
    } catch {
      /* non-JSON body: keep the HTTP status */
    }
    if (!res.ok || status !== 200) {
      const msg = `Kavenegar ${method} failed: status ${status} ${message}`.trim();
      throw RECIPIENT_STATUSES.has(status) ? new SmsRecipientError(msg) : new Error(msg);
    }
  }

  sendOtp(mobile: string, code: string): Promise<void> {
    return this.call('verify/lookup', { receptor: mobile, token: code, template: this.cfg.otpTemplate });
  }

  sendText(mobile: string, text: string): Promise<void> {
    return this.call('sms/send', { receptor: mobile, message: text, ...(this.cfg.sender ? { sender: this.cfg.sender } : {}) });
  }
}
