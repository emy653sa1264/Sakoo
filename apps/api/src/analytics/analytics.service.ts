import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { type Connection, type PipelineStage, Types } from 'mongoose';
import {
  ANALYTICS_BOOKING_STATUS_LABEL,
  ANALYTICS_MAX_DAYS,
  EXPORT_ROW_CAP,
  toPersianDigits,
  type AnalyticsQuery,
  type AnalyticsRange,
  type CouponPerformanceRow,
  type FinancialAnalyticsDto,
  type FinancialSeriesPoint,
  type MarketingAnalyticsDto,
  type NamedCount,
} from '@seko/shared';
import { AppException } from '../common/errors.js';
import { ReferenceService } from '../reference/reference.service.js';
import { JALALI_MONTHS, addDays, isValidDate, jalali, tehranDate, tehranInstant } from '../training/tehran.js';
import type { Report } from './report.js';

const PAID = { $in: ['paid', 'refunded'] };
const TOP = 10;

export interface Ctx {
  range: AnalyticsRange;
  start: Date;
  end: Date;
  /** Booking-level filter (space set from sport/city/space/owner, owner, status). */
  filter: Record<string, unknown>;
  /** The same without the booking status, for funnel and offer statistics. */
  spaceFilter: Record<string, unknown>;
  query: AnalyticsQuery;
}

const oid = (s: string, name: string) => {
  if (!Types.ObjectId.isValid(s) || String(new Types.ObjectId(s)) !== s) throw new AppException('VALIDATION_ERROR', `${name}: شناسه معتبر نیست.`, 400);
  return new Types.ObjectId(s);
};
const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
const monthKey = (day: string) => {
  const j = jalali(day);
  return `${j.y}-${String(j.m).padStart(2, '0')}`;
};
const monthLabel = (day: string) => {
  const j = jalali(day);
  return `${JALALI_MONTHS[j.m - 1]} ${toPersianDigits(j.y)}`;
};
const dayLabel = (day: string) => {
  const j = jalali(day);
  return `${toPersianDigits(j.d)} ${JALALI_MONTHS[j.m - 1]}`;
};
const sum = <T>(rows: T[], f: (r: T) => number) => rows.reduce((s, r) => s + f(r), 0);
const rate = (a: number, b: number) => (b > 0 ? a / b : 0);

@Injectable()
export class AnalyticsService {
  constructor(
    @InjectConnection() private readonly db: Connection,
    private readonly ref: ReferenceService,
  ) {}

  private col = (name: string) => this.db.collection(name);

  /** Validates the query and resolves the Tehran range, granularity and the space/owner/status filter. */
  async context(q: AnalyticsQuery): Promise<Ctx> {
    for (const k of ['from', 'to'] as const) if (q[k] && !isValidDate(q[k])) throw new AppException('VALIDATION_ERROR', `${k}: تاریخ معتبر نیست.`, 400);
    const to = q.to ?? tehranDate();
    const from = q.from ?? addDays(to, -29);
    if (from > to) throw new AppException('VALIDATION_ERROR', 'تاریخ شروع باید قبل از پایان باشد.', 400);
    const days = dayDiff(from, to) + 1;
    if (days > ANALYTICS_MAX_DAYS) throw new AppException('VALIDATION_ERROR', 'بازه حداکثر ۲ سال است.', 400);
    const range: AnalyticsRange = { from, to, granularity: q.granularity ?? (days > 92 ? 'month' : 'day') };

    const spaceQuery: Record<string, unknown> = {};
    if (q.sportId) spaceQuery.sportId = q.sportId;
    if (q.cityId) spaceQuery.cityId = q.cityId;
    if (q.spaceId) spaceQuery._id = oid(q.spaceId, 'spaceId');
    const owner = q.ownerId ? oid(q.ownerId, 'ownerId') : undefined;
    if (owner) spaceQuery.ownerId = owner;
    const spaceFilter: Record<string, unknown> = {};
    if (Object.keys(spaceQuery).length) spaceFilter.spaceId = { $in: await this.col('spaces').distinct('_id', spaceQuery) };
    if (owner) spaceFilter.ownerId = owner;
    return {
      range,
      start: tehranInstant(from, '00:00'),
      end: tehranInstant(addDays(to, 1), '00:00'),
      filter: { ...spaceFilter, ...(q.status ? { status: q.status } : {}) },
      spaceFilter,
      query: q,
    };
  }

  private paidMatch(c: Ctx, extra: Record<string, unknown> = {}) {
    return { paymentStatus: PAID, paidAt: { $gte: c.start, $lt: c.end }, ...c.filter, ...extra };
  }

  private async ownerNames(ownerIds: Types.ObjectId[]) {
    const names = new Map<string, string>();
    const spaces = await this.col('spaces')
      .find({ ownerId: { $in: ownerIds } }, { projection: { ownerId: 1, ownerName: 1, clubName: 1 } })
      .toArray();
    for (const s of spaces) if (!names.has(String(s.ownerId))) names.set(String(s.ownerId), (s.clubName as string | undefined) ?? (s.ownerName as string));
    return names;
  }

  async financial(c: Ctx): Promise<FinancialAnalyticsDto> {
    const group = (id: unknown, extra: Record<string, unknown> = {}): PipelineStage => ({
      $group: {
        _id: id,
        bookings: { $sum: 1 },
        gross: { $sum: '$gross' },
        refunds: { $sum: '$ref' },
        commission: { $sum: '$commission' },
        ownerSettled: { $sum: '$ownerSettled' },
        ownerPending: { $sum: '$ownerPending' },
        club: { $sum: { $ifNull: ['$price.clubDiscount', 0] } },
        coupon: { $sum: { $ifNull: ['$price.couponDiscount', 0] } },
        ...extra,
      },
    });
    type G = { _id: unknown; bookings: number; gross: number; refunds: number; commission: number; ownerSettled: number; ownerPending: number; club: number; coupon: number };
    const [res] = await this.col('bookings')
      .aggregate<{ totals: G[]; days: G[]; spaces: (G & { name: string })[]; owners: G[] }>([
        { $match: this.paidMatch(c) },
        { $lookup: { from: 'space_earnings', localField: '_id', foreignField: 'bookingId', as: 'led', pipeline: [{ $project: { status: 1, ownerAmount: 1 } }] } },
        {
          $addFields: {
            led: { $arrayElemAt: ['$led', 0] },
            ref: { $ifNull: ['$refundAmount', 0] },
            gross: '$price.finalPayable',
          },
        },
        {
          $addFields: {
            commission: { $cond: [{ $gt: ['$ref', 0] }, 0, { $ifNull: ['$commissionAmount', 0] }] },
            ownerSettled: { $cond: [{ $eq: ['$led.status', 'settled'] }, '$led.ownerAmount', 0] },
            ownerPending: { $cond: [{ $eq: ['$led.status', 'pending'] }, '$led.ownerAmount', 0] },
            day: { $dateToString: { format: '%Y-%m-%d', date: '$paidAt', timezone: '+03:30' } },
          },
        },
        {
          $facet: {
            totals: [group(null)],
            days: [group('$day')],
            spaces: [group('$spaceId', { name: { $first: '$spaceName' } }), { $sort: { gross: -1, _id: 1 } }, { $limit: TOP }],
            owners: [group('$ownerId'), { $sort: { gross: -1, _id: 1 } }, { $limit: TOP }],
          },
        },
      ])
      .toArray();

    const t = res.totals[0];
    const gross = t?.gross ?? 0;
    const refunds = t?.refunds ?? 0;
    const commission = t?.commission ?? 0;
    const club = t?.club ?? 0;
    const coupon = t?.coupon ?? 0;

    const byDay = new Map(res.days.map((d) => [String(d._id), d]));
    const dayPoints: FinancialSeriesPoint[] = [];
    for (let d = c.range.from; d <= c.range.to; d = addDays(d, 1)) {
      const g = byDay.get(d);
      dayPoints.push({ key: d, label: dayLabel(d), bookings: g?.bookings ?? 0, gross: g?.gross ?? 0, refunds: g?.refunds ?? 0, commission: g?.commission ?? 0 });
    }
    let series = dayPoints;
    if (c.range.granularity === 'month') {
      const months = new Map<string, FinancialSeriesPoint>();
      for (const p of dayPoints) {
        const k = monthKey(p.key);
        const m = months.get(k) ?? { key: k, label: monthLabel(p.key), bookings: 0, gross: 0, refunds: 0, commission: 0 };
        m.bookings += p.bookings;
        m.gross += p.gross;
        m.refunds += p.refunds;
        m.commission += p.commission;
        months.set(k, m);
      }
      series = [...months.values()];
    }

    const spaceDocs = await this.col('spaces')
      .find({ _id: { $in: res.spaces.map((s) => s._id as Types.ObjectId) } }, { projection: { ownerName: 1, clubName: 1 } })
      .toArray();
    const spaceOwner = new Map(spaceDocs.map((s) => [String(s._id), (s.clubName as string | undefined) ?? (s.ownerName as string)]));
    const owners = await this.ownerNames(res.owners.map((o) => o._id as Types.ObjectId));

    return {
      range: c.range,
      kpis: {
        bookings: t?.bookings ?? 0,
        grossRevenue: gross,
        refunds,
        netRevenue: gross - refunds,
        platformCommission: commission,
        ownerPayoutsSettled: t?.ownerSettled ?? 0,
        ownerPayoutsPending: t?.ownerPending ?? 0,
        clubDiscount: club,
        couponDiscount: coupon,
        discountCost: club + coupon,
        netPlatformRevenue: commission - coupon,
      },
      series,
      topSpaces: res.spaces.map((s) => ({ spaceId: String(s._id), name: s.name, ownerName: spaceOwner.get(String(s._id)) ?? '-', bookings: s.bookings, gross: s.gross, commission: s.commission })),
      topOwners: res.owners.map((o) => ({ ownerId: String(o._id), name: owners.get(String(o._id)) ?? '-', bookings: o.bookings, gross: o.gross, commission: o.commission, ownerAmount: o.ownerSettled + o.ownerPending })),
    };
  }

  async marketing(c: Ctx): Promise<MarketingAnalyticsDto> {
    const net = { $subtract: ['$price.finalPayable', { $ifNull: ['$refundAmount', 0] }] };
    const bkFilter = (prefix: string) => Object.fromEntries(Object.entries(c.filter).map(([k, v]) => [`${prefix}${k}`, v]));

    const [redemptions, withCoupon, offerStatus, offerBookings, holds, paidByCustomer, spaceHours] = await Promise.all([
      this.col('coupon_redemptions')
        .aggregate<{ _id: Types.ObjectId; redemptions: number; discount: number; revenue: number }>([
          { $match: { createdAt: { $gte: c.start, $lt: c.end }, releasedAt: null } },
          { $lookup: { from: 'bookings', let: { b: { $convert: { input: '$bookingId', to: 'objectId', onError: null, onNull: null } } }, pipeline: [{ $match: { $expr: { $eq: ['$_id', '$$b'] } } }], as: 'bk' } },
          { $unwind: '$bk' },
          { $match: bkFilter('bk.') },
          {
            $group: {
              _id: '$couponId',
              redemptions: { $sum: 1 },
              discount: { $sum: { $cond: [{ $gt: ['$discount', 0] }, '$discount', { $ifNull: ['$bk.price.couponDiscount', 0] }] } },
              revenue: {
                $sum: {
                  $cond: [{ $in: ['$bk.paymentStatus', ['paid', 'refunded']] }, { $subtract: ['$bk.price.finalPayable', { $ifNull: ['$bk.refundAmount', 0] }] }, 0],
                },
              },
            },
          },
          { $sort: { redemptions: -1, _id: 1 } },
        ])
        .toArray(),
      this.col('bookings')
        .aggregate<{ n: number; discount: number }>([
          { $match: this.paidMatch(c, { 'price.couponDiscount': { $gt: 0 } }) },
          { $group: { _id: null, n: { $sum: 1 }, discount: { $sum: '$price.couponDiscount' } } },
        ])
        .toArray(),
      this.col('space_offers')
        .aggregate<{ _id: string; n: number }>([
          { $match: { createdAt: { $gte: c.start, $lt: c.end }, ...c.spaceFilter } },
          { $group: { _id: '$status', n: { $sum: 1 } } },
        ])
        .toArray(),
      this.col('bookings')
        .aggregate<{ n: number; discount: number; revenue: number }>([
          { $match: this.paidMatch(c, { offerId: { $exists: true } }) },
          { $group: { _id: null, n: { $sum: 1 }, discount: { $sum: { $ifNull: ['$price.clubDiscount', 0] } }, revenue: { $sum: net } } },
        ])
        .toArray(),
      this.col('bookings')
        .aggregate<{ _id: string; n: number }>([
          { $match: { createdAt: { $gte: c.start, $lt: c.end }, ...c.spaceFilter } },
          { $group: { _id: '$paymentStatus', n: { $sum: 1 } } },
        ])
        .toArray(),
      this.col('bookings')
        .aggregate<{ _id: Types.ObjectId; n: number }>([{ $match: this.paidMatch(c) }, { $group: { _id: '$customerId', n: { $sum: 1 } } }])
        .toArray(),
      this.col('bookings')
        .aggregate<{ _id: { spaceId: Types.ObjectId; hour: number }; n: number; revenue: number }>([
          { $match: this.paidMatch(c) },
          { $group: { _id: { spaceId: '$spaceId', hour: { $toInt: { $substrCP: ['$start', 0, 2] } } }, n: { $sum: 1 }, revenue: { $sum: net } } },
        ])
        .toArray(),
    ]);

    // Coupons: join the coupon documents for code, campaign and usage.
    const couponDocs = await this.col('coupons')
      .find({ _id: { $in: redemptions.map((r) => r._id) } })
      .toArray();
    const byCoupon = new Map(couponDocs.map((d) => [String(d._id), d]));
    const items: CouponPerformanceRow[] = redemptions.slice(0, 50).map((r) => {
      const d = byCoupon.get(String(r._id));
      const limit = (d?.totalUsageLimit as number | null | undefined) ?? null;
      const used = (d?.usedCount as number | undefined) ?? 0;
      return {
        couponId: String(r._id),
        code: (d?.code as string | undefined) ?? '-',
        campaignName: (d?.campaignName as string | undefined) ?? '-',
        status: (d?.status as string | undefined) ?? 'unknown',
        redemptions: r.redemptions,
        discount: r.discount,
        revenueImpact: r.revenue,
        usedCount: used,
        usageLimit: limit,
        usageRate: limit ? used / limit : null,
      };
    });

    const byStatus = Object.fromEntries(offerStatus.map((s) => [s._id, s.n]));
    const published = sum(offerStatus, (s) => s.n);
    const booked = byStatus.booked ?? 0;

    const holdTotal = sum(holds, (h) => h.n);
    const paid = sum(holds.filter((h) => h._id === 'paid' || h._id === 'refunded'), (h) => h.n);

    // New vs repeat: a customer is new when their first paid booking ever falls inside the range.
    const ids = paidByCustomer.map((p) => p._id);
    const firsts = ids.length
      ? await this.col('bookings')
          .aggregate<{ _id: Types.ObjectId; first: Date }>([{ $match: { paymentStatus: PAID, paidAt: { $exists: true }, customerId: { $in: ids } } }, { $group: { _id: '$customerId', first: { $min: '$paidAt' } } }])
          .toArray()
      : [];
    const firstAt = new Map(firsts.map((f) => [String(f._id), f.first]));
    const isNew = (id: Types.ObjectId) => (firstAt.get(String(id)) ?? c.start) >= c.start;
    const newOnes = paidByCustomer.filter((p) => isNew(p._id));
    const repeatOnes = paidByCustomer.filter((p) => !isNew(p._id));

    // By sport / city / hour.
    const spaces = await this.col('spaces')
      .find({ _id: { $in: [...new Set(spaceHours.map((s) => String(s._id.spaceId)))].map((s) => new Types.ObjectId(s)) } }, { projection: { sportId: 1, cityId: 1 } })
      .toArray();
    const meta = new Map(spaces.map((s) => [String(s._id), s as unknown as { sportId: string; cityId: string }]));
    const bySport = new Map<string, NamedCount>();
    const byCity = new Map<string, NamedCount>();
    const hours = Array.from({ length: 24 }, (_, hour) => ({ hour, bookings: 0, revenue: 0 }));
    const bump = (m: Map<string, NamedCount>, id: string, name: string, n: number, revenue: number) => {
      const e = m.get(id) ?? { id, name, bookings: 0, revenue: 0 };
      e.bookings += n;
      e.revenue += revenue;
      m.set(id, e);
    };
    for (const r of spaceHours) {
      const m = meta.get(String(r._id.spaceId));
      if (m) {
        bump(bySport, m.sportId, this.ref.disciplineName(m.sportId) ?? m.sportId, r.n, r.revenue);
        bump(byCity, m.cityId, this.ref.cityName(m.cityId) ?? m.cityId, r.n, r.revenue);
      }
      const h = hours[r._id.hour];
      if (h) {
        h.bookings += r.n;
        h.revenue += r.revenue;
      }
    }
    const ranked = (m: Map<string, NamedCount>) => [...m.values()].sort((a, b) => b.bookings - a.bookings || b.revenue - a.revenue || a.id.localeCompare(b.id));

    return {
      range: c.range,
      coupons: {
        redemptions: sum(redemptions, (r) => r.redemptions),
        discount: sum(redemptions, (r) => r.discount),
        revenueImpact: sum(redemptions, (r) => r.revenue),
        bookingsWithCoupon: withCoupon[0]?.n ?? 0,
        bookingsCouponDiscount: withCoupon[0]?.discount ?? 0,
        items,
      },
      offers: {
        published,
        booked,
        bookedRate: rate(booked, published),
        byStatus,
        bookings: offerBookings[0]?.n ?? 0,
        discountGiven: offerBookings[0]?.discount ?? 0,
        revenue: offerBookings[0]?.revenue ?? 0,
      },
      conversion: { holds: holdTotal, paid, rate: rate(paid, holdTotal), unpaid: holdTotal - paid },
      customers: {
        newCustomers: newOnes.length,
        repeatCustomers: repeatOnes.length,
        newBookings: sum(newOnes, (p) => p.n),
        repeatBookings: sum(repeatOnes, (p) => p.n),
      },
      bySport: ranked(bySport),
      byCity: ranked(byCity),
      byHour: hours,
    };
  }

  /* ---------- export reports ---------- */

  private subtitle(c: Ctx): string[] {
    const q = c.query;
    const lines = [`بازه: ${c.range.from} تا ${c.range.to}`];
    const f = [
      q.sportId && `رشته: ${this.ref.disciplineName(q.sportId) ?? q.sportId}`,
      q.cityId && `شهر: ${this.ref.cityName(q.cityId) ?? q.cityId}`,
      q.spaceId && `فضا: ${q.spaceId}`,
      q.ownerId && `مالک: ${q.ownerId}`,
      q.status && `وضعیت: ${ANALYTICS_BOOKING_STATUS_LABEL[q.status] ?? q.status}`,
    ].filter(Boolean) as string[];
    if (f.length) lines.push(`فیلترها: ${f.join('، ')}`);
    return lines;
  }

  async financialReport(c: Ctx): Promise<Report> {
    const d = await this.financial(c);
    const k = d.kpis;
    const detail = await this.col('bookings')
      .find(this.paidMatch(c))
      .sort({ paidAt: -1, _id: 1 })
      .limit(EXPORT_ROW_CAP + 1)
      .toArray();
    const truncated = detail.length > EXPORT_ROW_CAP;
    const rows = detail.slice(0, EXPORT_ROW_CAP);
    const owners = await this.ownerNames([...new Set(rows.map((r) => String(r.ownerId)))].map((s) => new Types.ObjectId(s)));
    const month = c.range.granularity === 'month';
    return {
      title: 'تحلیل مالی',
      subtitle: this.subtitle(c),
      truncated,
      sections: [
        {
          title: 'خلاصه',
          kpis: [
            { label: 'تعداد رزرو پرداخت‌شده', value: k.bookings, kind: 'int' },
            { label: 'درآمد ناخالص', value: k.grossRevenue, kind: 'money' },
            { label: 'بازپرداخت‌ها', value: k.refunds, kind: 'money' },
            { label: 'درآمد خالص', value: k.netRevenue, kind: 'money' },
            { label: 'کارمزد سکو', value: k.platformCommission, kind: 'money' },
            { label: 'سهم ارائه‌دهندگان (واریزشده)', value: k.ownerPayoutsSettled, kind: 'money' },
            { label: 'سهم ارائه‌دهندگان (در انتظار)', value: k.ownerPayoutsPending, kind: 'money' },
            { label: 'تخفیف باشگاه', value: k.clubDiscount, kind: 'money' },
            { label: 'تخفیف کوپن', value: k.couponDiscount, kind: 'money' },
            { label: 'هزینه کل تخفیف', value: k.discountCost, kind: 'money' },
            { label: 'درآمد خالص سکو', value: k.netPlatformRevenue, kind: 'money' },
          ],
        },
        {
          title: 'سری زمانی',
          columns: [{ header: month ? 'ماه' : 'روز' }, { header: 'رزرو', kind: 'int' }, { header: 'درآمد ناخالص', kind: 'money' }, { header: 'بازپرداخت', kind: 'money' }, { header: 'کارمزد', kind: 'money' }],
          rows: d.series.map((p) => [p.label, p.bookings, p.gross, p.refunds, p.commission]),
        },
        {
          title: 'برترین فضاها',
          columns: [{ header: 'فضا' }, { header: 'مالک' }, { header: 'رزرو', kind: 'int' }, { header: 'درآمد ناخالص', kind: 'money' }, { header: 'کارمزد', kind: 'money' }],
          rows: d.topSpaces.map((s) => [s.name, s.ownerName, s.bookings, s.gross, s.commission]),
        },
        {
          title: 'برترین مالکان',
          columns: [{ header: 'مالک' }, { header: 'رزرو', kind: 'int' }, { header: 'درآمد ناخالص', kind: 'money' }, { header: 'کارمزد', kind: 'money' }, { header: 'سهم مالک', kind: 'money' }],
          rows: d.topOwners.map((o) => [o.name, o.bookings, o.gross, o.commission, o.ownerAmount]),
        },
        {
          title: 'رزروها',
          xlsxOnly: true,
          columns: [
            { header: 'زمان پرداخت' }, { header: 'تاریخ جلسه' }, { header: 'ساعت' }, { header: 'فضا' }, { header: 'مالک' }, { header: 'مشتری' }, { header: 'وضعیت' },
            { header: 'مبلغ پرداختی', kind: 'money' }, { header: 'تخفیف باشگاه', kind: 'money' }, { header: 'تخفیف کوپن', kind: 'money' }, { header: 'کارمزد', kind: 'money' }, { header: 'سهم مالک', kind: 'money' }, { header: 'بازپرداخت', kind: 'money' },
          ],
          rows: rows.map((b) => [
            new Date((b.paidAt as Date).getTime() + 3.5 * 3_600_000).toISOString().slice(0, 16).replace('T', ' '),
            b.date as string,
            b.start as string,
            b.spaceName as string,
            owners.get(String(b.ownerId)) ?? '-',
            b.customerName as string,
            ANALYTICS_BOOKING_STATUS_LABEL[b.status as string] ?? (b.status as string),
            b.price.finalPayable,
            b.price.clubDiscount ?? 0,
            b.price.couponDiscount ?? 0,
            (b.refundAmount ?? 0) > 0 ? 0 : (b.commissionAmount ?? 0),
            (b.refundAmount ?? 0) > 0 ? 0 : (b.ownerEarning ?? 0),
            b.refundAmount ?? 0,
          ]),
        },
      ],
    };
  }

  async marketingReport(c: Ctx): Promise<Report> {
    const d = await this.marketing(c);
    const OFFER_STATUS: Record<string, string> = { active: 'فعال', paused: 'متوقف', expired: 'منقضی', booked: 'رزروشده' };
    return {
      title: 'تحلیل بازاریابی',
      subtitle: this.subtitle(c),
      sections: [
        {
          title: 'خلاصه',
          kpis: [
            { label: 'استفاده از کوپن', value: d.coupons.redemptions, kind: 'int' },
            { label: 'تخفیف کوپن', value: d.coupons.discount, kind: 'money' },
            { label: 'درآمد رزروهای کوپن‌دار', value: d.coupons.revenueImpact, kind: 'money' },
            { label: 'پیشنهادهای منتشرشده', value: d.offers.published, kind: 'int' },
            { label: 'پیشنهادهای رزروشده', value: d.offers.booked, kind: 'int' },
            { label: 'تخفیف پیشنهادها', value: d.offers.discountGiven, kind: 'money' },
            { label: 'رزرو آغازشده', value: d.conversion.holds, kind: 'int' },
            { label: 'رزرو پرداخت‌شده', value: d.conversion.paid, kind: 'int' },
            { label: 'نرخ تبدیل', value: d.conversion.rate, kind: 'percent' },
            { label: 'مشتری جدید', value: d.customers.newCustomers, kind: 'int' },
            { label: 'مشتری تکراری', value: d.customers.repeatCustomers, kind: 'int' },
          ],
        },
        {
          title: 'کوپن‌ها',
          columns: [{ header: 'کد' }, { header: 'کمپین' }, { header: 'استفاده', kind: 'int' }, { header: 'تخفیف', kind: 'money' }, { header: 'درآمد رزروها', kind: 'money' }, { header: 'نرخ مصرف', kind: 'percent' }],
          rows: d.coupons.items.map((i) => [i.code, i.campaignName, i.redemptions, i.discount, i.revenueImpact, i.usageRate ?? '-']),
        },
        {
          title: 'پیشنهادها',
          columns: [{ header: 'وضعیت' }, { header: 'تعداد', kind: 'int' }],
          rows: Object.entries(d.offers.byStatus).map(([s, n]) => [OFFER_STATUS[s] ?? s, n]),
        },
        {
          title: 'ساعت',
          columns: [{ header: 'ساعت' }, { header: 'رزرو', kind: 'int' }, { header: 'درآمد', kind: 'money' }],
          rows: d.byHour.filter((h) => h.bookings > 0).map((h) => [`${String(h.hour).padStart(2, '0')}:00`, h.bookings, h.revenue]),
        },
        {
          title: 'رشته',
          columns: [{ header: 'رشته' }, { header: 'رزرو', kind: 'int' }, { header: 'درآمد', kind: 'money' }],
          rows: d.bySport.map((s) => [s.name, s.bookings, s.revenue]),
        },
        {
          title: 'شهر',
          columns: [{ header: 'شهر' }, { header: 'رزرو', kind: 'int' }, { header: 'درآمد', kind: 'money' }],
          rows: d.byCity.map((s) => [s.name, s.bookings, s.revenue]),
        },
      ],
    };
  }
}
