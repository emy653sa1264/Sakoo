import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Booking, BookingSchema, BookingSlot, BookingSlotSchema } from './booking.schema.js';
import { Space, SpaceSchema } from '../spaces/space.schema.js';
import { SlotsService } from './slots.service.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Booking.name, schema: BookingSchema },
      { name: BookingSlot.name, schema: BookingSlotSchema },
      { name: Space.name, schema: SpaceSchema },
    ]),
  ],
  providers: [SlotsService],
  exports: [SlotsService],
})
export class BookingsModule {}
