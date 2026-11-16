import { Controller, Get, Query } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import { z } from 'zod';
import { toPersianDigits } from '@seko/shared';
import { Roles } from '../auth/roles.decorator.js';
import { parse } from '../common/zod.js';
import { AppException } from '../common/errors.js';
import { JALALI_MONTHS, addDays, isValidDate, jalali, jalaliMonthStart, tehranDate, tehranInstant } from '../training/tehran.js';

const DateStr = z.string().refine(isValidDate, 'تاریخ معتبر نیست.');
const RangeQuery = z.object({
  from: DateStr.optional(),
  to: DateStr.optional(),
  /** Alternative to `from`: this many Jalali months ending with the month of `to`. */
  months: z.coerce.number().int().min(1).max(24).optional(),
});
const MAX_DAYS = 731;

const SERIES_FIELDS = [
  'registrations',
  'newUsers',
  'tuition',
  'shop',
  'topups',
  'withdrawalsPaid',
  'memberships',
  'certificates',
] as const;
type SeriesField = (typeof SERIES_FIELDS)[number];
type SeriesPoint = { key: string; year: number; month: number; label: string } & Record<SeriesField, number>;

interface DayRow {
  _id: { day: string; role?: string; status?: string };
  n: number;
  amount: number;
}

const monthKey = (day: string) => {
  const j = jalali(day);
  return `${j.y}-${String(j.m).padStart(2, '0')}`;
};
const PAID_ORDER = ['paid', 'processing', 'shipped', 'delivered'];

/** Platform statistics over a Tehran date range, bucketed by Jalali month. */
@Controller('admin/reports')
@Roles('super_admin')
export class AdminReportsController {
  constructor(@InjectConnection() private readonly db: Connection) {}

  /** Count and amount per Tehran day of documents whose `field` falls in [start, end). */
  private byDay(collection: string, field: string, start: Date, end: Date, match: Record<string, unknown> = {}, amount?: string, extra: Record<string, string> = {}) {
    return this.db
      .collection(collection)
      .aggregate<DayRow>([
        { $match: { ...match, [field]: { $gte: start, $lt: end } } },
        {
          $group: {
            _id: { day: { $dateToString: { format: '%Y-%m-%d', date: `$${field}`, timezone: '+03:30' } }, ...extra },
            n: { $sum: 1 },
            amount: { $sum: amount ? `$${amount}` : 0 },
          },
        },
      ])
      .toArray();
  }

  /** Distinct users with a sign-in on any Tehran day in [from, to]. */
  private async activeUsers(from: string, to: string): Promise<number> {
    const [row] = await this.db
      .collection('login_days')
      .aggregate<{ n: number }>([{ $match: { day: { $gte: from, $lte: to } } }, { $group: { _id: '$userId' } }, { $count: 'n' }])
      .toArray();
    return row?.n ?? 0;
  }

  @Get()
  async report(@Query() query: unknown) {
    const q = parse(RangeQuery, query);
    const today = tehranDate();
    const to = q.to ?? today;
    const from = q.from ?? jalaliMonthStart(to, (q.months ?? 6) - 1);
    if (from > to) throw new AppException('VALIDATION_ERROR', 'تاریخ شروع باید پیش از تاریخ پایان باشد.', 400);
    const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
    if (days > MAX_DAYS) throw new AppException('VALIDATION_ERROR', 'بازهٔ گزارش حداکثر ۲۴ ماه است.', 400);
    const start = tehranInstant(from, '00:00');
    const end = tehranInstant(addDays(to, 1), '00:00');

    const [regs, newUsers, tuition, shop, topups, wReq, wPaid, memberships, certificates, activeUsers] = await Promise.all([
      this.byDay('applications', 'submittedAt', start, end, {}, undefined, { role: '$role', status: '$status' }),
      this.byDay('users', 'createdAt', start, end),
      // The coach finance page's source: every paid fee credits the coach exactly one `tuition_income` entry.
      this.byDay('wallet_entries', 'createdAt', start, end, { kind: 'tuition_income' }, 'amount'),
      this.byDay('orders', 'paidAt', start, end, { status: { $in: PAID_ORDER } }, 'total'),
      this.byDay('wallet_entries', 'createdAt', start, end, { kind: 'topup' }, 'amount'),
      this.byDay('withdrawals', 'createdAt', start, end, {}, 'amount'),
      this.byDay('withdrawals', 'decidedAt', start, end, { status: 'approved' }, 'amount'),
      this.byDay('clubmemberships', 'createdAt', start, end),
      this.byDay('certificates', 'issuedAt', start, end),
      this.activeUsers(from, to),
    ]);

    // Jalali months covering the range, oldest first.
    const series: SeriesPoint[] = [];
    const index = new Map<string, SeriesPoint>();
    for (let m = jalaliMonthStart(from); m <= to; m = jalaliMonthStart(addDays(m, 31))) {
      const j = jalali(m);
      const key = monthKey(m);
      const p = { key, year: j.y, month: j.m, label: `${JALALI_MONTHS[j.m - 1]} ${toPersianDigits(String(j.y))}` } as SeriesPoint;
      SERIES_FIELDS.forEach((f) => (p[f] = 0));
      series.push(p);
      index.set(key, p);
    }
    const add = (rows: DayRow[], field: SeriesField, useAmount: boolean) => {
      for (const r of rows) {
        const p = index.get(monthKey(r._id.day));
        if (p) p[field] += useAmount ? r.amount : r.n;
      }
    };
    add(regs, 'registrations', false);
    add(newUsers, 'newUsers', false);
    add(tuition, 'tuition', true);
    add(shop, 'shop', true);
    add(topups, 'topups', true);
    add(wPaid, 'withdrawalsPaid', true);
    add(memberships, 'memberships', false);
    add(certificates, 'certificates', false);

    const sum = (rows: DayRow[]) => ({ count: rows.reduce((s, r) => s + r.n, 0), amount: rows.reduce((s, r) => s + r.amount, 0) });
    const byRole: Record<string, number> = {};
    const byStatus: Record<string, number> = {};
    const byRoleStatus: Record<string, Record<string, number>> = {};
    for (const r of regs) {
      const role = r._id.role ?? 'unknown';
      const status = r._id.status ?? 'unknown';
      byRole[role] = (byRole[role] ?? 0) + r.n;
      byStatus[status] = (byStatus[status] ?? 0) + r.n;
      (byRoleStatus[role] ??= {})[status] = (byRoleStatus[role][status] ?? 0) + r.n;
    }

    return {
      from,
      to,
      totals: {
        registrations: { total: sum(regs).count, byRole, byStatus, byRoleStatus },
        newUsers: sum(newUsers).count,
        activeUsers,
        tuition: sum(tuition),
        shop: sum(shop),
        topups: sum(topups),
        withdrawalsRequested: sum(wReq),
        withdrawalsPaid: sum(wPaid),
        memberships: sum(memberships).count,
        certificates: sum(certificates).count,
      },
      series,
    };
  }
}
