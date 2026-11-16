import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Payment, PaymentSchema } from './payment.schema.js';
import { PaymentsService } from './payments.service.js';
import { MockGatewayController, PaymentsController } from './payments.controller.js';
import { MockZibalGateway, PAYMENT_GATEWAY } from './gateway.js';
import { ZibalGateway } from './zibal.gateway.js';
import { REDIS } from '../common/redis.module.js';
import { env } from '../config/env.js';
import type { Redis } from 'ioredis';

@Module({
  imports: [MongooseModule.forFeature([{ name: Payment.name, schema: PaymentSchema }])],
  providers: [PaymentsService, {
      provide: PAYMENT_GATEWAY,
      inject: [REDIS],
      useFactory: (redis: Redis) => {
        const e = env();
        return e.PAYMENT_DRIVER === 'zibal'
          ? new ZibalGateway({ merchant: e.ZIBAL_MERCHANT!, baseUrl: e.ZIBAL_BASE_URL })
          : new MockZibalGateway(redis);
      },
    }],
  controllers: [MockGatewayController, PaymentsController],
  exports: [PaymentsService, PAYMENT_GATEWAY],
})
export class PaymentsModule {}
