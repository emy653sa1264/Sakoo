import { Injectable } from '@nestjs/common';

/**
 * Account lifecycle events raised by the document review flow. Task 16 binds the SMS-backed implementation
 * (SMS-03 approved, SMS-04 rejected). Implementations must not throw into the caller; the service also guards.
 */
export interface AccountEvents {
  accountApproved(userId: string): Promise<void>;
  accountRejected(userId: string, reason: string): Promise<void>;
}
export const ACCOUNT_EVENTS = Symbol('ACCOUNT_EVENTS');

@Injectable()
export class NoopAccountEvents implements AccountEvents {
  async accountApproved(): Promise<void> {}
  async accountRejected(): Promise<void> {}
}
