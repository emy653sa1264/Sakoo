import { Inject, Injectable, Logger, Optional, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Queue, Worker, type Job } from 'bullmq';
import type Redis from 'ioredis';
import type { Model } from 'mongoose';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { createBullConnection } from '../redis';
import { REDIS } from '../redis/redis.token';
import { SettingsService } from '../settings/settings.service';
import type { SmsCode } from '../settings/setting-schemas';
import { UsersService } from '../users/users.service';
import { SmsProviderError } from './kavenegar.provider';
import { SmsLog } from './sms-log.schema';
import { decideSchedule, renderTemplate, tehranDayKey } from './sms.rules';
import { SMS_PROVIDER, type SmsProvider } from './sms.types';

export type SmsOutcome = 'queued' | 'skipped_cap' | 'skipped_opt_out' | 'skipped_disabled' | 'deduped';

export interface SmsOptions {
  backoffMs?: number;
  attempts?: number;
}
export const SMS_OPTIONS = Symbol('SMS_OPTIONS');

interface SmsJob {
  logId: string;
  to: string;
  text: string;
  code: SmsCode;
}

export const SMS_QUEUE_NAME = 'sms';
/** Own key prefix (keys look like sms:sms:*, caps sms:cap:*) so tests can clean them safely. */
export const SMS_QUEUE_PREFIX = 'sms';
const logger = new Logger('SmsService');

@Injectable()
export class SmsService implements OnApplicationBootstrap, OnModuleDestroy {
  private queue?: Queue<SmsJob>;
  private worker?: Worker<SmsJob>;
  private conns: Redis[] = [];
  private readonly attempts: number;
  private readonly backoffMs: number;

  constructor(
    @InjectModel(SmsLog.name) private readonly log: Model<SmsLog>,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(ENV) private readonly env: Pick<Env, 'REDIS_URL' | 'NODE_ENV'>,
    @Inject(SMS_PROVIDER) private readonly provider: SmsProvider,
    private readonly settings: SettingsService,
    private readonly users: UsersService,
    @Optional() @Inject(SMS_OPTIONS) options?: SmsOptions,
  ) {
    this.attempts = options?.attempts ?? 3;
    this.backoffMs = options?.backoffMs ?? 30_000;
  }

  /** The worker runs in the API process for now; tests start it explicitly. */
  onApplicationBootstrap(): void {
    if (this.env.NODE_ENV !== 'test') this.startWorker();
  }

  startWorker(): void {
    if (this.worker) return;
    const connection = createBullConnection(this.env.REDIS_URL);
    this.conns.push(connection);
    this.worker = new Worker<SmsJob>(SMS_QUEUE_NAME, (job) => this.deliver(job), { connection, prefix: SMS_QUEUE_PREFIX, concurrency: 5 });
    this.worker.on('error', () => undefined);
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close(true).catch(() => undefined);
    await this.queue?.close().catch(() => undefined);
    for (const c of this.conns) c.disconnect();
  }

  private getQueue(): Queue<SmsJob> {
    if (!this.queue) {
      const connection = createBullConnection(this.env.REDIS_URL);
      this.conns.push(connection);
      this.queue = new Queue<SmsJob>(SMS_QUEUE_NAME, { connection, prefix: SMS_QUEUE_PREFIX });
      this.queue.on('error', () => undefined);
    }
    return this.queue;
  }

  /**
   * Decides, logs and queues one event SMS. Not for the OTP (see sendOtp: the code must not sit in a job).
   * Order: disabled -> opt-out -> dedupe -> daily cap -> queue. Every decision leaves an sms_log row.
   */
  async send(
    code: SmsCode,
    to: string,
    params: Record<string, string>,
    opts: { userId?: string; dedupeKey?: string; now?: Date } = {},
  ): Promise<SmsOutcome> {
    const now = opts.now ?? new Date();
    const [limits, templates] = await Promise.all([this.settings.get('sms.limits'), this.settings.get('sms.templates')]);
    const rule = limits.perTemplate[code];
    const base = { eventCode: code, to, ...(opts.userId ? { userId: opts.userId } : {}) };

    if (!rule.enabled) {
      await this.log.create({ ...base, status: 'skipped_disabled' });
      return 'skipped_disabled';
    }
    if (code !== 'SMS-02' && opts.userId) {
      const pref = await this.users.getSmsPreference(opts.userId);
      if (pref && !pref.smsInformational) {
        await this.log.create({ ...base, status: 'skipped_opt_out' });
        return 'skipped_opt_out';
      }
    }
    const text = renderTemplate(code, templates[code], params); // missing param throws; nothing is logged as sent

    const { sendAt } = decideSchedule(code, now, limits.quietHours);
    let row;
    try {
      row = await this.log.create({ ...base, status: 'queued', scheduledFor: sendAt, ...(opts.dedupeKey ? { dedupeKey: opts.dedupeKey } : {}) });
    } catch (err) {
      if ((err as { code?: number }).code === 11000) return 'deduped';
      throw err;
    }

    const capKey = `sms:cap:${code}:${to}:${tehranDayKey(now)}`;
    const n = await this.redis.incr(capKey);
    if (n === 1) await this.redis.expire(capKey, 2 * 86_400);
    if (n > rule.dailyCap) {
      await this.log.updateOne({ _id: row._id }, { $set: { status: 'skipped_cap' } });
      return 'skipped_cap';
    }

    await this.getQueue().add(
      'send',
      { logId: String(row._id), to, text, code },
      {
        jobId: String(row._id),
        delay: Math.max(0, sendAt.getTime() - now.getTime()),
        attempts: this.attempts,
        backoff: { type: 'exponential', delay: this.backoffMs },
        removeOnComplete: true,
        removeOnFail: 1000,
      },
    );
    return 'queued';
  }

  /** OTP: immediate and direct, so a delivery failure reaches OtpService (which then revokes the code). No text is logged. */
  async sendOtp(to: string, code: string, templateCode: string): Promise<void> {
    const row = await this.log.create({ eventCode: 'SMS-02', to, status: 'queued', scheduledFor: new Date(), attempts: 1 });
    try {
      const r = await this.provider.send({ to, templateCode, text: '', token: code });
      await this.log.updateOne({ _id: row._id }, { $set: { status: 'sent', sentAt: new Date(), ...(r.providerMessageId ? { providerMessageId: r.providerMessageId } : {}) } });
    } catch (err) {
      await this.log.updateOne({ _id: row._id }, { $set: { status: 'failed', error: errorLabel(err) } });
      throw err;
    }
  }

  /** Queue processor. Throws on failure so BullMQ retries; the last failed attempt marks the row `failed`. */
  async deliver(job: Pick<Job<SmsJob>, 'data' | 'attemptsMade' | 'opts'>): Promise<void> {
    const { logId, to, text, code } = job.data;
    const attempt = job.attemptsMade + 1;
    const existing = await this.log.findById(logId).select('status').lean<{ status: string }>();
    if (!existing || existing.status === 'sent') return; // duplicate delivery
    try {
      const r = await this.provider.send({ to, templateCode: code, text });
      await this.log.updateOne(
        { _id: logId },
        { $set: { status: 'sent', sentAt: new Date(), attempts: attempt, ...(r.providerMessageId ? { providerMessageId: r.providerMessageId } : {}) }, $unset: { error: '' } },
      );
    } catch (err) {
      const last = attempt >= (job.opts?.attempts ?? 1);
      await this.log.updateOne({ _id: logId }, { $set: { status: last ? 'failed' : 'queued', attempts: attempt, error: errorLabel(err) } });
      logger.warn(`sms ${code} attempt ${attempt} failed`);
      throw err;
    }
  }
}

/** Only a generic label ever reaches the DB or logs (provider messages could echo URLs/keys). */
function errorLabel(err: unknown): string {
  return err instanceof SmsProviderError ? err.message : err instanceof Error ? err.name : 'error';
}
