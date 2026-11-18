import { Inject, Injectable, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, type Types, isValidObjectId } from 'mongoose';
import { OfferStatus, SpaceStatus, computePrice } from '@seko/shared';
import type { BookingQuoteDto, BookingQuoteInput } from '@seko/shared';
import { SpaceOffer } from '../offers/offer.schema.js';
import { Space } from '../spaces/space.schema.js';
import { SettingsService } from '../settings/settings.module.js';
import { AppException } from '../common/errors.js';
import { COUPON_RESOLVER, type CouponResolver } from './pricing.tokens.js';

/** The one place a booking price is decided: base price x units, the slot's offer, an optional coupon. */
@Injectable()
export class PricingService {
  constructor(
    @InjectModel(Space.name) private readonly spaces: Model<Space>,
    @InjectModel(SpaceOffer.name) private readonly offers: Model<SpaceOffer>,
    private readonly settings: SettingsService,
    @Optional() @Inject(COUPON_RESOLVER) private couponResolver?: CouponResolver,
  ) {}

  async quote(input: BookingQuoteInput, user: { _id: unknown }, now = new Date()): Promise<BookingQuoteDto> {
    const space = isValidObjectId(input.spaceId) ? await this.spaces.findOne({ _id: input.spaceId, status: SpaceStatus.Published }).exec() : null;
    if (!space) throw new AppException('SPACE_NOT_FOUND', 'فضای تمرینی یافت نشد.', 404);
    const units = space.pricingType === 'session' ? 1 : input.units;
    const originalPrice = space.basePrice * units;

    const offer = await this.offers.findOne({ spaceId: space._id, date: input.date, start: input.start, units, status: OfferStatus.Active, expiresAt: { $gt: now } }).exec();
    const { allowCouponStacking } = (await this.settings.get()).spaces;
    const coupon = input.couponCode && this.couponResolver
      ? await this.couponResolver.resolve(user, input.couponCode, { spaceId: space.id, sportId: space.sportId, originalPrice })
      : null;

    const breakdown = computePrice({ originalPrice, clubOfferPercent: offer?.discountPercent ?? null, coupon, allowStacking: allowCouponStacking });
    return {
      breakdown,
      ...(offer ? { offerId: offer.id } : {}),
      ...(coupon && breakdown.couponApplied ? { couponId: coupon.couponId } : {}),
    };
  }

  /**
   * Takes the offer for a booking (active -> booked), atomically. False when it was paused, expired or taken in the
   * meantime, so the caller must re-quote.
   */
  async claimOffer(offerId: Types.ObjectId | string, now = new Date()): Promise<boolean> {
    const r = await this.offers.updateOne({ _id: offerId, status: OfferStatus.Active, expiresAt: { $gt: now } }, { $set: { status: OfferStatus.Booked } });
    return r.modifiedCount === 1;
  }

  /** Gives the offer back when its booking was never paid (hold expired, cancelled or payment failed), unless it expired. */
  async restoreOffer(offerId: Types.ObjectId | string, now = new Date()): Promise<void> {
    await this.offers.updateOne({ _id: offerId, status: OfferStatus.Booked, expiresAt: { $gt: now } }, { $set: { status: OfferStatus.Active } });
  }
}
