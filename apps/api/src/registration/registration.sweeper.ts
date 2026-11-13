import { Inject, Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import type Redis from 'ioredis';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { REDIS } from '../redis/redis.token';
import { RegistrationService } from './registration.service';

export const REG_SWEEP_INTERVAL_MS = 60 * 60 * 1000;
export const REG_SWEEP_LOCK_KEY = 'lock:reg-sweep';
export const REG_SWEEP_LOCK_SECONDS = 1800;

/** Hourly purge of unverified accounts older than 24 h. Off in NODE_ENV=test or REG_SWEEP_ENABLED=0; a Redis lock keeps instances apart. */
@Injectable()
export class RegistrationSweeper implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(RegistrationSweeper.name);
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly registration: RegistrationService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(ENV) private readonly env: Pick<Env, 'NODE_ENV'>,
  ) {}

  onApplicationBootstrap(): void {
    if (this.env.NODE_ENV === 'test' || process.env.REG_SWEEP_ENABLED === '0') return;
    this.timer = setInterval(() => void this.runOnce(), REG_SWEEP_INTERVAL_MS);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async runOnce(now: Date = new Date()): Promise<boolean> {
    try {
      const got = await this.redis.set(REG_SWEEP_LOCK_KEY, String(process.pid), 'EX', REG_SWEEP_LOCK_SECONDS, 'NX');
      if (got !== 'OK') return false;
      await this.registration.purgeStaleUnverified(now);
      return true;
    } catch (err) {
      this.logger.warn(`registration sweep failed: ${err instanceof Error ? err.constructor.name : 'error'}`);
      return false;
    }
  }
}
