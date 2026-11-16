import { Inject, Injectable } from '@nestjs/common';
import { Redis } from 'ioredis';
import { randomBytes, randomInt } from 'node:crypto';
import { REDIS } from '../common/redis.module.js';
import { env } from '../config/env.js';

/** Payment gateway port (Zibal). Amounts cross this boundary in Toman; adapters convert to the gateway's unit. */
export interface GatewayRequest {
  amount: number;
  callbackUrl: string;
  description: string;
  orderId: string;
  mobile?: string;
}
export interface GatewayVerifyResult {
  paid: boolean;
  /** Toman, as reported by the gateway. */
  amount: number;
  refNumber?: string;
  /**
   * Only meaningful when not paid: false means the payer may still be on the gateway page (Zibal "waiting"),
   * so the payment must stay pending. Omitted or true means the outcome is decided.
   */
  final?: boolean;
}
export interface PaymentGateway {
  readonly name: string;
  request(req: GatewayRequest): Promise<{ trackId: string; redirectUrl: string }>;
  /** Idempotent: verifying an already-verified payment reports it as paid again. */
  verify(trackId: string): Promise<GatewayVerifyResult>;
}
export const PAYMENT_GATEWAY = Symbol('PAYMENT_GATEWAY');

/** Mock gateway session, as the real Zibal would keep it (amount in Rial). */
export interface MockSession {
  amountRial: number;
  callbackUrl: string;
  orderId: string;
  description: string;
  status: 'pending' | 'paid' | 'failed';
  refNumber?: string;
}

const TTL_SECONDS = 24 * 3600;
export const mockKey = (trackId: string) => `mockzibal:${trackId}`;

/**
 * Stand-in for Zibal (https://docs.zibal.ir): request → user pays on the hosted page → redirect to callback → verify.
 * The "hosted page" is served by MockGatewayController. Replace with a real ZibalGateway when merchant keys exist.
 */
@Injectable()
export class MockZibalGateway implements PaymentGateway {
  readonly name = 'zibal';
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  async request(req: GatewayRequest) {
    if (env().NODE_ENV === 'production') throw new Error('MockZibalGateway must not be used in production');
    const trackId = String(randomInt(1e9, 9e9)) + randomBytes(2).toString('hex');
    const session: MockSession = {
      amountRial: req.amount * 10,
      callbackUrl: req.callbackUrl,
      orderId: req.orderId,
      description: req.description,
      status: 'pending',
    };
    await this.redis.set(mockKey(trackId), JSON.stringify(session), 'EX', TTL_SECONDS);
    return { trackId, redirectUrl: `/api/v1/payments/mock-gateway/${trackId}` };
  }

  async verify(trackId: string): Promise<GatewayVerifyResult> {
    const s = await this.session(trackId);
    if (!s) return { paid: false, amount: 0 };
    if (s.status === 'pending') return { paid: false, amount: 0, final: false };
    return { paid: s.status === 'paid', amount: Math.floor(s.amountRial / 10), refNumber: s.refNumber };
  }

  async session(trackId: string): Promise<MockSession | null> {
    const raw = await this.redis.get(mockKey(trackId));
    return raw ? (JSON.parse(raw) as MockSession) : null;
  }

  /** Called by the mock hosted page. Returns the callback URL the gateway redirects the browser to. */
  async complete(trackId: string, success: boolean): Promise<string | null> {
    const s = await this.session(trackId);
    if (!s) return null;
    if (s.status === 'pending') {
      s.status = success ? 'paid' : 'failed';
      if (success) s.refNumber = String(randomInt(1e9, 9e9));
      await this.redis.set(mockKey(trackId), JSON.stringify(s), 'EX', TTL_SECONDS);
    }
    const url = new URL(s.callbackUrl, 'http://placeholder');
    url.searchParams.set('trackId', trackId);
    url.searchParams.set('success', s.status === 'paid' ? '1' : '0');
    url.searchParams.set('status', s.status === 'paid' ? '2' : '-1');
    url.searchParams.set('orderId', s.orderId);
    return s.callbackUrl.startsWith('http') ? url.toString() : url.pathname + url.search;
  }
}
