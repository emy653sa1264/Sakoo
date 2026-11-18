import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, Types, isValidObjectId } from 'mongoose';
import { OfferStatus, SpaceStatus, offerFinalPrice } from '@seko/shared';
import type { OfferDto, OfferInput, OfferPatch } from '@seko/shared';
import { SpaceOffer, type SpaceOfferDocument } from './offer.schema.js';
import { Space, type SpaceDocument } from '../spaces/space.schema.js';
import type { UserDocument } from '../users/user.schema.js';
import { AppException } from '../common/errors.js';

const notFound = () => new AppException('OFFER_NOT_FOUND', 'پیشنهاد یافت نشد.', 404);
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
/** Iran has no daylight saving; slot times are Tehran wall-clock. */
export const slotStartAt = (date: string, start: string) => new Date(`${date}T${start}:00+03:30`);

@Injectable()
export class OffersService {
  constructor(
    @InjectModel(SpaceOffer.name) private readonly offers: Model<SpaceOffer>,
    @InjectModel(Space.name) private readonly spaces: Model<Space>,
  ) {}

  toDto(o: SpaceOfferDocument, spaceName: string): OfferDto {
    return {
      id: o.id,
      spaceId: String(o.spaceId),
      spaceName,
      date: o.date,
      start: o.start,
      end: o.end,
      units: o.units,
      originalPrice: o.originalPrice,
      discountPercent: o.discountPercent,
      discountAmount: o.discountAmount,
      finalPrice: o.finalPrice,
      expiresAt: o.expiresAt.toISOString(),
      status: o.status,
      description: o.description,
      createdAt: o.createdAt.toISOString(),
    };
  }

  /**
   * The slot range must be inside the weekly schedule and in the future. (Phase 3 checks the schedule only;
   * the bookings integration re-implements the "free" part with SlotsService.) Returns the range end.
   */
  assertSlotFree(space: Pick<SpaceDocument, 'schedule' | 'pricingType'>, date: string, start: string, units: number): string {
    const bad = (msg: string) => new AppException('INVALID_SLOT', msg, 400);
    const d = new Date(`${date}T00:00:00Z`);
    if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== date) throw bad('تاریخ معتبر نیست.');
    const day = (d.getUTCDay() + 1) % 7;
    const win = space.schedule.find((w) => w.day === day && mins(start) >= mins(w.start) && mins(start) < mins(w.end));
    if (!win) throw bad('این ساعت در برنامهٔ هفتگی فضا نیست.');
    let end: number;
    if (space.pricingType === 'session') {
      if (start !== win.start || units !== 1) throw bad('برای فضای جلسه‌ای باید کل بازه انتخاب شود.');
      end = mins(win.end);
    } else {
      if ((mins(start) - mins(win.start)) % 60 !== 0) throw bad('ساعت شروع با بازهٔ فضا هم‌راستا نیست.');
      end = mins(start) + units * 60;
      if (end > mins(win.end)) throw bad('بازهٔ انتخاب‌شده از ساعات فضا بیرون می‌زند.');
    }
    if (slotStartAt(date, start).getTime() <= Date.now()) throw bad('این ساعت گذشته است.');
    return hhmm(end);
  }

  private priceOf(space: SpaceDocument, units: number, percent: number) {
    const originalPrice = space.basePrice * units;
    const finalPrice = offerFinalPrice(originalPrice, percent);
    return { originalPrice, finalPrice, discountAmount: originalPrice - finalPrice };
  }

  private assertExpiry(expiresAt: Date, date: string, start: string) {
    if (expiresAt.getTime() <= Date.now()) throw new AppException('INVALID_EXPIRY', 'زمان پایان پیشنهاد باید در آینده باشد.', 400);
    if (expiresAt.getTime() >= slotStartAt(date, start).getTime()) throw new AppException('INVALID_EXPIRY', 'پیشنهاد باید پیش از شروع ساعت منقضی شود.', 400);
  }

  private async ownSpace(user: UserDocument, id: string) {
    const s = isValidObjectId(id) ? await this.spaces.findOne({ _id: id, ownerId: user._id }).exec() : null;
    if (!s) throw new AppException('SPACE_NOT_FOUND', 'فضای تمرینی یافت نشد.', 404);
    return s;
  }

  private async mine(user: UserDocument, id: string) {
    const o = isValidObjectId(id) ? await this.offers.findOne({ _id: id, ownerId: user._id }).exec() : null;
    if (!o) throw notFound();
    const space = await this.spaces.findById(o.spaceId).exec();
    if (!space) throw notFound();
    return { o, space };
  }

  async create(user: UserDocument, input: OfferInput): Promise<OfferDto> {
    const space = await this.ownSpace(user, input.spaceId);
    if (space.status !== SpaceStatus.Published) throw new AppException('SPACE_NOT_PUBLISHED', 'فقط برای فضای منتشرشده می‌توان پیشنهاد ثبت کرد.', 409);
    const end = this.assertSlotFree(space, input.date, input.start, input.units);
    const expiresAt = new Date(input.expiresAt);
    this.assertExpiry(expiresAt, input.date, input.start);
    const clash = await this.offers.exists({
      spaceId: space._id,
      date: input.date,
      start: { $lt: end },
      end: { $gt: input.start },
      $or: [{ status: OfferStatus.Booked }, { status: { $in: [OfferStatus.Active, OfferStatus.Paused] }, expiresAt: { $gt: new Date() } }],
    });
    if (clash) throw new AppException('OFFER_EXISTS', 'برای این بازهٔ زمانی پیشنهاد دیگری ثبت شده است.', 409);
    const doc = await this.offers.create({
      spaceId: space._id,
      ownerId: user._id,
      date: input.date,
      start: input.start,
      end,
      units: input.units,
      discountPercent: input.discountPercent,
      ...this.priceOf(space, input.units, input.discountPercent),
      expiresAt,
      status: OfferStatus.Active,
      description: input.description || undefined,
    });
    return this.toDto(doc, space.name);
  }

  async listMine(user: UserDocument): Promise<OfferDto[]> {
    const rows = await this.offers.find({ ownerId: user._id }).sort({ createdAt: -1 }).limit(200).exec();
    const found = await this.spaces.find({ _id: { $in: rows.map((r) => r.spaceId) } }).select('name').lean<{ _id: Types.ObjectId; name: string }[]>().exec();
    const names = new Map(found.map((s) => [String(s._id), s.name]));
    return rows.map((o) => this.toDto(o, names.get(String(o.spaceId)) ?? ''));
  }

  private conflict(): never {
    throw new AppException('OFFER_STATE_CONFLICT', 'وضعیت پیشنهاد اجازهٔ این کار را نمی‌دهد.', 409);
  }

  async update(user: UserDocument, id: string, patch: OfferPatch): Promise<OfferDto> {
    const { o, space } = await this.mine(user, id);
    if (o.status !== OfferStatus.Active && o.status !== OfferStatus.Paused) this.conflict();
    const expiresAt = patch.expiresAt ? new Date(patch.expiresAt) : o.expiresAt;
    if (patch.expiresAt) this.assertExpiry(expiresAt, o.date, o.start);
    const percent = patch.discountPercent ?? o.discountPercent;
    const res = await this.offers.updateOne(
      { _id: o._id, status: { $in: [OfferStatus.Active, OfferStatus.Paused] } },
      { $set: { discountPercent: percent, ...this.priceOf(space, o.units, percent), expiresAt, ...(patch.description !== undefined && { description: patch.description || undefined }) } },
    );
    if (!res.matchedCount) this.conflict();
    return this.toDto((await this.offers.findById(o._id).exec())!, space.name);
  }

  async pause(user: UserDocument, id: string): Promise<OfferDto> {
    const { o, space } = await this.mine(user, id);
    const res = await this.offers.updateOne({ _id: o._id, status: OfferStatus.Active }, { $set: { status: OfferStatus.Paused } });
    if (!res.modifiedCount) this.conflict();
    return this.toDto((await this.offers.findById(o._id).exec())!, space.name);
  }

  /** Re-validates everything: space still published, slot still valid, not expired, price from the current base price. */
  async activate(user: UserDocument, id: string): Promise<OfferDto> {
    const { o, space } = await this.mine(user, id);
    if (o.status !== OfferStatus.Paused) this.conflict();
    if (space.status !== SpaceStatus.Published) throw new AppException('SPACE_NOT_PUBLISHED', 'فضا منتشر نیست.', 409);
    if (o.expiresAt.getTime() <= Date.now() || slotStartAt(o.date, o.start).getTime() <= Date.now()) {
      throw new AppException('OFFER_EXPIRED', 'پیشنهاد منقضی شده است.', 409);
    }
    try {
      this.assertSlotFree(space, o.date, o.start, o.units);
    } catch {
      throw new AppException('INVALID_SLOT', 'این بازه دیگر در برنامهٔ فضا نیست.', 409);
    }
    const res = await this.offers.updateOne({ _id: o._id, status: OfferStatus.Paused }, { $set: { status: OfferStatus.Active, ...this.priceOf(space, o.units, o.discountPercent) } });
    if (!res.modifiedCount) this.conflict();
    return this.toDto((await this.offers.findById(o._id).exec())!, space.name);
  }
}
