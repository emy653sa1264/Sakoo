import { Controller, Get, Module, Query } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { type Connection, Types, isValidObjectId } from 'mongoose';
import { z } from 'zod';
import { CoachIncomeSources, percentOf, type CoachAnalyticsDto, type CoachIncomeSource } from '@seko/shared';
import { Roles } from '../auth/roles.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';
import { deliveredTotal, platformKept } from '../coach-share/coach-share.module.js';
import { RevenueService } from '../revenue/revenue.module.js';
import { SettingsService } from '../settings/settings.module.js';
import { JALALI_MONTHS, jalali, jalaliMonthStart, tehranDate, tehranInstant } from '../training/tehran.js';

const Q = z.object({ months: z.enum(['1', '3', '6', '12']).default('6') });
/** Wallet kinds that are income; top-ups, refunds and adjustments are not. */
const INCOME = ['tuition_income', 'course_earning', 'coach_share', 'shop_sale', 'space_earning', 'competition_earning', 'revenue_share', 'judge_fee'];

interface Entry {
  _id: Types.ObjectId;
  amount: number;
  kind: string;
  description: string;
  createdAt: Date;
  refType?: string;
  refId?: string;
}

function sourceOf(e: Entry, parents: Set<string>): CoachIncomeSource {
  if (e.kind === 'tuition_income') return 'tuition';
  if (e.kind === 'course_earning') return parents.has(e.refId ?? '') ? 'parents' : 'courses';
  if (e.kind === 'space_earning') return 'spaces';
  if (e.kind === 'competition_earning' || (e.kind === 'coach_share' && (e.refType === 'club_membership' || e.refType === 'competition_registration'))) return 'clubs';
  if (e.kind === 'shop_sale' || (e.kind === 'coach_share' && e.refType === 'order')) return 'store';
  return 'other';
}
const zero = () => Object.fromEntries(CoachIncomeSources.map((s) => [s, 0])) as Record<CoachIncomeSource, number>;

@Controller('coach/analytics')
@Roles('coach')
export class CoachAnalyticsController {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly settings: SettingsService,
    private readonly revenue: RevenueService,
  ) {}

  private col(name: string) {
    return this.connection.collection(name);
  }

  /** The gross of the purchase behind a credit and what the platform kept; null when unknown. */
  private async split(e: Entry): Promise<{ gross: number | null; platform: number | null }> {
    const unknown = { gross: null, platform: null };
    const id = e.refId;
    if (!id) return unknown;
    // The engine's own record; the look-ups below cover sales made before it existed. A seller's part is not the whole order.
    const row = e.refType && e.kind !== 'shop_sale' ? await this.revenue.find(e.refType, id) : null;
    if (row) return { gross: row.gross, platform: row.platform };
    if (!isValidObjectId(id)) return unknown;
    const oid = new Types.ObjectId(id);
    if (e.kind === 'tuition_income') {
      const r = await this.col('tuition_payments').findOne({ _id: oid });
      return r ? { gross: r.amount as number, platform: (r.amount as number) - e.amount } : unknown;
    }
    if (e.refType === 'course_enrollment') {
      const r = await this.col('course_enrollments').findOne({ _id: oid });
      return r ? { gross: r.price as number, platform: (r.price as number) - e.amount } : unknown;
    }
    if (e.kind === 'space_earning') {
      const r = await this.col('space_earnings').findOne({ bookingId: oid });
      return r ? { gross: r.gross as number, platform: r.commissionAmount as number } : unknown;
    }
    if (e.kind === 'competition_earning') {
      const r = await this.col('competition_earnings').findOne({ registrationId: oid });
      return r ? { gross: r.gross as number, platform: r.commissionAmount as number } : unknown;
    }
    if (e.refType === 'club_membership') {
      const r = await this.col('clubmemberships').findOne({ _id: oid });
      const gross = (r?.payment as { amount?: number } | undefined)?.amount;
      // The judges' share comes out of the platform's side.
      const judges = percentOf(gross ?? 0, (r?.judging as { percent?: number } | undefined)?.percent ?? (await this.settings.get()).revenue.clubJudgesPercent);
      return gross ? { gross, platform: gross - e.amount - judges } : unknown;
    }
    if (e.kind === 'coach_share' && e.refType === 'order') {
      const parts = (await this.col('orders').findOne({ _id: oid }))?.parts as Parameters<typeof platformKept>[0];
      return parts ? { gross: deliveredTotal(parts), platform: platformKept(parts) - e.amount } : unknown;
    }
    // A seller's own sales mix several parts and challenge refs are composite: only the coach's amount is certain.
    return unknown;
  }

  @Get()
  async get(@CurrentUser() user: UserDocument, @Query() query: unknown): Promise<CoachAnalyticsDto> {
    const count = Number(parse(Q, query).months);
    const today = tehranDate();
    const starts = Array.from({ length: count }, (_, i) => jalaliMonthStart(today, count - 1 - i));
    const from = tehranInstant(starts[0]!, '00:00');
    // shortcut: the whole range is summed in memory; move to an aggregation if one coach reaches many thousands of entries.
    const entries = (await this.col('wallet_entries')
      .find({ userId: user._id, amount: { $gt: 0 }, kind: { $in: INCOME }, createdAt: { $gte: from } })
      .sort({ createdAt: -1 })
      .toArray()) as unknown as Entry[];
    const months = starts.map((s) => ({ label: JALALI_MONTHS[jalali(s).m - 1]!, total: 0, bySource: zero() }));
    const bySource = zero();
    const sold = await this.col('revenue_ledger')
      .find({ service: 'parents', refId: { $in: entries.filter((e) => e.kind === 'course_earning').map((e) => e.refId ?? '') } }, { projection: { refId: 1 } })
      .toArray();
    const parents = new Set(sold.map((r) => r.refId as string));
    for (const e of entries) {
      const day = tehranDate(e.createdAt);
      const m = months[starts.filter((s) => day >= s).length - 1]!;
      const src = sourceOf(e, parents);
      m.bySource[src] += e.amount;
      m.total += e.amount;
      bySource[src] += e.amount;
    }
    const [activeStudents, newStudents, buyers] = await Promise.all([
      this.col('coach_links').countDocuments({ coachId: user._id, status: 'active' }),
      this.col('coach_links').countDocuments({ coachId: user._id, status: 'active', createdAt: { $gte: from } }),
      this.col('course_enrollments').distinct('userId', { coachId: user._id, paid: true }),
    ]);
    const transactions = await Promise.all(
      entries.slice(0, 50).map(async (e) => ({ id: String(e._id), at: e.createdAt.toISOString(), description: e.description, source: sourceOf(e, parents), coach: e.amount, ...(await this.split(e)) })),
    );
    return { total: months.reduce((n, m) => n + m.total, 0), bySource, months, activeStudents, newStudents, courseBuyers: buyers.length, transactions };
  }
}

@Module({ controllers: [CoachAnalyticsController] })
export class CoachAnalyticsModule {}
