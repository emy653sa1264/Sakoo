import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { CompetitionStatus } from '@seko/shared';
import { Competition } from './competition.schema.js';
import { CompetitionsService } from './competitions.service.js';
import { RegistrationsService } from './registrations.service.js';
import { BracketsService } from './brackets.service.js';
import { CompetitionEarningsService } from './competition-earnings.service.js';
import { env } from '../config/env.js';

const EVERY_MS = 60_000;

/**
 * Housekeeping every minute in a single process (not scheduled under NODE_ENV=test; tests call run()): releases unpaid
 * holds, closes registration at the deadline (and generates brackets when configured), repairs half-finished payment,
 * refund and advancement steps, settles organizer earnings after the event. Every step is a conditional update, so
 * overlapping runs (several API instances) are safe.
 */
@Injectable()
export class CompetitionsJob implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger(CompetitionsJob.name);
  private timer?: NodeJS.Timeout;

  constructor(
    @InjectModel(Competition.name) private readonly competitions: Model<Competition>,
    private readonly comps: CompetitionsService,
    private readonly regs: RegistrationsService,
    private readonly brackets: BracketsService,
    private readonly earnings: CompetitionEarningsService,
  ) {}

  onApplicationBootstrap() {
    if (env().NODE_ENV === 'test') return;
    this.timer = setInterval(() => {
      this.run().catch((e) => this.log.error(`competitions job failed: ${e}`));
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
    const holdsReleased = await this.regs.releaseExpired(now);
    const closed = await this.comps.closeDue(now);
    let generated = 0;
    for (const c of closed) {
      if (!c.rules.autoGenerateBrackets) continue;
      try {
        await this.brackets.generateFor(c, null, { id: '', role: 'system' }, now);
        generated++;
      } catch (e) {
        // e.g. holds still pending or weigh-in missing: the organizer generates manually once that is resolved.
        this.log.warn(`auto bracket generation for ${c.id} skipped: ${(e as Error).message}`);
      }
    }
    const cancelled = await this.competitions.find({ status: CompetitionStatus.Cancelled }).select({ _id: 1 }).limit(100).lean();
    let swept = 0;
    for (const c of cancelled) swept += await this.regs.sweepCancelled(c._id, now);
    const refunds = await this.regs.repairRefunds();
    const repairedPaid = await this.regs.repairPaid();
    const advanced = await this.brackets.repairAdvancement();
    await this.earnings.recordMissing();
    const settled = await this.earnings.settleDue(now);
    if (holdsReleased || closed.length || swept || refunds || repairedPaid || advanced || settled) {
      this.log.log(`released ${holdsReleased} holds, closed ${closed.length}, generated ${generated}, swept ${swept}, repaired ${refunds + repairedPaid + advanced}, settled ${settled}`);
    }
    return { holdsReleased, closed: closed.length, generated, swept, refunds, repairedPaid, advanced, settled };
  }
}
