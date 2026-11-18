import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { SpaceOffer, SpaceOfferSchema } from './offer.schema.js';
import { Space, SpaceSchema } from '../spaces/space.schema.js';
import { OffersService } from './offers.service.js';
import { OwnerOffersController } from './owner-offers.controller.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: SpaceOffer.name, schema: SpaceOfferSchema },
      { name: Space.name, schema: SpaceSchema },
    ]),
  ],
  providers: [OffersService],
  controllers: [OwnerOffersController],
  exports: [OffersService],
})
export class OffersModule {}
