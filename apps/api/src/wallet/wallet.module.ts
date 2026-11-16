import { Module, OnModuleInit } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Wallet, WalletEntry, WalletEntrySchema, WalletSchema } from './wallet.schema.js';
import { WalletService } from './wallet.service.js';
import { WalletController } from './wallet.controller.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { PaymentsService } from '../payments/payments.service.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: WalletEntry.name, schema: WalletEntrySchema },
      { name: Wallet.name, schema: WalletSchema },
    ]),
    PaymentsModule,
  ],
  providers: [WalletService],
  controllers: [WalletController],
  exports: [WalletService],
})
export class WalletModule implements OnModuleInit {
  constructor(
    private readonly wallet: WalletService,
    private readonly payments: PaymentsService,
  ) {}

  onModuleInit() {
    this.payments.registerHandler('wallet_topup', async (p) => {
      await this.wallet.credit(p.userId, p.amount, {
        kind: 'topup',
        description: 'شارژ کیف پول از درگاه',
        idempotencyKey: `payment:${p.id}`,
        ref: { type: 'payment', id: p.id },
      });
    });
  }
}
