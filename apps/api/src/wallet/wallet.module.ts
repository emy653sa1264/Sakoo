import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Wallet, WalletEntry, WalletEntrySchema, WalletSchema } from './wallet.schema.js';
import { WalletService } from './wallet.service.js';
import { WalletController } from './wallet.controller.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: WalletEntry.name, schema: WalletEntrySchema },
      { name: Wallet.name, schema: WalletSchema },
    ]),
  ],
  providers: [WalletService],
  controllers: [WalletController],
  exports: [WalletService],
})
export class WalletModule {}
