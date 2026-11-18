import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Coupon, CouponRedemption, CouponRedemptionSchema, CouponSchema, CouponUsage, CouponUsageSchema } from './coupon.schema.js';
import { User, UserSchema } from '../users/user.schema.js';
import { Space, SpaceSchema } from '../spaces/space.schema.js';
import { CouponsService } from './coupons.service.js';
import { CouponsJob } from './coupons.job.js';
import { AdminCouponsController } from './admin-coupons.controller.js';
import { CouponsController } from './coupons.controller.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Coupon.name, schema: CouponSchema },
      { name: CouponUsage.name, schema: CouponUsageSchema },
      { name: CouponRedemption.name, schema: CouponRedemptionSchema },
      { name: User.name, schema: UserSchema },
      { name: Space.name, schema: SpaceSchema },
    ]),
  ],
  providers: [CouponsService, CouponsJob],
  controllers: [AdminCouponsController, CouponsController],
  exports: [CouponsService],
})
export class CouponsModule {}
