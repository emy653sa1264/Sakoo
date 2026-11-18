import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, Types } from 'mongoose';
import { COMPETITION_FEE_KIND, CompetitionStatus, WalletEntryKind } from '@seko/shared';
import type { CompetitionFinanceDto } from '@seko/shared';
import { Competition, CompetitionEarning, CompetitionRegistration, type CompetitionRegistrationDocument } from './competition.schema.js';
import { isDup } from './competitions.helpers.js';
import { EarningsService } from '../earnings/earnings.service.js';
import { WalletService } from '../wallet/wallet.service.js';

/**
 * Commission ledger of competition fees: Phase 5 rules (owner override > platform percent, same basis), amounts fixed at
 * payment time, one row per paid registration (kind `competition_fee`). The organizer is credited after the event.
 */
@Injectable()
export class CompetitionEarningsService {
  private readonly log = new Logger(CompetitionEarningsService.name);

  constructor(
    @InjectModel(CompetitionEarning.name) private readonly rows: Model<CompetitionEarning>,
    @InjectModel(CompetitionRegistration.name) private readonly regs: Model<CompetitionRegistration>,
    @InjectModel(Competition.name) private readonly competitions: Model<Competition>,
    private readonly earnings: EarningsService,
    private readonly wallet: WalletService,
  ) {}

  quote(ownerId: Types.ObjectId, amount: number) {
    return this.earnings.quoteForOwner(ownerId, amount);
  }

  /** Writes the ledger row from the amounts stored on the paid registration. Idempotent (unique registrationId). */
  async record(reg: CompetitionRegistrationDocument, comp: { title: string; endsAt: Date }): Promise<void> {
    if (reg.commissionAmount === undefined || reg.ownerEarning === undefined || reg.commissionPercent === undefined) return;
    try {
      await this.rows.updateOne(
        { registrationId: reg._id },
        {
          $setOnInsert: {
            kind: COMPETITION_FEE_KIND,
            registrationId: reg._id,
            competitionId: reg.competitionId,
            ownerId: reg.ownerId,
            title: comp.title,
            gross: reg.fee,
            commissionPercent: reg.commissionPercent,
            commissionAmount: reg.commissionAmount,
            ownerAmount: reg.ownerEarning,
            status: 'pending',
            paidAt: reg.paidAt ?? new Date(),
            settleAfter: comp.endsAt,
          },
        },
        { upsert: true },
      );
    } catch (e) {
      if (!isDup(e)) throw e;
    }
  }

  /** A refund before settlement voids the row. After settlement nothing is reversed; it is only logged. */
  async voidFor(registrationId: Types.ObjectId): Promise<void> {
    const r = await this.rows.updateOne({ registrationId, status: 'pending' }, { $set: { status: 'void', voidedAt: new Date() } });
    if (r.matchedCount) return;
    const row = await this.rows.findOne({ registrationId }).lean();
    if (row?.status === 'settled') this.log.warn(`registration ${registrationId} refunded after its earning was settled; the owner credit is not reversed`);
  }

  /** Paid registrations missing a ledger row (crash between payment and insert). */
  async recordMissing(limit = 200): Promise<number> {
    const paid = await this.regs.find({ paymentStatus: 'paid', commissionAmount: { $exists: true } }).sort({ paidAt: 1 }).limit(2000).exec();
    if (!paid.length) return 0;
    const have = new Set((await this.rows.find({ registrationId: { $in: paid.map((p) => p._id) } }).select({ registrationId: 1 }).lean()).map((r) => String(r.registrationId)));
    const missing = paid.filter((p) => !have.has(String(p._id))).slice(0, limit);
    for (const m of missing) {
      const c = await this.competitions.findById(m.competitionId).lean();
      if (c) await this.record(m, c);
    }
    return missing.length;
  }

  /** Credits organizers for finished competitions (pending rows past `settleAfter`, competition not cancelled). Credit first, then flag. */
  async settleDue(now: Date): Promise<number> {
    const due = await this.rows.find({ status: 'pending', settleAfter: { $lte: now } }).limit(500).exec();
    let n = 0;
    for (const e of due) {
      // Only finished competitions pay out: a finished one can no longer be cancelled/refunded, so no double payout.
      const comp = await this.competitions.findById(e.competitionId).select({ status: 1 }).lean();
      if (!comp || comp.status !== CompetitionStatus.Finished) continue;
      const reg = await this.regs.findById(e.registrationId).lean();
      if (!reg) continue;
      if (reg.paymentStatus === 'refunded') {
        await this.voidFor(e.registrationId);
        continue;
      }
      if (reg.paymentStatus !== 'paid') continue;
      if (e.ownerAmount > 0) {
        await this.wallet.credit(e.ownerId, e.ownerAmount, {
          kind: WalletEntryKind.CompetitionEarning,
          description: `درآمد ثبت‌نام مسابقه «${e.title}»`,
          idempotencyKey: `competition-earning:${e.registrationId}:settle`,
          ref: { type: 'competition_registration', id: String(e.registrationId) },
        });
      }
      const done = await this.rows.updateOne({ _id: e._id, status: 'pending' }, { $set: { status: 'settled', settledAt: now } });
      if (done.modifiedCount) n++;
    }
    return n;
  }

  async finance(competitionId: Types.ObjectId): Promise<CompetitionFinanceDto> {
    const agg = await this.rows.aggregate<{ _id: string; gross: number; commission: number; owner: number; n: number }>([
      { $match: { competitionId } },
      { $group: { _id: '$status', gross: { $sum: '$gross' }, commission: { $sum: '$commissionAmount' }, owner: { $sum: '$ownerAmount' }, n: { $sum: 1 } } },
    ]);
    const sum = (k: 'gross' | 'commission' | 'owner' | 'n', status?: string) => agg.filter((a) => (status ? a._id === status : a._id !== 'void')).reduce((x, a) => x + a[k], 0);
    return {
      gross: sum('gross'),
      commission: sum('commission'),
      ownerAmount: sum('owner'),
      pending: sum('owner', 'pending'),
      settled: sum('owner', 'settled'),
      registrations: sum('n'),
      refunded: agg.find((a) => a._id === 'void')?.n ?? 0,
    };
  }
}
