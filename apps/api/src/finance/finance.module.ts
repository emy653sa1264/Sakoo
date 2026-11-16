import { Body, Controller, Get, Module, Post, Query } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { z } from 'zod';
import { TRAINING_MODELS } from '../training/training.schemas.js';
import { TrainingModule } from '../training/training.module.js';
import { TuitionPayment, TuitionPaymentSchema } from '../tuition/tuition.schema.js';
import { WalletEntry, WalletEntrySchema } from '../wallet/wallet.schema.js';
import { UsersModule } from '../users/users.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';
import { TuitionReminder, TuitionReminderSchema } from './reminder.schema.js';
import { CoachFinanceService } from './finance.service.js';

const period = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'ماه معتبر نیست.');
const FinanceQuery = z.object({ period: period.optional() });
const ReminderBody = z.union([
  z.object({ all: z.literal(true) }).strict(),
  z.object({ classId: z.string().min(1).max(64), studentId: z.string().min(1).max(64), period }).strict(),
]);

/**
 * Coach finance report and payment reminders.
 * `GET /coach/finance?period=YYYY-MM` (one of the last 12 Jalali months);
 * `POST /coach/finance/reminders` `{ classId, studentId, period }` | `{ all: true }` → 201 `{ sent, skipped }`.
 */
@Controller('coach/finance')
@Roles('coach')
export class CoachFinanceController {
  constructor(private readonly finance: CoachFinanceService) {}

  @Get()
  get(@CurrentUser() user: UserDocument, @Query() query: unknown) {
    return this.finance.overview(user._id, parse(FinanceQuery, query).period);
  }

  @Post('reminders')
  remind(@CurrentUser() user: UserDocument, @Body() body: unknown) {
    return this.finance.remind(user._id, parse(ReminderBody, body));
  }
}

@Module({
  imports: [
    MongooseModule.forFeature([
      ...TRAINING_MODELS,
      { name: TuitionPayment.name, schema: TuitionPaymentSchema },
      { name: WalletEntry.name, schema: WalletEntrySchema },
      { name: TuitionReminder.name, schema: TuitionReminderSchema },
    ]),
    TrainingModule,
    UsersModule,
    NotificationsModule,
  ],
  providers: [CoachFinanceService],
  controllers: [CoachFinanceController],
})
export class FinanceModule {}
