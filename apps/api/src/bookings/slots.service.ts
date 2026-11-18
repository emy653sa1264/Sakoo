import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, Types, isValidObjectId } from 'mongoose';
import { BOOKING_HORIZON_DAYS, BOOKING_LEAD_MINUTES, slotKey, type AvailabilityDto, type AvailabilitySlot } from '@seko/shared';
import { BookingSlot } from './booking.schema.js';
import { SpaceOffer } from '../offers/offer.schema.js';
import { Space, type SpaceDocument } from '../spaces/space.schema.js';
import { AppException } from '../common/errors.js';
import { addDays, isValidDate, tehranDate, tehranInstant, weekdayOf } from '../training/tehran.js';

const SLOT_MINUTES = 60;
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const toHHmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const isDuplicate = (e: unknown) => typeof e === 'object' && e !== null && (e as { code?: number }).code === 11000;

const outside = () => new AppException('SLOT_UNAVAILABLE', 'این ساعت در برنامهٔ این فضا نیست.', 400);

type Bookable = Pick<SpaceDocument, 'schedule' | 'pricingType' | 'basePrice'>;

/** Slot generation and the atomic slot reservation (unique `booking_slots.key`). */
@Injectable()
export class SlotsService {
  constructor(
    @InjectModel(BookingSlot.name) private readonly slotRows: Model<BookingSlot>,
    @InjectModel(Space.name) private readonly spaces: Model<Space>,
    @InjectModel(SpaceOffer.name) private readonly offers: Model<SpaceOffer>,
  ) {}

  /** Bookable slots of one date, from the weekly schedule. Hourly: 60-minute slots from each window start; session: one per window. */
  daySlots(space: Bookable, date: string): { start: string; end: string; price: number }[] {
    const day = weekdayOf(date);
    const out: { start: string; end: string; price: number }[] = [];
    const windows = space.schedule.filter((w) => w.day === day).sort((a, b) => toMin(a.start) - toMin(b.start));
    for (const w of windows) {
      if (space.pricingType === 'session') {
        out.push({ start: w.start, end: w.end, price: space.basePrice });
        continue;
      }
      for (let m = toMin(w.start); m + SLOT_MINUTES <= toMin(w.end); m += SLOT_MINUTES) {
        out.push({ start: toHHmm(m), end: toHHmm(m + SLOT_MINUTES), price: space.basePrice });
      }
    }
    return out;
  }

  async availability(spaceId: string, from: string, days: number, now = new Date()): Promise<AvailabilityDto[]> {
    const space = isValidObjectId(spaceId) ? await this.spaces.findOne({ _id: spaceId, status: 'published' }).exec() : null;
    if (!space) throw new AppException('SPACE_NOT_FOUND', 'فضای تمرینی یافت نشد.', 404);
    const dates = Array.from({ length: days }, (_, i) => addDays(from, i));
    const taken = new Set((await this.slotRows.find({ spaceId: space._id, date: { $in: dates } }).select({ key: 1 }).lean()).map((r) => r.key));
    const earliest = now.getTime() + BOOKING_LEAD_MINUTES * 60_000;
    const last = addDays(tehranDate(now), BOOKING_HORIZON_DAYS);
    const liveOffers = await this.offers.find({ spaceId: space._id, date: { $in: dates }, status: 'active', expiresAt: { $gt: now } }).lean();
    const offerAt = (date: string, s: { start: string; end: string }) => liveOffers.find((o) => o.date === date && o.start === s.start && o.end === s.end);
    return dates.map((date) => ({
      date,
      slots: (date > last ? [] : this.daySlots(space, date)).map((s): AvailabilitySlot => {
        const state = tehranInstant(date, s.start).getTime() < earliest ? 'past' : taken.has(slotKey(space.id, date, s.start)) ? 'booked' : 'free';
        const offer = state === 'free' ? offerAt(date, s) : undefined;
        return { ...s, state, ...(offer ? { offer: { percent: offer.discountPercent, finalPrice: offer.finalPrice } } : {}) };
      }),
    }));
  }

  /** Throws unless `units` slots from `start` are bookable (inside the schedule and horizon) and currently free. Returns the end time. */
  async assertFree(space: Bookable & Pick<SpaceDocument, 'id'>, date: string, start: string, units: number, now = new Date()): Promise<string> {
    const plan = this.plan(space, date, start, units, now);
    const clash = await this.slotRows.exists({ key: { $in: plan.starts.map((st) => slotKey(space.id, date, st)) } });
    if (clash) throw new AppException('SLOT_TAKEN', 'این ساعت قبلاً رزرو شده است.', 409);
    return toHHmm(plan.end);
  }

  /**
   * Validates and reserves `units` contiguous slots (inserting the unique keys, ascending). On a taken slot it removes
   * the keys it inserted and throws 409. Returns the booked end time.
   */
  async reserve(
    space: Bookable & Pick<SpaceDocument, 'id' | '_id'>,
    date: string,
    start: string,
    units: number,
    bookingId: Types.ObjectId,
    now = new Date(),
  ): Promise<{ end: string; durationMinutes: number }> {
    const { starts, end } = this.plan(space, date, start, units, now);
    const s = toMin(start);
    const inserted: string[] = [];
    try {
      for (const st of starts) {
        const key = slotKey(space.id, date, st);
        await this.slotRows.create({ key, bookingId, spaceId: space._id, date, start: st });
        inserted.push(key);
      }
    } catch (e) {
      if (inserted.length) await this.slotRows.deleteMany({ key: { $in: inserted }, bookingId });
      if (isDuplicate(e)) throw new AppException('SLOT_TAKEN', 'این ساعت قبلاً رزرو شده است.', 409);
      throw e;
    }
    return { end: toHHmm(end), durationMinutes: end - s };
  }

  /** Validates date, horizon, lead time and schedule; returns the slot starts and the end minute. */
  private plan(space: Bookable, date: string, start: string, units: number, now: Date): { starts: string[]; end: number } {
    if (!isValidDate(date)) throw new AppException('INVALID_DATE', 'تاریخ معتبر نیست.', 400);
    const today = tehranDate(now);
    if (date < today) throw new AppException('BOOKING_IN_PAST', 'این زمان گذشته است.', 400);
    if (date > addDays(today, BOOKING_HORIZON_DAYS)) {
      throw new AppException('BOOKING_TOO_FAR', `رزرو حداکثر ${BOOKING_HORIZON_DAYS} روز جلوتر ممکن است.`, 400);
    }
    if (tehranInstant(date, start).getTime() < now.getTime() + BOOKING_LEAD_MINUTES * 60_000) {
      throw new AppException('BOOKING_TOO_SOON', 'رزرو حداقل ۳۰ دقیقه قبل از شروع ممکن است.', 400);
    }

    const windows = space.schedule.filter((w) => w.day === weekdayOf(date));
    const s = toMin(start);
    let end: number;
    let starts: string[];
    if (space.pricingType === 'session') {
      const w = windows.find((x) => x.start === start);
      if (!w || units !== 1) throw outside();
      end = toMin(w.end);
      starts = [start];
    } else {
      end = s + units * SLOT_MINUTES;
      const w = windows.find((x) => s >= toMin(x.start) && end <= toMin(x.end) && (s - toMin(x.start)) % SLOT_MINUTES === 0);
      if (!w) throw outside();
      starts = Array.from({ length: units }, (_, i) => toHHmm(s + i * SLOT_MINUTES));
    }
    return { starts, end };
  }

  async release(bookingId: Types.ObjectId | string) {
    await this.slotRows.deleteMany({ bookingId: new Types.ObjectId(String(bookingId)) });
  }
}
