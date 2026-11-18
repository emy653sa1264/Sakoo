import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { SpaceOffer, SpaceOfferSchema } from './offer.schema.js';
import { Space, SpaceSchema } from '../spaces/space.schema.js';
import { BookingsModule } from '../bookings/bookings.module.js';
import { OffersService } from './offers.service.js';
import { OwnerOffersController } from './owner-offers.controller.js';
import { PublicOffersController } from './public-offers.controller.js';
import { OffersExpiryJob } from './offers.expiry.job.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: SpaceOffer.name, schema: SpaceOfferSchema },
      { name: Space.name, schema: SpaceSchema },
    ]),
    BookingsModule,
  ],
  providers: [OffersService, OffersExpiryJob],
  controllers: [OwnerOffersController, PublicOffersController],
  exports: [OffersService],
})
export class OffersModule {}
