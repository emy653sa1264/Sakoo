import { Inject, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { Redis } from 'ioredis';
import { REDIS } from '../common/redis.module.js';
import { SMS_PROVIDER, type SmsProvider } from './sms.provider.js';

/** Plain SMS in flight at once across the whole API process (Kavenegar rate-limits bursts). */
export const SMS_QUEUE_CONCURRENCY = 2;

export interface SmsJob {
  mobile: string;
  text: string;
}

const QUEUE = 'sms:queue';
const PROCESSING = 'sms:queue:processing';

/**
 * Durable outbox for plain SMS (reminders). Jobs wait in Redis (append-only in production), so a restart does not
 * lose them: a job moves to the processing list while it is being sent and is removed only after the attempt, and
 * startup puts anything left there back in the queue. At-least-once: a crash mid-send may repeat that one message.
 * Assumes a single API process, as deployed (deploy/docker-compose.prod.yml).
 */
@Injectable()
export class SmsQueue implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger('SmsQueue');
  private workers = 0;
  private stopped = false;

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(SMS_PROVIDER) private readonly sms: SmsProvider,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    // Interrupted sends go back to the front of the queue, oldest first.
    while (await this.redis.lmove(PROCESSING, QUEUE, 'RIGHT', 'LEFT')) {
      /* moved one */
    }
    this.kick();
  }

  onModuleDestroy() {
    this.stopped = true;
  }

  async enqueue(jobs: SmsJob[]): Promise<void> {
    if (!jobs.length) return;
    await this.redis.rpush(QUEUE, ...jobs.map((j) => JSON.stringify(j)));
    this.kick();
  }

  private kick() {
    while (!this.stopped && this.workers < SMS_QUEUE_CONCURRENCY) {
      this.workers++;
      void this.work().finally(() => this.workers--);
    }
  }

  private async work() {
    try {
      while (!this.stopped) {
        const raw = await this.redis.lmove(QUEUE, PROCESSING, 'LEFT', 'RIGHT');
        if (!raw) return;
        try {
          const job = JSON.parse(raw) as SmsJob;
          await this.sms.sendText(job.mobile, job.text);
        } catch (e) {
          // A definite failure is not retried: the in-app notification already went out.
          this.log.error(`SMS failed: ${String(e)}`);
        }
        await this.redis.lrem(PROCESSING, 1, raw);
      }
    } catch (e) {
      // Redis unavailable: jobs stay where they are and are picked up on the next enqueue or restart.
      this.log.error(`SMS queue stopped: ${String(e)}`);
    }
  }
}
