import { Body, Controller, Get, Module, OnModuleInit, Post, Query, Res } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import type { Response } from 'express';
import { z } from 'zod';
import { TuitionPayment, TuitionPaymentSchema } from './tuition.schema.js';
import { TuitionService } from './tuition.service.js';
import { TRAINING_MODELS } from '../training/training.schemas.js';
import { TrainingModule } from '../training/training.module.js';
import { WalletModule } from '../wallet/wallet.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { PaymentsService } from '../payments/payments.service.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';

const PayBody = z.object({
  classId: z.string().min(1),
  studentId: z.string().optional(),
  period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'ماه شهریه معتبر نیست.').optional(),
  payWith: z.enum(['wallet', 'gateway']),
});
const ListQuery = z.object({ studentId: z.string().optional() });

/**
 * Class tuition for students and parents. `POST /tuition/pay` is idempotent per class × student × Jalali month:
 * a repeat returns 200 `{ alreadyPaid: true }`. Wallet → 201 `{ tuition, balance }`; gateway → 201 `{ tuition, paymentId, redirectUrl }`.
 */
@Controller('tuition')
@Roles('student', 'parent')
export class TuitionController {
  constructor(private readonly tuition: TuitionService) {}

  @Get()
  list(@CurrentUser() user: UserDocument, @Query() query: unknown) {
    return this.tuition.list(user, parse(ListQuery, query).studentId);
  }

  @Post('pay')
  async pay(@CurrentUser() user: UserDocument, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const r = await this.tuition.pay(user, parse(PayBody, body));
    res.status(r.created ? 201 : 200);
    return r.body;
  }
}

@Module({
  imports: [
    MongooseModule.forFeature([...TRAINING_MODELS, { name: TuitionPayment.name, schema: TuitionPaymentSchema }]),
    TrainingModule,
    WalletModule,
    PaymentsModule,
    NotificationsModule,
  ],
  providers: [TuitionService],
  controllers: [TuitionController],
})
export class TuitionModule implements OnModuleInit {
  constructor(
    private readonly tuition: TuitionService,
    private readonly payments: PaymentsService,
  ) {}

  onModuleInit() {
    this.payments.registerHandler('tuition', (p) => this.tuition.onPaymentPaid(p));
  }
}
