import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { BookingsService } from './bookings.service.js';
import { EarningsService } from '../earnings/earnings.service.js';
import { env } from '../config/env.js';

const EVERY_MS = 60_000;

/**
 * Housekeeping for bookings, every minute in a single process (not scheduled under NODE_ENV=test; tests call run()):
 * releases unpaid holds past their deadline, completes confirmed bookings after their end time, and cancels paid
 * bookings the owner never confirmed before the start (full refund). Every step is a conditional update, so
 * overlapping runs (several API instances) are safe.
 */
@Injectable()
export class BookingsExpiryJob implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger(BookingsExpiryJob.name);
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly bookings: BookingsService,
    private readonly earnings: EarningsService,
  ) {}

  onApplicationBootstrap() {
    if (env().NODE_ENV === 'test') return;
    this.timer = setInterval(() => {
      this.run().catch((e) => this.log.error(`bookings expiry run failed: ${e}`));
    }, EVERY_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  isScheduled() {
    return !!this.timer;
  }

  async run(now = new Date()) {
    const holdsReleased = await this.bookings.releaseExpired(now);
    const unconfirmedCancelled = await this.bookings.cancelUnconfirmed(now);
    const completed = await this.bookings.completeEnded(now);
    const refunds = await this.bookings.repairRefunds();
    // Owner earnings: back-fill missing ledger rows, then credit the owners of sessions that have ended.
    await this.earnings.recordMissing();
    const settled = await this.earnings.settleDue(now);
    if (holdsReleased || unconfirmedCancelled || completed || refunds || settled) {
      this.log.log(`released ${holdsReleased} holds, cancelled ${unconfirmedCancelled} unconfirmed, completed ${completed} bookings, finished ${refunds} refunds, settled ${settled} earnings`);
    }
    return { holdsReleased, unconfirmedCancelled, completed, settled };
  }
}
