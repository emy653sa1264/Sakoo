import { Module, OnModuleInit } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Booking, BookingSchema, BookingSlot, BookingSlotSchema } from './booking.schema.js';
import { Space, SpaceSchema } from '../spaces/space.schema.js';
import { Payment, PaymentSchema } from '../payments/payment.schema.js';
import { SlotsService } from './slots.service.js';
import { BookingsService } from './bookings.service.js';
import { BookingsController } from './bookings.controller.js';
import { BookingsExpiryJob } from './bookings.expiry.job.js';
import { WalletModule } from '../wallet/wallet.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { PaymentsService } from '../payments/payments.service.js';
import { SettingsModule } from '../settings/settings.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Booking.name, schema: BookingSchema },
      { name: BookingSlot.name, schema: BookingSlotSchema },
      { name: Space.name, schema: SpaceSchema },
      { name: Payment.name, schema: PaymentSchema },
    ]),
    WalletModule,
    PaymentsModule,
    SettingsModule,
    NotificationsModule,
  ],
  providers: [SlotsService, BookingsService, BookingsExpiryJob],
  controllers: [BookingsController],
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
