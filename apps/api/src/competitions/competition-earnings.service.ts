import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, Types } from 'mongoose';
import { COMPETITION_FEE_KIND, CompetitionStatus, WalletEntryKind } from '@seko/shared';
import type { CompetitionFinanceDto } from '@seko/shared';
import { Competition, CompetitionEarning, CompetitionRegistration, type CompetitionRegistrationDocument } from './competition.schema.js';
import { isDup } from './competitions.helpers.js';
import { EarningsService } from '../earnings/earnings.service.js';
import { User } from '../users/user.schema.js';
import { RevenueService } from '../revenue/revenue.module.js';
import { CoachShareService } from '../coach-share/coach-share.module.js';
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
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly revenue: RevenueService,
    private readonly shares: CoachShareService,
  ) {}

  /** A club or coach earns the fee minus the commission; the platform's own competitions pay the athlete's coaches a share. */
  async quote(ownerId: Types.ObjectId, amount: number) {
    if (!(await this.users.exists({ _id: ownerId, roles: { $elemMatch: { role: 'super_admin', status: 'approved' } } }))) {
      return { ...(await this.earnings.quoteForOwner(ownerId, amount)), toCoaches: false };
    }
    const { coach, platform } = await this.revenue.split('competition', amount);
    return { commissionPercent: amount ? Math.round((platform / amount) * 100) : 100, commissionAmount: platform, ownerEarning: coach, toCoaches: true };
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
            toCoaches: !!reg.toCoaches,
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
    const ids = await this.regs.aggregate<{ _id: Types.ObjectId }>([
      { $match: { paymentStatus: 'paid', commissionAmount: { $exists: true } } },
      { $lookup: { from: this.rows.collection.name, localField: '_id', foreignField: 'registrationId', as: 'row' } },
      { $match: { row: { $size: 0 } } },
      { $limit: limit },
      { $project: { _id: 1 } },
    ]);
    const missing = ids.length ? await this.regs.find({ _id: { $in: ids.map((r) => r._id) } }).exec() : [];
    for (const m of missing) {
      const c = await this.competitions.findById(m.competitionId).lean();
      if (c) await this.record(m, c);
    }
    return missing.length;
  }

  /** Credits organizers for finished competitions (pending rows past `settleAfter`, competition not cancelled). Credit first, then flag. */
  async settleDue(now: Date): Promise<number> {
    // Only finished competitions pay out: a finished one can no longer be cancelled/refunded, so no double payout.
    // Filtered in the query, so unfinished competitions never fill the batch and hold back the rest.
    const waiting = await this.rows.distinct('competitionId', { status: 'pending', settleAfter: { $lte: now } });
    const finished = (await this.competitions.find({ _id: { $in: waiting }, status: CompetitionStatus.Finished }).select({ _id: 1 }).lean()).map((c) => c._id);
    const due = finished.length ? await this.rows.find({ status: 'pending', settleAfter: { $lte: now }, competitionId: { $in: finished } }).limit(500).exec() : [];
    let n = 0;
    for (const e of due) {
      const reg = await this.regs.findById(e.registrationId).lean();
      if (!reg) continue;
      if (reg.paymentStatus === 'refunded') {
        await this.voidFor(e.registrationId);
        continue;
      }
      if (reg.paymentStatus !== 'paid') continue;
      const ref = { type: 'competition_registration', id: String(e.registrationId) };
      if (e.toCoaches) {
        await this.shares.payFee('competition', { payerId: reg.athleteId, refId: ref.id, refType: ref.type, title: `مسابقه ${e.title}`, amount: e.gross }, e.ownerAmount);
      } else if (e.ownerAmount > 0) {
        await this.wallet.credit(e.ownerId, e.ownerAmount, {
          kind: WalletEntryKind.CompetitionEarning,
          description: `درآمد ثبت‌نام مسابقه «${e.title}»`,
          idempotencyKey: `competition-earning:${e.registrationId}:settle`,
          ref,
        });
      }
      if (!e.toCoaches) await this.revenue.record({ service: 'competition', ref, gross: e.gross, others: e.ownerAmount });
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
