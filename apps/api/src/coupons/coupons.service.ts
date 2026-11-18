import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomInt, randomUUID } from 'node:crypto';
import { type Model, type QueryFilter, Types, isValidObjectId } from 'mongoose';
import { CouponDiscountType, CouponStatus, normalizeCouponCode, normalizeMobile, normalizePersianText } from '@seko/shared';
import type { CouponBulkInput, CouponDto, CouponInput, CouponPatch, CouponRejectReason, CouponResolveResult } from '@seko/shared';
import { Coupon, CouponRedemption, CouponUsage, type CouponDocument } from './coupon.schema.js';
import { Space } from '../spaces/space.schema.js';
import { User } from '../users/user.schema.js';
import { AuditService } from '../audit/audit.service.js';
import { AppException } from '../common/errors.js';

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const notFound = () => new AppException('COUPON_NOT_FOUND', 'کوپن یافت نشد.', 404);
const taken = () => new AppException('COUPON_CODE_TAKEN', 'این کد کوپن قبلاً ثبت شده است.', 409);
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const isDup = (e: unknown) => (e as { code?: number })?.code === 11000;
const part = () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
const randomCode = (prefix?: string) => `${prefix ? `${prefix}-` : ''}${part()}-${part()}`;

const REJECT: Record<CouponRejectReason, string> = {
  not_found: 'کد تخفیف معتبر نیست.',
  inactive: 'این کد تخفیف در حال حاضر فعال نیست.',
  not_started: 'زمان استفاده از این کد تخفیف هنوز شروع نشده است.',
  expired: 'مهلت استفاده از این کد تخفیف به پایان رسیده است.',
  not_eligible: 'این کد تخفیف برای حساب شما قابل استفاده نیست.',
  usage_limit: 'ظرفیت استفاده از این کد تخفیف تکمیل شده است.',
  customer_limit: 'شما قبلاً از این کد تخفیف استفاده کرده‌اید.',
  min_amount: 'مبلغ رزرو کمتر از حداقل مبلغ لازم برای این کد تخفیف است.',
  not_applicable: 'این کد تخفیف برای این فضا یا رشته قابل استفاده نیست.',
};
const reject = (reason: CouponRejectReason): CouponResolveResult => ({ ok: false, reason, message: REJECT[reason] });
const exhausted = () => new AppException('COUPON_EXHAUSTED', 'امکان استفاده از این کد تخفیف وجود ندارد یا ظرفیت آن تکمیل شده است.', 409);

export interface ResolveContext {
  service: 'space_booking';
  spaceId: string;
  sportId: string;
  originalPrice: number;
}

type Changes =Record<string, { before: unknown; after: unknown }>;

@Injectable()
export class CouponsService {
  constructor(
    @InjectModel(Coupon.name) readonly coupons: Model<Coupon>,
    @InjectModel(CouponRedemption.name) readonly redemptions: Model<CouponRedemption>,
    @InjectModel(CouponUsage.name) private readonly usages: Model<CouponUsage>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Space.name) private readonly spaces: Model<Space>,
    private readonly audit: AuditService,
  ) {}

  private record(actorId: string, action: string, id: string, changes?: Changes) {
    return this.audit.record({ actorId, actorRole: 'super_admin', action, entity: 'coupon', entityId: id, changes });
  }

  toDto(c: CouponDocument): CouponDto {
    return {
      id: c.id,
      code: c.code,
      campaignName: c.campaignName,
      discountType: c.discountType,
      discountValue: c.discountValue,
      minimumBookingAmount: c.minimumBookingAmount ?? null,
      maximumDiscountAmount: c.maximumDiscountAmount ?? null,
      startAt: c.startAt.toISOString(),
      expiresAt: c.expiresAt.toISOString(),
      totalUsageLimit: c.totalUsageLimit ?? null,
      perCustomerLimit: c.perCustomerLimit,
      applicableServices: [...c.applicableServices],
      applicableSportIds: [...c.applicableSportIds],
      applicableSpaceIds: [...c.applicableSpaceIds],
      eligibleCustomerIds: c.eligibleCustomerIds.map(String),
      allowStacking: c.allowStacking,
      status: c.status,
      usedCount: c.usedCount,
      createdAt: c.createdAt.toISOString(),
    };
  }

  /** Accepts user ids or mobile numbers; unknown entries produce a 400 that lists them. */
  private async resolveCustomers(entries: string[]): Promise<Types.ObjectId[]> {
    const ids = new Set<string>();
    const unknown: string[] = [];
    const mobiles = new Map<string, string>();
    for (const raw of entries) {
      const mobile = normalizeMobile(raw);
      if (mobile) mobiles.set(mobile, raw);
      else if (isValidObjectId(raw.trim())) ids.add(raw.trim());
      else unknown.push(raw);
    }
    const byMobile = mobiles.size ? await this.users.find({ mobile: { $in: [...mobiles.keys()] } }).select('mobile').lean() : [];
    for (const u of byMobile) { ids.add(String(u._id)); mobiles.delete(u.mobile); }
    unknown.push(...mobiles.values());
    if (ids.size) {
      const found = new Set((await this.users.find({ _id: { $in: [...ids] } }).select('_id').lean()).map((u) => String(u._id)));
      for (const id of ids) if (!found.has(id)) { unknown.push(id); ids.delete(id); }
    }
    if (unknown.length) throw new AppException('CUSTOMER_NOT_FOUND', `مشتری‌های زیر پیدا نشدند: ${unknown.join('، ')}`, 400);
    return [...ids].map((i) => new Types.ObjectId(i));
  }

  private fields(input: Omit<CouponInput, 'code' | 'eligibleCustomerIds'>) {
    return {
      campaignName: input.campaignName,
      discountType: input.discountType,
      discountValue: input.discountValue,
      minimumBookingAmount: input.minimumBookingAmount ?? null,
      maximumDiscountAmount: input.maximumDiscountAmount ?? null,
      startAt: new Date(input.startAt),
      expiresAt: new Date(input.expiresAt),
      totalUsageLimit: input.totalUsageLimit ?? null,
      perCustomerLimit: input.perCustomerLimit,
      applicableServices: input.applicableServices,
      applicableSportIds: input.applicableSportIds,
      applicableSpaceIds: input.applicableSpaceIds,
      allowStacking: input.allowStacking,
    };
  }

  // ── admin ──────────────────────────────────────────────────────────────

  async create(input: CouponInput, actorId: string): Promise<CouponDto> {
    const eligible = await this.resolveCustomers(input.eligibleCustomerIds);
    try {
      const c = await this.coupons.create({ ...this.fields(input), code: input.code, eligibleCustomerIds: eligible, createdBy: new Types.ObjectId(actorId) });
      await this.record(actorId, 'coupon.create', c.id, { code: { before: null, after: c.code } });
      return this.toDto(c);
    } catch (e) {
      if (isDup(e)) throw taken();
      throw e;
    }
  }

  async generateFreeCode(prefix?: string): Promise<string> {
    for (let i = 0; i < 10; i++) {
      const code = randomCode(prefix);
      if (!(await this.coupons.exists({ code }))) return code;
    }
    throw new AppException('CODE_GENERATION_FAILED', 'ساخت کد ناموفق بود. دوباره تلاش کنید.', 500);
  }

  async bulkCreate(input: CouponBulkInput, actorId: string): Promise<{ batchId: string; count: number; codes: string[] }> {
    const batchId = randomUUID();
    const base = { ...this.fields(input), eligibleCustomerIds: [], batchId, createdBy: new Types.ObjectId(actorId) };
    let have = 0;
    for (let round = 0; round < 5 && have < input.count; round++) {
      const want = input.count - have;
      const batch = new Set<string>();
      while (batch.size < want) batch.add(randomCode(input.prefix || undefined));
      const taken = new Set((await this.coupons.find({ code: { $in: [...batch] } }).select('code').lean()).map((c) => c.code));
      const fresh = [...batch].filter((c) => !taken.has(c));
      try {
        await this.coupons.insertMany(fresh.map((code) => ({ ...base, code })), { ordered: false });
      } catch (e) {
        if (!isDup(e) && !(e as { writeErrors?: unknown[] }).writeErrors) throw e;
      }
      have = await this.coupons.countDocuments({ batchId });
    }
    if (have !== input.count) throw new AppException('CODE_GENERATION_FAILED', 'ساخت کدها کامل نشد. دوباره تلاش کنید.', 500);
    const codes = (await this.coupons.find({ batchId }).select('code').sort({ _id: 1 }).lean()).map((c) => c.code);
    await this.record(actorId, 'coupon.bulk_create', batchId, {
      count: { before: 0, after: codes.length },
      campaignName: { before: null, after: input.campaignName },
    });
    return { batchId, count: codes.length, codes };
  }

  async list(q: { status?: CouponStatus; q?: string; page: number; pageSize: number }) {
    const filter: QueryFilter<Coupon> = {};
    if (q.status) filter.status = q.status;
    if (q.q) {
      const re = { $regex: escapeRegex(normalizeCouponCode(q.q)), $options: 'i' };
      const name = { $regex: escapeRegex(normalizePersianText(q.q)), $options: 'i' };
      filter.$or = [{ code: re }, { campaignName: name }];
    }
    const [rows, total] = await Promise.all([
      this.coupons.find(filter).sort({ createdAt: -1, _id: -1 }).skip((q.page - 1) * q.pageSize).limit(q.pageSize).exec(),
      this.coupons.countDocuments(filter),
    ]);
    return { items: rows.map((c) => this.toDto(c)), total, page: q.page, pageSize: q.pageSize };
  }

  private async any(id: string): Promise<CouponDocument> {
    const c = isValidObjectId(id) ? await this.coupons.findById(id).exec() : null;
    if (!c) throw notFound();
    return c;
  }

  async get(id: string): Promise<CouponDto> {
    return this.toDto(await this.any(id));
  }

  async update(id: string, patch: CouponPatch, actorId: string): Promise<CouponDto> {
    const c = await this.any(id);
    const next = { ...patch };
    const startAt = new Date(next.startAt ?? c.startAt);
    const expiresAt = new Date(next.expiresAt ?? c.expiresAt);
    if (expiresAt <= startAt) throw new AppException('VALIDATION_ERROR', 'تاریخ انقضا باید بعد از تاریخ شروع باشد.', 400);
    const type = next.discountType ?? c.discountType;
    const value = next.discountValue ?? c.discountValue;
    if (type === CouponDiscountType.Percentage && value > 100) throw new AppException('VALIDATION_ERROR', 'درصد تخفیف نمی‌تواند بیشتر از ۱۰۰ باشد.', 400);
    if (next.totalUsageLimit != null && next.totalUsageLimit < c.usedCount) {
      throw new AppException('LIMIT_BELOW_USED', `سقف استفاده نمی‌تواند کمتر از تعداد استفاده‌شده (${c.usedCount}) باشد.`, 400);
    }
    const set: Record<string, unknown> = {};
    const { eligibleCustomerIds, ...rest } = next;
    for (const [k, v] of Object.entries(rest)) set[k] = k === 'startAt' || k === 'expiresAt' ? new Date(v as string) : (v ?? null);
    if (eligibleCustomerIds) set.eligibleCustomerIds = await this.resolveCustomers(eligibleCustomerIds);
    // Guarded on usedCount so a redemption racing with the edit can never push usedCount past the new limit.
    const guard: QueryFilter<Coupon> = { _id: c._id };
    if (next.totalUsageLimit != null) guard.usedCount = { $lte: next.totalUsageLimit };
    const updated = await this.coupons.findOneAndUpdate(guard, { $set: set }, { returnDocument: 'after' });
    if (!updated) throw new AppException('LIMIT_BELOW_USED', 'سقف استفاده نمی‌تواند کمتر از تعداد استفاده‌شده باشد.', 400);
    const before = c.toObject() as unknown as Record<string, unknown>;
    const after = updated.toObject() as unknown as Record<string, unknown>;
    const changes: Changes = {};
    for (const k of Object.keys(set)) {
      if (JSON.stringify(before[k]) !== JSON.stringify(after[k])) changes[k] = { before: before[k] ?? null, after: after[k] ?? null };
    }
    await this.record(actorId, 'coupon.update', c.id, changes);
    return this.toDto(updated);
  }

  async setPaused(id: string, pause: boolean, actorId: string): Promise<CouponDto> {
    const c = await this.any(id);
    if (!pause && c.expiresAt <= new Date()) {
      throw new AppException('COUPON_EXPIRED', 'این کوپن منقضی شده است. ابتدا تاریخ انقضا را تمدید کنید.', 400);
    }
    const [from, to] = pause ? [CouponStatus.Active, CouponStatus.Paused] : [CouponStatus.Paused, CouponStatus.Active];
    const updated = await this.coupons.findOneAndUpdate({ _id: c._id, status: from }, { $set: { status: to } }, { returnDocument: 'after' });
    if (!updated) {
      throw new AppException('INVALID_STATE', pause ? 'فقط کوپن فعال را می‌توان متوقف کرد.' : 'فقط کوپن متوقف‌شده را می‌توان فعال کرد.', 409);
    }
    await this.record(actorId, pause ? 'coupon.pause' : 'coupon.activate', c.id, { status: { before: from, after: to } });
    return this.toDto(updated);
  }

  async stats(id: string) {
    const c = await this.any(id);
    const rows = await this.redemptions.find({ couponId: c._id, releasedAt: null }).sort({ createdAt: -1 }).limit(50).lean();
    const [impact] = await this.redemptions.aggregate<{ total: number }>([
      { $match: { couponId: c._id, releasedAt: null } },
      { $group: { _id: null, total: { $sum: '$discount' } } },
    ]);
    return {
      usedCount: c.usedCount,
      remaining: c.totalUsageLimit == null ? null : Math.max(0, c.totalUsageLimit - c.usedCount),
      redemptions: rows.map((r) => ({ bookingId: r.bookingId, customerId: String(r.customerId), discount: r.discount, createdAt: r.createdAt })),
      revenueImpact: impact?.total ?? 0,
    };
  }

  // ── customer side ──────────────────────────────────────────────────────

  /** Eligibility check with no side effects. First failing rule wins (see the order below). */
  async resolve(user: { _id: Types.ObjectId }, rawCode: string, ctx: ResolveContext): Promise<CouponResolveResult> {
    const c = await this.coupons.findOne({ code: normalizeCouponCode(rawCode) }).lean();
    if (!c) return reject('not_found');
    const now = new Date();
    if (c.status === CouponStatus.Paused) return reject('inactive');
    if (c.status === CouponStatus.Expired || c.expiresAt <= now) return reject('expired');
    if (c.startAt > now) return reject('not_started');
    if (c.eligibleCustomerIds.length && !c.eligibleCustomerIds.some((id) => id.equals(user._id))) return reject('not_eligible');
    if (c.totalUsageLimit != null && c.usedCount >= c.totalUsageLimit) return reject('usage_limit');
    const used = (await this.usages.findOne({ couponId: c._id, customerId: user._id }).lean())?.count ?? 0;
    if (used >= c.perCustomerLimit) return reject('customer_limit');
    if (c.minimumBookingAmount != null && ctx.originalPrice < c.minimumBookingAmount) return reject('min_amount');
    if (
      (c.applicableServices.length && !c.applicableServices.includes(ctx.service)) ||
      (c.applicableSportIds.length && !c.applicableSportIds.includes(ctx.sportId)) ||
      (c.applicableSpaceIds.length && !c.applicableSpaceIds.includes(ctx.spaceId))
    ) {
      return reject('not_applicable');
    }
    return { ok: true, couponId: String(c._id), discountType: c.discountType, discountValue: c.discountValue, maximumDiscountAmount: c.maximumDiscountAmount ?? null };
  }

  /** Resolve for a published space (used by the checkout box). */
  async check(user: { _id: Types.ObjectId }, code: string, spaceId: string, originalPrice: number): Promise<CouponResolveResult> {
    const space = isValidObjectId(spaceId) ? await this.spaces.findOne({ _id: spaceId, status: 'published' }).select('sportId').lean() : null;
    if (!space) throw new AppException('SPACE_NOT_FOUND', 'فضای تمرینی یافت نشد.', 404);
    return this.resolve(user, code, { service: 'space_booking', spaceId, sportId: space.sportId, originalPrice });
  }

  private async claimCustomer(couponId: Types.ObjectId, customerId: Types.ObjectId, limit: number): Promise<boolean> {
    const filter = { couponId, customerId, count: { $lt: limit } };
    try {
      return !!(await this.usages.findOneAndUpdate(filter, { $inc: { count: 1 } }, { upsert: true, returnDocument: 'after' }));
    } catch (e) {
      if (!isDup(e)) throw e;
      // Either the row exists at its limit, or a concurrent upsert just created it: re-evaluate the guard without upserting.
      return !!(await this.usages.findOneAndUpdate(filter, { $inc: { count: 1 } }));
    }
  }

  /**
   * Reserves one use for a booking. Atomic against concurrent callers (no transactions needed):
   * 1) insert the unique per-booking redemption (idempotency), 2) claim the customer allowance with a
   * guarded upsert, 3) claim the global count with a guarded update. A failed step undoes the earlier ones.
   * Throws 409 COUPON_EXHAUSTED when the coupon cannot be used. A crash between steps may leak a count
   * (conservative direction: fewer redemptions, never more than the limit).
   */
  async redeem(user: { _id: Types.ObjectId }, couponId: string, bookingId: string, discount = 0): Promise<void> {
    if (!isValidObjectId(couponId)) throw exhausted();
    const cid = new Types.ObjectId(couponId);
    let red;
    try {
      red = await this.redemptions.create({ couponId: cid, bookingId, customerId: user._id, discount });
    } catch (e) {
      if (isDup(e)) return; // already reserved for this booking
      throw e;
    }
    const undo = async (usageClaimed: boolean) => {
      if (usageClaimed) await this.usages.updateOne({ couponId: cid, customerId: user._id, count: { $gt: 0 } }, { $inc: { count: -1 } });
      await this.redemptions.deleteOne({ _id: red._id });
    };
    const now = new Date();
    const live = { status: CouponStatus.Active, startAt: { $lte: now }, expiresAt: { $gt: now } };
    const c = await this.coupons.findOne({ _id: cid, ...live }).select('perCustomerLimit').lean();
    if (!c) { await undo(false); throw exhausted(); }
    if (!(await this.claimCustomer(cid, user._id, c.perCustomerLimit))) { await undo(false); throw exhausted(); }
    const claimed = await this.coupons.findOneAndUpdate(
      { _id: cid, ...live, $or: [{ totalUsageLimit: null }, { $expr: { $lt: ['$usedCount', '$totalUsageLimit'] } }] },
      { $inc: { usedCount: 1 } },
    );
    if (!claimed) { await undo(true); throw exhausted(); }
  }

  /** Gives back the use reserved for a booking, exactly once. Unknown bookings are a no-op. */
  async release(bookingId: string): Promise<void> {
    const red = await this.redemptions.findOneAndUpdate({ bookingId, releasedAt: null }, { $set: { releasedAt: new Date() } });
    if (!red) return;
    await this.coupons.updateOne({ _id: red.couponId, usedCount: { $gt: 0 } }, { $inc: { usedCount: -1 } });
    await this.usages.updateOne({ couponId: red.couponId, customerId: red.customerId, count: { $gt: 0 } }, { $inc: { count: -1 } });
  }

  /** Flips active coupons past `expiresAt` to expired. Returns how many. */
  async expireDue(now = new Date()): Promise<number> {
    const r = await this.coupons.updateMany({ status: CouponStatus.Active, expiresAt: { $lte: now } }, { $set: { status: CouponStatus.Expired } });
    return r.modifiedCount;
  }
}
