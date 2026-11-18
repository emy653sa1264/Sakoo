import ExcelJS from 'exceljs';
import { Types } from 'mongoose';
import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth, newUser } from './helpers.js';

const oid = () => new Types.ObjectId();
const Z = (s: string) => new Date(s);
const binary = (res: { on: (e: string, f: (c: Buffer) => void) => void }, cb: (e: Error | null, b: Buffer) => void) => {
  const chunks: Buffer[] = [];
  res.on('data', (c) => chunks.push(Buffer.from(c)));
  res.on('end', () => cb(null, Buffer.concat(chunks)));
};

describe('phase 6: analytics', () => {
  let t: TestApp;
  let admin: string;
  const O1 = oid(); // club manager
  const O2 = oid(); // coach
  const S1 = oid(); // taekwondo, shiraz
  const S2 = oid(); // karate, tehran
  const C1 = oid(), C2 = oid(), C3 = oid(), C4 = oid();
  const K1 = oid();
  const B: Record<string, Types.ObjectId> = {};

  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });

  const space = (_id: Types.ObjectId, ownerId: Types.ObjectId, name: string, sportId: string, cityId: string, ownerName: string, clubName?: string) => ({
    _id, ownerId, ownerKind: clubName ? 'club' : 'coach', ownerName, ...(clubName ? { clubName } : {}), name, sportId, provinceId: 'x', cityId, status: 'published', basePrice: 300000,
  });
  type BK = { k: string; space: Types.ObjectId; owner: Types.ObjectId; cust: Types.ObjectId; paidAt?: string; createdAt: string; orig: number; club?: number; coupon?: number; final: number; status: string; pay: string; start: string; refund?: number; commission?: number; offerId?: Types.ObjectId };
  const booking = (b: BK) => {
    const _id = (B[b.k] = oid());
    return {
      _id, spaceId: b.space, spaceName: b.space.equals(S1) ? 'سالن تاتامی' : 'سالن کاراته', ownerId: b.owner, customerId: b.cust, customerName: 'مشتری', date: '2026-10-20', start: b.start, end: '23:00', durationMinutes: 60,
      startsAt: Z('2026-10-20T10:00:00Z'), endsAt: Z('2026-10-20T11:00:00Z'),
      price: { originalPrice: b.orig, clubDiscount: b.club ?? 0, couponDiscount: b.coupon ?? 0, totalDiscount: (b.club ?? 0) + (b.coupon ?? 0), finalPayable: b.final },
      status: b.status, paymentStatus: b.pay, ...(b.paidAt ? { paidAt: Z(b.paidAt) } : {}), createdAt: Z(b.createdAt), updatedAt: Z(b.createdAt),
      ...(b.refund ? { refundAmount: b.refund } : {}), ...(b.commission !== undefined ? { commissionPercent: 10, commissionAmount: b.commission, ownerEarning: b.final - b.commission } : {}),
      ...(b.offerId ? { offerId: b.offerId } : {}),
    };
  };
  const ledger = (k: string, spaceId: Types.ObjectId, ownerId: Types.ObjectId, gross: number, commission: number, status: string, paidAt: string) => ({
    bookingId: B[k], ownerId, spaceId, spaceName: 's', date: '2026-10-20', start: '10:00', gross, commissionPercent: 10, commissionAmount: commission, ownerAmount: gross - commission, basis: 'final_price', status, paidAt: Z(paidAt), sessionEndsAt: Z(paidAt),
  });

  const get = (path: string, token = admin) => t.http().get(`/api/v1/admin/analytics/${path}`).set(auth(token));
  const RANGE = 'from=2026-10-10&to=2026-10-12';

  beforeEach(async () => {
    await t.reset();
    admin = (await adminLogin(t)).token;
    const db = t.mongo;
    for (const k of Object.keys(B)) delete B[k];
    await db.collection('spaces').insertMany([
      space(S1, O1, 'سالن تاتامی', 'taekwondo', 'fars-shiraz', 'رضا آرین', 'باشگاه آرین'),
      space(S2, O2, 'سالن کاراته', 'karate', 'tehran-tehran', 'مربی سارا'),
    ]);
    const offerA = oid();
    const rows = [
      // B1: plain paid, settled; 10:30 Tehran on Oct 10
      booking({ k: 'B1', space: S1, owner: O1, cust: C1, paidAt: '2026-10-10T07:00:00Z', createdAt: '2026-10-10T06:55:00Z', orig: 300000, final: 300000, status: 'completed', pay: 'paid', start: '10:00', commission: 30000 }),
      // B2: club offer, paid 00:15 Tehran on Oct 11 (= 20:45Z Oct 10)
      booking({ k: 'B2', space: S1, owner: O1, cust: C2, paidAt: '2026-10-10T20:45:00Z', createdAt: '2026-10-10T20:40:00Z', orig: 300000, club: 60000, final: 240000, status: 'confirmed', pay: 'paid', start: '18:00', commission: 24000, offerId: offerA }),
      // B3: coupon, karate, repeat customer C1
      booking({ k: 'B3', space: S2, owner: O2, cust: C1, paidAt: '2026-10-12T08:00:00Z', createdAt: '2026-10-12T07:55:00Z', orig: 500000, coupon: 50000, final: 450000, status: 'confirmed', pay: 'paid', start: '18:00', commission: 45000 }),
      // B4: refunded
      booking({ k: 'B4', space: S1, owner: O1, cust: C3, paidAt: '2026-10-11T09:00:00Z', createdAt: '2026-10-11T08:55:00Z', orig: 300000, final: 300000, status: 'cancelled', pay: 'refunded', start: '12:00', refund: 300000, commission: 30000 }),
      // B5: late cancellation without refund, last second of Oct 12 Tehran
      booking({ k: 'B5', space: S1, owner: O1, cust: C4, paidAt: '2026-10-12T20:29:59Z', createdAt: '2026-10-12T20:24:00Z', orig: 300000, final: 300000, status: 'cancelled', pay: 'paid', start: '08:00', commission: 30000 }),
      // B6: unpaid hold (conversion only)
      booking({ k: 'B6', space: S1, owner: O1, cust: C2, createdAt: '2026-10-11T10:00:00Z', orig: 300000, final: 300000, status: 'pending', pay: 'unpaid', start: '14:00' }),
      // B7: first-ever paid booking of C1, before the range
      booking({ k: 'B7', space: S1, owner: O1, cust: C1, paidAt: '2026-09-01T07:00:00Z', createdAt: '2026-09-01T06:55:00Z', orig: 300000, final: 300000, status: 'completed', pay: 'paid', start: '10:00', commission: 30000 }),
      // B9: one second after Oct 12 in Tehran
      booking({ k: 'B9', space: S1, owner: O1, cust: C4, paidAt: '2026-10-12T20:30:00Z', createdAt: '2026-10-12T20:30:00Z', orig: 111000, final: 111000, status: 'confirmed', pay: 'paid', start: '09:00', commission: 11100 }),
    ];
    await db.collection('bookings').insertMany(rows);
    await db.collection('space_earnings').insertMany([
      ledger('B1', S1, O1, 300000, 30000, 'settled', '2026-10-10T07:00:00Z'),
      ledger('B2', S1, O1, 240000, 24000, 'pending', '2026-10-10T20:45:00Z'),
      ledger('B3', S2, O2, 450000, 45000, 'pending', '2026-10-12T08:00:00Z'),
      ledger('B4', S1, O1, 300000, 30000, 'void', '2026-10-11T09:00:00Z'),
      ledger('B5', S1, O1, 300000, 30000, 'pending', '2026-10-12T20:29:59Z'),
    ]);
    await db.collection('coupons').insertOne({ _id: K1, code: 'SEKO10', campaignName: 'پاییزی', status: 'active', usedCount: 1, totalUsageLimit: 10, discountType: 'percentage', discountValue: 10 });
    await db.collection('coupon_redemptions').insertMany([
      { couponId: K1, bookingId: String(B.B3), customerId: C1, discount: 50000, releasedAt: null, createdAt: Z('2026-10-12T07:55:00Z') },
      { couponId: K1, bookingId: String(B.B6), customerId: C2, discount: 30000, releasedAt: Z('2026-10-11T10:20:00Z'), createdAt: Z('2026-10-11T10:00:00Z') },
    ]);
    await db.collection('space_offers').insertMany([
      { _id: offerA, spaceId: S1, ownerId: O1, date: '2026-10-20', start: '18:00', end: '19:00', units: 1, originalPrice: 300000, discountPercent: 20, discountAmount: 60000, finalPrice: 240000, expiresAt: Z('2026-10-20T00:00:00Z'), status: 'booked', createdAt: Z('2026-10-10T09:00:00Z') },
      { spaceId: S1, ownerId: O1, date: '2026-10-21', start: '18:00', end: '19:00', units: 1, originalPrice: 300000, discountPercent: 10, discountAmount: 30000, finalPrice: 270000, expiresAt: Z('2026-10-21T00:00:00Z'), status: 'active', createdAt: Z('2026-10-10T10:00:00Z') },
      { spaceId: S2, ownerId: O2, date: '2026-10-22', start: '18:00', end: '19:00', units: 1, originalPrice: 500000, discountPercent: 10, discountAmount: 50000, finalPrice: 450000, expiresAt: Z('2026-10-22T00:00:00Z'), status: 'expired', createdAt: Z('2026-10-11T10:00:00Z') },
    ]);
  });

  describe('access', () => {
    it('is super admin only: 401 anonymous, 403 other roles, on every endpoint', async () => {
      const user = await newUser(t, '09121234567');
      for (const p of ['financial', 'marketing', 'financial/export.xlsx', 'financial/export.pdf', 'marketing/export.xlsx', 'marketing/export.pdf']) {
        await t.http().get(`/api/v1/admin/analytics/${p}?${RANGE}`).expect(401);
        await get(`${p}?${RANGE}`, user).expect(403);
      }
    });
    it('validates filters (400)', async () => {
      await get('financial?from=2026-13-40').expect(400);
      await get('financial?from=2026-10-12&to=2026-10-10').expect(400);
      await get('financial?from=2020-01-01&to=2026-10-10').expect(400);
      await get('financial?status=bogus').expect(400);
      await get('financial?spaceId=not-an-id').expect(400);
    });
  });

  describe('financial', () => {
    it('aggregates gross, refunds, commission, payouts and discounts (refunded, cancelled, offer, coupon)', async () => {
      const r = await get(`financial?${RANGE}`).expect(200);
      expect(r.body.range).toEqual({ from: '2026-10-10', to: '2026-10-12', granularity: 'day' });
      expect(r.body.kpis).toEqual({
        bookings: 5,
        grossRevenue: 1_590_000,
        refunds: 300_000,
        netRevenue: 1_290_000,
        platformCommission: 129_000, // B4 refunded: excluded
        ownerPayoutsSettled: 270_000,
        ownerPayoutsPending: 891_000, // 216000 + 405000 + 270000; the void row counts nowhere
        clubDiscount: 60_000,
        couponDiscount: 50_000,
        discountCost: 110_000,
        netPlatformRevenue: 79_000,
      });
    });

    it('daily series is zero-filled and uses Tehran days (00:15 Tehran lands on the next day)', async () => {
      const r = await get(`financial?${RANGE}`).expect(200);
      expect(r.body.series.map((p: { key: string }) => p.key)).toEqual(['2026-10-10', '2026-10-11', '2026-10-12']);
      expect(r.body.series.map((p: { gross: number }) => p.gross)).toEqual([300_000, 540_000, 750_000]);
      expect(r.body.series[1]).toMatchObject({ bookings: 2, refunds: 300_000, commission: 24_000 });
    });

    it('Tehran day boundaries are inclusive at 00:00:00 and 23:59:59 and exclusive after', async () => {
      const one = await get('financial?from=2026-10-11&to=2026-10-11').expect(200);
      expect(one.body.kpis.grossRevenue).toBe(540_000); // B2 (00:15) + B4
      const first = await get('financial?from=2026-10-10&to=2026-10-10').expect(200);
      expect(first.body.kpis.grossRevenue).toBe(300_000); // not B2
      const last = await get('financial?from=2026-10-12&to=2026-10-12').expect(200);
      expect(last.body.kpis.grossRevenue).toBe(750_000); // B5 at 23:59:59 in, B9 at 00:00:00 out
      const next = await get('financial?from=2026-10-13&to=2026-10-13').expect(200);
      expect(next.body.kpis.grossRevenue).toBe(111_000);
    });

    it('monthly granularity buckets by Jalali month', async () => {
      const r = await get('financial?from=2026-09-01&to=2026-10-12&granularity=month').expect(200);
      expect(r.body.range.granularity).toBe('month');
      expect(r.body.series.reduce((s: number, p: { gross: number }) => s + p.gross, 0)).toBe(1_890_000);
      expect(r.body.series.length).toBeGreaterThanOrEqual(2);
      expect(r.body.series[0].label).toMatch(/شهریور|مهر/);
    });

    it('top spaces and owners', async () => {
      const r = await get(`financial?${RANGE}`).expect(200);
      expect(r.body.topSpaces[0]).toMatchObject({ spaceId: String(S1), name: 'سالن تاتامی', ownerName: 'باشگاه آرین', bookings: 4, gross: 1_140_000, commission: 84_000 });
      expect(r.body.topSpaces[1]).toMatchObject({ spaceId: String(S2), gross: 450_000 });
      // owner amount = non-void ledger rows: B1 270000 + B2 216000 + B5 270000
      expect(r.body.topOwners[0]).toMatchObject({ ownerId: String(O1), name: 'باشگاه آرین', bookings: 4, gross: 1_140_000, ownerAmount: 756_000 });
      expect(r.body.topOwners[1]).toMatchObject({ ownerId: String(O2), name: 'مربی سارا', gross: 450_000 });
    });

    it('filters: sport, city, space, owner, status', async () => {
      expect((await get(`financial?${RANGE}&sportId=karate`)).body.kpis.grossRevenue).toBe(450_000);
      expect((await get(`financial?${RANGE}&cityId=fars-shiraz`)).body.kpis.grossRevenue).toBe(1_140_000);
      expect((await get(`financial?${RANGE}&spaceId=${S2}`)).body.kpis).toMatchObject({ grossRevenue: 450_000, couponDiscount: 50_000, bookings: 1 });
      expect((await get(`financial?${RANGE}&ownerId=${O1}`)).body.kpis.grossRevenue).toBe(1_140_000);
      const cancelled = (await get(`financial?${RANGE}&status=cancelled`)).body.kpis;
      expect(cancelled).toMatchObject({ bookings: 2, grossRevenue: 600_000, refunds: 300_000, platformCommission: 30_000 });
      expect((await get(`financial?${RANGE}&sportId=karate&cityId=fars-shiraz`)).body.kpis.bookings).toBe(0);
    });

    it('empty result is all zeros with a zero-filled series', async () => {
      const r = await get('financial?from=2026-01-01&to=2026-01-03').expect(200);
      expect(r.body.kpis.grossRevenue).toBe(0);
      expect(r.body.series).toHaveLength(3);
      expect(r.body.topSpaces).toEqual([]);
    });

    it('defaults to the last 30 Tehran days', async () => {
      const r = await get('financial').expect(200);
      expect(r.body.series).toHaveLength(30);
    });
  });

  describe('marketing', () => {
    it('coupon performance from redemptions (released ones ignored) and stored booking discounts', async () => {
      const r = await get(`marketing?${RANGE}`).expect(200);
      expect(r.body.coupons).toMatchObject({ redemptions: 1, discount: 50_000, revenueImpact: 450_000, bookingsWithCoupon: 1, bookingsCouponDiscount: 50_000 });
      expect(r.body.coupons.items).toEqual([
        { couponId: String(K1), code: 'SEKO10', campaignName: 'پاییزی', status: 'active', redemptions: 1, discount: 50_000, revenueImpact: 450_000, usedCount: 1, usageLimit: 10, usageRate: 0.1 },
      ]);
    });

    it('handles missing redemption data: stored booking discounts still counted', async () => {
      await t.mongo.collection('coupon_redemptions').deleteMany({});
      const r = await get(`marketing?${RANGE}`).expect(200);
      expect(r.body.coupons).toMatchObject({ redemptions: 0, items: [], bookingsWithCoupon: 1, bookingsCouponDiscount: 50_000 });
    });

    it('offer performance: published vs booked and discount given', async () => {
      const r = await get(`marketing?${RANGE}`).expect(200);
      expect(r.body.offers.published).toBe(3);
      expect(r.body.offers.booked).toBe(1);
      expect(r.body.offers.bookedRate).toBeCloseTo(1 / 3, 5);
      expect(r.body.offers.byStatus).toEqual({ booked: 1, active: 1, expired: 1 });
      expect(r.body.offers).toMatchObject({ bookings: 1, discountGiven: 60_000, revenue: 240_000 });
    });

    it('conversion: holds created to paid (ignores the status filter)', async () => {
      const r = await get(`marketing?${RANGE}`).expect(200);
      expect(r.body.conversion).toMatchObject({ holds: 6, paid: 5, unpaid: 1 });
      expect(r.body.conversion.rate).toBeCloseTo(5 / 6, 5);
    });

    it('new vs repeat customers use the global first paid booking', async () => {
      const r = await get(`marketing?${RANGE}`).expect(200);
      expect(r.body.customers).toEqual({ newCustomers: 3, repeatCustomers: 1, newBookings: 3, repeatBookings: 2 });
    });

    it('bookings by sport, city and hour (revenue net of refunds)', async () => {
      const r = await get(`marketing?${RANGE}`).expect(200);
      expect(r.body.bySport).toEqual([
        { id: 'taekwondo', name: expect.any(String), bookings: 4, revenue: 840_000 },
        { id: 'karate', name: expect.any(String), bookings: 1, revenue: 450_000 },
      ]);
      expect(r.body.byCity.map((c: { id: string; bookings: number }) => [c.id, c.bookings])).toEqual([['fars-shiraz', 4], ['tehran-tehran', 1]]);
      expect(r.body.byHour).toHaveLength(24);
      expect(r.body.byHour[18]).toEqual({ hour: 18, bookings: 2, revenue: 690_000 });
      expect(r.body.byHour[3]).toEqual({ hour: 3, bookings: 0, revenue: 0 });
    });

    it('filters apply (sport karate)', async () => {
      const r = await get(`marketing?${RANGE}&sportId=karate`).expect(200);
      expect(r.body.coupons.redemptions).toBe(1);
      expect(r.body.offers.published).toBe(1);
      expect(r.body.bySport).toHaveLength(1);
      const s1 = await get(`marketing?${RANGE}&sportId=taekwondo`).expect(200);
      expect(s1.body.coupons).toMatchObject({ redemptions: 0, items: [] });
      expect(s1.body.offers.published).toBe(2);
    });
  });

  describe('exports', () => {
    const fetchBin = (p: string) => t.http().get(`/api/v1/admin/analytics/${p}?${RANGE}`).set(auth(admin)).buffer(true).parse(binary as never);

    it('financial .xlsx is a valid workbook with Persian headers and the numbers', async () => {
      const res = await fetchBin('financial/export.xlsx').expect(200);
      expect(res.headers['content-type']).toContain('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      expect(res.headers['content-disposition']).toMatch(/attachment; filename="seko-financial-2026-10-10_2026-10-12\.xlsx"/);
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(res.body as never);
      const names = wb.worksheets.map((w) => w.name);
      expect(names).toEqual(expect.arrayContaining(['خلاصه', 'سری زمانی', 'برترین فضاها', 'برترین مالکان', 'رزروها']));
      const summary = wb.getWorksheet('خلاصه')!;
      const flat = (summary.getSheetValues() as unknown[]).flat().filter((v) => v !== undefined);
      expect(flat).toContain(1_590_000);
      expect(flat).toContain('درآمد ناخالص');
      expect(wb.getWorksheet('رزروها')!.rowCount).toBe(1 + 5);
    });

    it('marketing .xlsx has the coupon sheet', async () => {
      const res = await fetchBin('marketing/export.xlsx').expect(200);
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(res.body as never);
      const coupons = wb.getWorksheet('کوپن‌ها')!;
      expect((coupons.getSheetValues() as unknown[]).flat()).toContain('SEKO10');
    });

    it('.pdf responses are PDFs whose text layer holds the Persian title, numbers in reading order and codes', async () => {
      // pdf.js reports glyphs in drawing order: words are separate chunks, digits must read left to right.
      const cases = [
        ['financial', ['تحلیل', 'مالی', '۱٬۵۹۰٬۰۰۰', '۱۲۹٬۰۰۰', 'برترین']],
        ['marketing', ['تحلیل', 'بازاریابی', 'SEKO10', '۸۳٫۳٪', '۴۵۰٬۰۰۰']],
      ] as const;
      for (const [kind, expected] of cases) {
        const res = await fetchBin(`${kind}/export.pdf`).expect(200);
        expect(res.headers['content-type']).toContain('application/pdf');
        expect(res.headers['content-disposition']).toContain(`seko-${kind}-2026-10-10_2026-10-12.pdf`);
        const body = res.body as Buffer;
        expect(body.length).toBeGreaterThan(2000);
        expect(body.subarray(0, 5).toString()).toBe('%PDF-');
        const text = await pdfText(body);
        for (const piece of expected) if (piece !== 'خلاصه') expect(text, piece).toContain(piece);
      }
    });

    it('a large booking set is capped in the xlsx detail sheet', async () => {
      const many = Array.from({ length: 5200 }, (_, i) => ({
        _id: oid(), spaceId: S1, spaceName: 'سالن تاتامی', ownerId: O1, customerId: C2, customerName: 'م', date: '2026-10-20', start: '10:00', end: '11:00', durationMinutes: 60, startsAt: Z('2026-10-20T10:00:00Z'), endsAt: Z('2026-10-20T11:00:00Z'),
        price: { originalPrice: 1000, clubDiscount: 0, couponDiscount: 0, totalDiscount: 0, finalPayable: 1000 }, status: 'confirmed', paymentStatus: 'paid', paidAt: Z(`2026-10-11T0${i % 6}:00:00Z`), createdAt: Z('2026-10-11T00:00:00Z'),
      }));
      await t.mongo.collection('bookings').insertMany(many);
      const res = await fetchBin('financial/export.xlsx').expect(200);
      expect(res.headers['x-export-truncated']).toBe('true');
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(res.body as never);
      expect(wb.getWorksheet('رزروها')!.rowCount).toBe(1 + 5000);
    });
  });
});

async function pdfText(buf: Buffer): Promise<string> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise;
  let out = '';
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    out += (await page.getTextContent()).items.map((it) => ('str' in it ? it.str : '')).join(' ') + '\n';
  }
  return out;
}
