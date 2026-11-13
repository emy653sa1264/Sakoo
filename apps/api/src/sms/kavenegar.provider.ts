import type { SmsMessage, SmsProvider } from './sms.types';

const BASE = 'https://api.kavenegar.com/v1';

/** Thrown errors carry only a generic reason: the API key lives in the URL and must never reach logs or the DB. */
export class SmsProviderError extends Error {
  constructor(reason: string) {
    super(`sms provider: ${reason}`);
    this.name = 'SmsProviderError';
  }
}

export class KavenegarProvider implements SmsProvider {
  constructor(private readonly apiKey: string, private readonly fetchFn: typeof fetch = fetch) {}

  async send(msg: SmsMessage): Promise<{ providerMessageId?: string }> {
    const params = new URLSearchParams({ receptor: msg.to });
    let path: string;
    if (msg.token !== undefined) {
      path = 'verify/lookup.json';
      params.set('token', msg.token);
      params.set('template', msg.templateCode);
    } else {
      path = 'sms/send.json';
      params.set('message', msg.text);
    }
    let res: Response;
    try {
      res = await this.fetchFn(`${BASE}/${encodeURIComponent(this.apiKey)}/${path}?${params.toString()}`, { method: 'GET', signal: AbortSignal.timeout(10_000) });
    } catch {
      throw new SmsProviderError('network');
    }
    if (!res.ok) throw new SmsProviderError(`http ${res.status}`);
    let body: { return?: { status?: number }; entries?: { messageid?: number | string }[] };
    try {
      body = (await res.json()) as typeof body;
    } catch {
      throw new SmsProviderError('invalid response');
    }
    if (body.return?.status !== 200) throw new SmsProviderError(`api status ${body.return?.status ?? 'unknown'}`);
    const id = body.entries?.[0]?.messageid;
    return id === undefined ? {} : { providerMessageId: String(id) };
  }
}
