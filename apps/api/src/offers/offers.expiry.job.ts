import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { OffersService } from './offers.service.js';
import { env } from '../config/env.js';

const EVERY_MS = 60_000;

/**
 * Flips overdue offers (past `expiresAt`, or whose slot has started) to `expired`. Runs every minute in a single
 * process; not scheduled under NODE_ENV=test (tests call run()). The update is conditional, so overlapping runs
 * on several API instances are safe.
 */
@Injectable()
export class OffersExpiryJob implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger(OffersExpiryJob.name);
  private timer?: NodeJS.Timeout;

  constructor(private readonly offers: OffersService) {}

  onApplicationBootstrap() {
    if (env().NODE_ENV === 'test') return;
    this.timer = setInterval(() => {
      this.run().catch((e) => this.log.error(`offer expiry failed: ${e}`));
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
    const expired = await this.offers.expireDue(now);
    if (expired) this.log.log(`expired ${expired} offers`);
    return { expired };
  }
}
