import { Module, OnModuleInit } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Booking, BookingSchema, BookingSlot, BookingSlotSchema } from './booking.schema.js';
import { Space, SpaceSchema } from '../spaces/space.schema.js';
import { Payment, PaymentSchema } from '../payments/payment.schema.js';
import { SlotsService } from './slots.service.js';
import { SpaceOffer, SpaceOfferSchema } from '../offers/offer.schema.js';
import { CouponsModule } from '../coupons/coupons.module.js';
import { PricingModule } from '../pricing/pricing.module.js';
import { BookingsService } from './bookings.service.js';
import { BookingsController } from './bookings.controller.js';
import { OwnerBookingsController } from './owner-bookings.controller.js';
import { AdminBookingsController } from './admin-bookings.controller.js';
import { BookingsExpiryJob } from './bookings.expiry.job.js';
import { WalletModule } from '../wallet/wallet.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { PaymentsService } from '../payments/payments.service.js';
import { SettingsModule } from '../settings/settings.module.js';
import { EarningsModule } from '../earnings/earnings.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Booking.name, schema: BookingSchema },
      { name: BookingSlot.name, schema: BookingSlotSchema },
      { name: Space.name, schema: SpaceSchema },
      { name: Payment.name, schema: PaymentSchema },
      { name: SpaceOffer.name, schema: SpaceOfferSchema },
    ]),
    PricingModule,
    CouponsModule,
    WalletModule,
    PaymentsModule,
    SettingsModule,
    NotificationsModule,
    EarningsModule,
  ],
  providers: [SlotsService, BookingsService, BookingsExpiryJob],
  // `bookings/owner` is registered before `bookings/:id` so `owner` is never taken as an id.
  controllers: [OwnerBookingsController, BookingsController, AdminBookingsController],
  exports: [SlotsService, BookingsService],
})
export class BookingsModule implements OnModuleInit {
  constructor(
    private readonly bookings: BookingsService,
    private readonly payments: PaymentsService,
  ) {}

  onModuleInit() {
    this.payments.registerHandler('space_booking', (p) => this.bookings.onPaymentPaid(p));
  }
}
