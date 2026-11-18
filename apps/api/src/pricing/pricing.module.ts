import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { SpaceOffer, SpaceOfferSchema } from '../offers/offer.schema.js';
import { Space, SpaceSchema } from '../spaces/space.schema.js';
import { SettingsModule } from '../settings/settings.module.js';
import { CouponsModule } from '../coupons/coupons.module.js';
import { couponResolverProvider } from '../coupons/coupon-resolver.provider.js';
import { PricingService } from './pricing.service.js';

/** Pricing for bookings. A coupon resolver is registered here under COUPON_RESOLVER (see pricing.tokens.ts). */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: SpaceOffer.name, schema: SpaceOfferSchema },
      { name: Space.name, schema: SpaceSchema },
    ]),
    SettingsModule,
    CouponsModule,
  ],
  providers: [PricingService, couponResolverProvider],
  exports: [PricingService],
})
export class PricingModule {}
