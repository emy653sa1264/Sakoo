import type { GatewayRequest, GatewayVerifyResult, PaymentGateway } from './gateway.js';

export interface ZibalConfig {
  merchant: string;
  /** https://gateway.zibal.ir */
  baseUrl: string;
}

interface ZibalResponse {
  result?: number;
  message?: string;
  trackId?: number | string;
  amount?: number;
  refNumber?: number | string;
  status?: number;
}

const TIMEOUT_MS = 15_000;

/**
 * Real Zibal adapter (https://help.zibal.ir/IPG/API). Amounts cross the port in Toman; Zibal works in Rial.
 * request → user pays at /start/{trackId} → Zibal redirects the browser to callbackUrl → verify (server to server).
 * Merchant "zibal" is Zibal's sandbox.
 */
export class ZibalGateway implements PaymentGateway {
  readonly name = 'zibal';
  constructor(
    private readonly cfg: ZibalConfig,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  private async post(path: string, body: Record<string, unknown>): Promise<ZibalResponse> {
    const res = await this.fetchImpl(`${this.cfg.baseUrl}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ merchant: this.cfg.merchant, ...body }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`Zibal ${path} HTTP ${res.status}`);
    return (await res.json()) as ZibalResponse;
  }

  async request(req: GatewayRequest) {
    const r = await this.post('/v1/request', {
      amount: req.amount * 10,
      callbackUrl: req.callbackUrl,
      description: req.description.slice(0, 255),
      orderId: req.orderId,
      ...(req.mobile ? { mobile: req.mobile } : {}),
    });
    if (r.result !== 100 || r.trackId === undefined) throw new Error(`Zibal request refused: result ${r.result} ${r.message ?? ''}`);
    const trackId = String(r.trackId);
    return { trackId, redirectUrl: `${this.cfg.baseUrl}/start/${encodeURIComponent(trackId)}` };
  }

  async verify(trackId: string): Promise<GatewayVerifyResult> {
    const id = /^\d+$/.test(trackId) ? Number(trackId) : trackId;
    const r = await this.post('/v1/verify', { trackId: id });
    if (r.result === 100) return paid(r);
    if (r.result === 201) {
      // Already verified (e.g. a repeated callback): the port promises idempotence, so ask for the stored state.
      const q = await this.post('/v1/inquiry', { trackId: id });
      // Inquiry status 1 = paid and verified, 2 = paid, not yet verified.
      if (q.result === 100 && (q.status === 1 || q.status === 2)) return paid(q);
      return { paid: false, amount: 0, final: false };
    }
    // Not paid (e.g. 202). The callback URL is public, so only a final gateway state may fail the payment:
    // inquiry 3 = cancelled by the payer, 4–12 = card/bank errors; -1 = still waiting, -2/unknown = undecided.
    const q = await this.post('/v1/inquiry', { trackId: id });
    const final = q.result === 100 && typeof q.status === 'number' && q.status >= 3 && q.status <= 12;
    return { paid: false, amount: 0, final };
  }
}

function paid(r: ZibalResponse): GatewayVerifyResult {
  return {
    paid: true,
    amount: Math.floor(Number(r.amount ?? 0) / 10),
    ...(r.refNumber !== undefined ? { refNumber: String(r.refNumber) } : {}),
  };
}
