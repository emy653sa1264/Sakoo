import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Booking, BookingSchema } from '../bookings/booking.schema.js';
import { Space, SpaceSchema } from '../spaces/space.schema.js';
import { User, UserSchema } from '../users/user.schema.js';
import { WalletModule } from '../wallet/wallet.module.js';
import { CommissionOverride, CommissionOverrideSchema, SpaceEarning, SpaceEarningSchema } from './earnings.schema.js';
import { EarningsService } from './earnings.service.js';
import { CommissionService } from './commission.service.js';
import { AdminCommissionController, OwnerEarningsController } from './earnings.controller.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: SpaceEarning.name, schema: SpaceEarningSchema },
      { name: CommissionOverride.name, schema: CommissionOverrideSchema },
      { name: Booking.name, schema: BookingSchema },
      { name: Space.name, schema: SpaceSchema },
      { name: User.name, schema: UserSchema },
    ]),
    WalletModule,
  ],
  providers: [EarningsService, CommissionService],
  controllers: [OwnerEarningsController, AdminCommissionController],
  exports: [EarningsService, CommissionService],
})
export class EarningsModule {}
