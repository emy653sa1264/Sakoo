import { Inject, Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import type Redis from 'ioredis';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { REDIS } from '../redis/redis.token';
import { DocumentsService } from './documents.service';

export const SWEEP_INTERVAL_MS = 15 * 60 * 1000;
export const SWEEP_LOCK_KEY = 'lock:docs-sweep';
/** Shorter than the interval, so a crashed holder never blocks the next round for long. */
export const SWEEP_LOCK_SECONDS = 600;

/**
 * Background housekeeping for documents: purges stale pending uploads and finishes tombstones / failed deletions.
 * Disabled when NODE_ENV is `test` or DOCS_SWEEP_ENABLED=0. A Redis lock (SET NX EX) keeps several API instances from
 * overlapping; the lock is not released on purpose (it simply expires), so instances cannot run it back to back.
 */
@Injectable()
export class DocumentsSweeper implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(DocumentsSweeper.name);
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly documents: DocumentsService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(ENV) private readonly env: Pick<Env, 'NODE_ENV'>,
  ) {}

  onApplicationBootstrap(): void {
    if (this.env.NODE_ENV === 'test' || process.env.DOCS_SWEEP_ENABLED === '0') return;
    this.timer = setInterval(() => void this.runOnce(), SWEEP_INTERVAL_MS);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** One round. Returns false when another instance holds the lock or Redis/the round failed (never throws). */
  async runOnce(now: Date = new Date()): Promise<boolean> {
    try {
      const got = await this.redis.set(SWEEP_LOCK_KEY, String(process.pid), 'EX', SWEEP_LOCK_SECONDS, 'NX');
      if (got !== 'OK') return false;
      await this.documents.purgeStalePending(now);
      await this.documents.sweepCleanup();
      return true;
    } catch (err) {
      this.logger.warn(`document sweep failed: ${err instanceof Error ? err.constructor.name : 'error'}`);
      return false;
    }
  }
}
