import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { env } from '../config/env.js';

/**
 * Payment port for club fees, shaped like Zibal (request → trackId + redirect, then verify by trackId).
 * Only the mock exists; a real Zibal adapter (or a shared payments module) replaces it later.
 */
export interface ClubPaymentGateway {
  request(input: { amount: number; orderId: string; description: string }): Promise<{ trackId: string; payUrl: string }>;
  verify(trackId: string): Promise<{ paid: boolean; amount?: number; refNumber?: string }>;
}
export const CLUB_PAYMENT_GATEWAY = Symbol('CLUB_PAYMENT_GATEWAY');

const devOnly = () => {
  // verify() reports every started payment as paid without any money moving: dev/test only.
  if (env().NODE_ENV === 'production') throw new Error('MockClubPaymentGateway must not be used in production');
};

@Injectable()
export class MockClubPaymentGateway implements ClubPaymentGateway {
  private readonly amounts = new Map<string, number>();
  private readonly failed = new Set<string>();

  async request(input: { amount: number }) {
    devOnly();
    const trackId = `mock-${randomUUID()}`;
    this.amounts.set(trackId, input.amount);
    return { trackId, payUrl: `${env().WEB_ORIGIN}/mock-pay/${trackId}` };
  }

  async verify(trackId: string) {
    devOnly();
    const amount = this.amounts.get(trackId);
    if (amount === undefined || this.failed.has(trackId)) return { paid: false };
    return { paid: true, amount, refNumber: trackId.slice(-10) };
  }

  /** Test hook: make the next verification of `trackId` fail (user cancelled at the gateway). */
  fail(trackId: string) {
    this.failed.add(trackId);
  }
}
