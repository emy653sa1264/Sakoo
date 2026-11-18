import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { CouponsService } from './coupons.service.js';
import { env } from '../config/env.js';

/** Flips active coupons past their expiry to `expired` every minute. Not scheduled under NODE_ENV=test. */
@Injectable()
export class CouponsJob implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger(CouponsJob.name);
  private timer?: NodeJS.Timeout;

  constructor(private readonly coupons: CouponsService) {}

  onApplicationBootstrap() {
    if (env().NODE_ENV === 'test') return;
    this.timer = setInterval(() => {
      this.run().catch((e) => this.log.error(`coupon expiry run failed: ${e}`));
    }, 60_000);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  isScheduled() {
    return !!this.timer;
  }

  run(now = new Date()) {
    return this.coupons.expireDue(now);
  }
}
