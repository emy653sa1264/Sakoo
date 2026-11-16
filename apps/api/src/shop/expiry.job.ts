import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { OrdersService } from './orders.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import { env } from '../config/env.js';

/** Orders and gateway payments left unpaid this long are cleaned up. */
export const PAYMENT_EXPIRY_MINUTES = 30;
const EVERY_MS = 5 * 60_000;

/**
 * Housekeeping: cancels shop orders still pending_payment after 30 minutes (releasing their stock) and marks
 * stale pending gateway payments `expired`. Runs every 5 minutes in a single process; not scheduled under
 * NODE_ENV=test — tests call run() directly. Every step is a conditional update, so overlapping runs
 * (several API instances) are safe.
 */
@Injectable()
export class ExpiryJob implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger(ExpiryJob.name);
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly orders: OrdersService,
    private readonly payments: PaymentsService,
  ) {}

  onApplicationBootstrap() {
    if (env().NODE_ENV === 'test') return;
    this.timer = setInterval(() => {
      this.run().catch((e) => this.log.error(`expiry run failed: ${e}`));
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
    const cutoff = new Date(now.getTime() - PAYMENT_EXPIRY_MINUTES * 60_000);
    const ordersCancelled = await this.orders.cancelStale(cutoff);
    const paymentsExpired = await this.payments.expireStale(cutoff);
    if (ordersCancelled || paymentsExpired) this.log.log(`expired ${ordersCancelled} orders, ${paymentsExpired} payments`);
    return { ordersCancelled, paymentsExpired };
  }
}
