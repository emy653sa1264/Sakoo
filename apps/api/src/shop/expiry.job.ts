import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { OrdersService } from './orders.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import { env } from '../config/env.js';
import { SELLER_AUTO_SETTLE_DAYS } from '@seko/shared';

/** Orders and gateway payments left unpaid this long are cleaned up. */
export const PAYMENT_EXPIRY_MINUTES = 30;
const EVERY_MS = 5 * 60_000;
/** Paid payments whose purpose handler has not completed this long after payment are fulfilled again. */
export const RECONCILE_AFTER_MINUTES = 5;

/**
 * Housekeeping: cancels shop orders still pending_payment after 30 minutes (releasing their stock) and marks
 * stale pending gateway payments `expired` (releasing club-fee claims), and re-runs the handler of paid payments whose
 * fulfilment did not complete (reconciliation), and settles seller parts shipped 10 days ago that the buyer never confirmed. Runs every 5 minutes in a single process; not scheduled under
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
    const paymentsReconciled = await this.payments.reconcile(new Date(now.getTime() - RECONCILE_AFTER_MINUTES * 60_000));
    const partsSettled = await this.orders.settleDue(new Date(now.getTime() - SELLER_AUTO_SETTLE_DAYS * 86_400_000), now);
    if (ordersCancelled || paymentsExpired || paymentsReconciled || partsSettled) {
      this.log.log(
        `expired ${ordersCancelled} orders, ${paymentsExpired} payments; reconciled ${paymentsReconciled} payments; settled ${partsSettled} seller parts`,
      );
    }
    return { ordersCancelled, paymentsExpired, paymentsReconciled, partsSettled };
  }
}
