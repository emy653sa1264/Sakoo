import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Payment, PaymentSchema } from './payment.schema.js';
import { PaymentsService } from './payments.service.js';
import { MockGatewayController, PaymentsController } from './payments.controller.js';
import { MockZibalGateway, PAYMENT_GATEWAY } from './gateway.js';

@Module({
  imports: [MongooseModule.forFeature([{ name: Payment.name, schema: PaymentSchema }])],
  providers: [PaymentsService, { provide: PAYMENT_GATEWAY, useClass: MockZibalGateway }],
  controllers: [MockGatewayController, PaymentsController],
  exports: [PaymentsService, PAYMENT_GATEWAY],
})
export class PaymentsModule {}
