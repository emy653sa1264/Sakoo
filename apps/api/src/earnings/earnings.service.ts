import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, type PipelineStage, Types } from 'mongoose';
import { WalletEntryKind, computeCommission, resolveCommissionPercent, splitGross } from '@seko/shared';
import type { EarningDto, EarningsOverviewDto, EarningsQuery, EarningsSummary, MyEarningsDto } from '@seko/shared';
import { Booking, type BookingDocument } from '../bookings/booking.schema.js';
import { Space } from '../spaces/space.schema.js';
import { WalletService } from '../wallet/wallet.service.js';
import { SettingsService } from '../settings/settings.module.js';
import { addDays, tehranInstant } from '../training/tehran.js';
import { RevenueService } from '../revenue/revenue.module.js';
import { CommissionOverride, SpaceEarning } from './earnings.schema.js';

const isDup = (e: unknown) => typeof e === 'object' && e !== null && (e as { code?: number }).code === 11000;

/** Tehran-day range (inclusive `from` and `to`) as a Mongo date filter. */
export function dateRange(q: { from?: string; to?: string }) {
  const r: { $gte?: Date; $lt?: Date } = {};
  if (q.from) r.$gte = tehranInstant(q.from, '00:00');
  if (q.to) r.$lt = tehranInstant(addDays(q.to, 1), '00:00');
  return r;
}

type Grouped = { _id: string; gross: number; commission: number; owner: number; n: number };

@Injectable()
export class EarningsService {
  private readonly log = new Logger(EarningsService.name);

  constructor(
    @InjectModel(SpaceEarning.name) private readonly earnings: Model<SpaceEarning>,
    @InjectModel(CommissionOverride.name) private readonly overrides: Model<CommissionOverride>,
    @InjectModel(Booking.name) private readonly bookings: Model<Booking>,
    @InjectModel(Space.name) private readonly spaces: Model<Space>,
    private readonly wallet: WalletService,
    private readonly settings: SettingsService,
    private readonly revenue: RevenueService,
  ) {}

  /** The commission for a booking being paid now: space override > owner override > platform setting. */
  async quote(b: { spaceId: Types.ObjectId; ownerId: Types.ObjectId; price: { finalPayable: number; originalPrice: number } }) {
    const [spaceO, ownerO, s] = await Promise.all([
      this.overrides.findOne({ scope: 'space', targetId: b.spaceId }).lean(),
      this.overrides.findOne({ scope: 'owner', targetId: b.ownerId }).lean(),
      this.settings.get(),
    ]);
    const commissionPercent = resolveCommissionPercent({ space: spaceO?.percent, owner: ownerO?.percent, platform: s.spaces.commissionPercent });
    const { commissionAmount, ownerEarning } = computeCommission({
      finalPayable: b.price.finalPayable,
      originalPrice: b.price.originalPrice,
      percent: commissionPercent,
      basis: s.spaces.commissionBasis,
    });
    return { commissionPercent, commissionAmount, ownerEarning, basis: s.spaces.commissionBasis as string };
  }

  /** The commission for a competition fee paid now: owner override > platform setting (Phase 9; same math and basis as bookings). */
  async quoteForOwner(ownerId: Types.ObjectId, amount: number) {
    const [ownerO, s] = await Promise.all([this.overrides.findOne({ scope: 'owner', targetId: ownerId }).lean(), this.settings.get()]);
    const commissionPercent = resolveCommissionPercent({
      owner: ownerO?.percent,
      platform: s.revenue.competitionCoachPercent === null ? s.spaces.commissionPercent : 100 - s.revenue.competitionCoachPercent,
    });
    // With an explicit rule the platform takes the ceiling, so the organizer gets exactly the floored percent of gross.
    if (!ownerO && s.revenue.competitionCoachPercent !== null) {
      const { coachAmount, platformAmount } = splitGross(amount, s.revenue.competitionCoachPercent);
      return { commissionPercent, commissionAmount: platformAmount, ownerEarning: coachAmount };
    }
    const { commissionAmount, ownerEarning } = computeCommission({ finalPayable: amount, originalPrice: amount, percent: commissionPercent, basis: s.spaces.commissionBasis });
    return { commissionPercent, commissionAmount, ownerEarning };
  }

  /** Writes the ledger row of a paid booking from the amounts stored on it. Idempotent (unique bookingId). */
  async record(paid: BookingDocument): Promise<void> {
    let { commissionPercent, commissionAmount, ownerEarning } = paid;
    let basis = (await this.settings.get()).spaces.commissionBasis as string;
    if (commissionPercent === undefined || commissionAmount === undefined || ownerEarning === undefined) {
      // A booking paid before Phase 5 (or whose payment step crashed): price it now and store it once.
      const q = await this.quote(paid);
      ({ commissionPercent, commissionAmount, ownerEarning, basis } = q);
      await this.bookings.updateOne({ _id: paid._id, commissionPercent: { $exists: false } }, { $set: { commissionPercent, commissionAmount, ownerEarning } });
      const stored = await this.bookings.findById(paid._id).lean();
      commissionPercent = stored!.commissionPercent!;
      commissionAmount = stored!.commissionAmount!;
      ownerEarning = stored!.ownerEarning!;
    }
    try {
      await this.earnings.updateOne(
        { bookingId: paid._id },
        {
          $setOnInsert: {
            bookingId: paid._id,
            ownerId: paid.ownerId,
            spaceId: paid.spaceId,
            spaceName: paid.spaceName,
            date: paid.date,
            start: paid.start,
            gross: paid.price.finalPayable,
            commissionPercent,
            commissionAmount,
            ownerAmount: ownerEarning,
            basis,
            status: 'pending',
            paidAt: paid.paidAt ?? new Date(),
            sessionEndsAt: paid.endsAt,
          },
        },
        { upsert: true },
      );
    } catch (e) {
      if (!isDup(e)) throw e; // a concurrent writer inserted the same booking's row
    }
  }

  /** A refund (> 0) before settlement voids the entry. After settlement nothing is reversed; it is only logged. */
  async voidForBooking(bookingId: Types.ObjectId): Promise<void> {
    const r = await this.earnings.updateOne({ bookingId, status: 'pending' }, { $set: { status: 'void', voidedAt: new Date() } });
    if (r.matchedCount) return;
    const row = await this.earnings.findOne({ bookingId }).lean();
    if (row?.status === 'settled') this.log.warn(`booking ${bookingId} was refunded after its earning was settled; the owner credit is not reversed`);
  }

  /** Paid bookings that have no ledger row yet (a crash between payment and the insert). */
  async recordMissing(limit = 200): Promise<number> {
    const missing = await this.bookings.aggregate<{ _id: Types.ObjectId }>([
      { $match: { paymentStatus: 'paid' } },
      { $lookup: { from: this.earnings.collection.name, localField: '_id', foreignField: 'bookingId', as: 'row' } },
      { $match: { row: { $size: 0 } } },
      { $limit: limit },
      { $project: { _id: 1 } },
    ]);
    for (const m of missing) {
      const b = await this.bookings.findById(m._id);
      if (b && b.paymentStatus === 'paid') await this.record(b);
    }
    return missing.length;
  }

  /**
   * Credits the owner for pending entries whose session has ended: paid bookings that were completed, or cancelled
   * late with no refund (the customer forfeited the money). Credit first with a per-booking idempotency key, then flag
   * the row, so a crash or a parallel run can never pay twice. Returns how many rows were settled.
   */
  async settleDue(now: Date): Promise<number> {
    // Ineligible bookings are left out by the query, so they never fill the batch and hold back the rest.
    const ready = await this.earnings.aggregate<{ _id: Types.ObjectId }>([
      { $match: { status: 'pending', sessionEndsAt: { $lte: now } } },
      { $lookup: { from: this.bookings.collection.name, localField: 'bookingId', foreignField: '_id', as: 'b' } },
      { $match: { $or: [{ 'b.paymentStatus': 'refunded' }, { 'b.paymentStatus': 'paid', 'b.status': { $in: ['completed', 'cancelled'] } }] } },
      { $limit: 500 },
      { $project: { _id: 1 } },
    ]);
    const due = ready.length ? await this.earnings.find({ _id: { $in: ready.map((r) => r._id) } }).exec() : [];
    let n = 0;
    for (const e of due) {
      const b = await this.bookings.findById(e.bookingId).lean();
      if (!b) continue;
      if (b.paymentStatus === 'refunded') {
        await this.voidForBooking(e.bookingId);
        continue;
      }
      const eligible = b.paymentStatus === 'paid' && (b.status === 'completed' || (b.status === 'cancelled' && !b.refundAmount));
      if (!eligible) continue;
      if (e.ownerAmount > 0) {
        await this.wallet.credit(e.ownerId, e.ownerAmount, {
          kind: WalletEntryKind.SpaceEarning,
          description: `درآمد رزرو «${e.spaceName}» (${e.date} ساعت ${e.start})`,
          idempotencyKey: `earning:${e.bookingId}:settle`,
          ref: { type: 'booking', id: String(e.bookingId) },
        });
      }
      const done = await this.earnings.updateOne({ _id: e._id, status: 'pending' }, { $set: { status: 'settled', settledAt: now } });
      if (done.modifiedCount) n++;
      await this.revenue.record({ service: 'space', ref: { type: 'booking', id: String(e.bookingId) }, gross: e.gross, others: e.ownerAmount });
    }
    return n;
  }

  // ── reads ──────────────────────────────────────────────────────────────

  private dto(e: SpaceEarning & { _id: Types.ObjectId }): EarningDto {
    return {
      id: String(e._id),
      bookingId: String(e.bookingId),
      spaceId: String(e.spaceId),
      spaceName: e.spaceName,
      date: e.date,
      start: e.start,
      gross: e.gross,
      commissionPercent: e.commissionPercent,
      commissionAmount: e.commissionAmount,
      ownerAmount: e.ownerAmount,
      status: e.status,
      paidAt: e.paidAt.toISOString(),
      ...(e.settledAt ? { settledAt: e.settledAt.toISOString() } : {}),
    };
  }

  async mine(ownerId: Types.ObjectId, q: EarningsQuery): Promise<MyEarningsDto> {
    const range = dateRange(q);
    const match: Record<string, unknown> = { ownerId, ...(Object.keys(range).length ? { paidAt: range } : {}) };
    const [rows, total, agg] = await Promise.all([
      this.earnings.find(match).sort({ paidAt: -1, _id: -1 }).skip((q.page - 1) * q.pageSize).limit(q.pageSize).lean(),
      this.earnings.countDocuments(match),
      this.earnings.aggregate<Grouped>([
        { $match: { ...match, status: { $ne: 'void' } } },
        { $group: { _id: '$status', gross: { $sum: '$gross' }, commission: { $sum: '$commissionAmount' }, owner: { $sum: '$ownerAmount' }, n: { $sum: 1 } } },
      ]),
    ]);
    const by = (s: string) => agg.find((a) => a._id === s);
    const summary: EarningsSummary = {
      gross: agg.reduce((x, a) => x + a.gross, 0),
      commissionPaid: agg.reduce((x, a) => x + a.commission, 0),
      pending: by('pending')?.owner ?? 0,
      settled: by('settled')?.owner ?? 0,
      bookings: agg.reduce((x, a) => x + a.n, 0),
    };
    return { summary, items: rows.map((r) => this.dto(r)), total, page: q.page, pageSize: q.pageSize };
  }

  /** Platform-wide totals by paid-date range; Phase 6 analytics reuses this. */
  async overview(q: { from?: string; to?: string }): Promise<EarningsOverviewDto> {
    const range = dateRange(q);
    const match: Record<string, unknown> = Object.keys(range).length ? { paidAt: range } : {};
    const live: PipelineStage[] = [{ $match: { ...match, status: { $ne: 'void' } } }];
    const [tot, voided, owners] = await Promise.all([
      this.earnings.aggregate<Grouped>([
        ...live,
        { $group: { _id: '$status', gross: { $sum: '$gross' }, commission: { $sum: '$commissionAmount' }, owner: { $sum: '$ownerAmount' }, n: { $sum: 1 } } },
      ]),
      this.earnings.countDocuments({ ...match, status: 'void' }),
      this.earnings.aggregate<{ _id: Types.ObjectId; n: number; gross: number; commission: number; owner: number }>([
        ...live,
        { $group: { _id: '$ownerId', n: { $sum: 1 }, gross: { $sum: '$gross' }, commission: { $sum: '$commissionAmount' }, owner: { $sum: '$ownerAmount' } } },
        { $sort: { gross: -1 } },
        { $limit: 50 },
      ]),
    ]);
    const names = new Map<string, string>();
    for (const s of await this.spaces.find({ ownerId: { $in: owners.map((o) => o._id) } }).select({ ownerId: 1, ownerName: 1, clubName: 1 }).lean()) {
      if (!names.has(String(s.ownerId))) names.set(String(s.ownerId), s.clubName ?? s.ownerName);
    }
    const sum = (k: 'gross' | 'commission' | 'owner' | 'n', s?: string) => tot.filter((a) => !s || a._id === s).reduce((x, a) => x + a[k], 0);
    return {
      ...(q.from ? { from: q.from } : {}),
      ...(q.to ? { to: q.to } : {}),
      gross: sum('gross'),
      commission: sum('commission'),
      commissionSettled: sum('commission', 'settled'),
      ownerPayouts: sum('owner', 'settled'),
      ownerPending: sum('owner', 'pending'),
      bookings: sum('n'),
      voided,
      byOwner: owners.map((o) => ({ ownerId: String(o._id), ownerName: names.get(String(o._id)) ?? '-', bookings: o.n, gross: o.gross, commission: o.commission, ownerAmount: o.owner })),
    };
  }
}
