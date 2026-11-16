import { Module, OnModuleInit } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Order, OrderSchema, Product, ProductSchema } from './shop.schema.js';
import { ProductsService } from './products.service.js';
import { OrdersService } from './orders.service.js';
import { ExpiryJob } from './expiry.job.js';
import { AdminShopController, ShopCatalogueController, ShopOrdersController, ShopStoresController } from './shop.controller.js';
import { SellerController } from './seller.controller.js';
import { StoresModule } from './stores.module.js';
import { WalletModule } from '../wallet/wallet.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { PaymentsService } from '../payments/payments.service.js';
import { FilesModule } from '../files/files.controller.js';
import { UsersModule } from '../users/users.module.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Product.name, schema: ProductSchema },
      { name: Order.name, schema: OrderSchema },
    ]),
    WalletModule,
    PaymentsModule,
    FilesModule,
    UsersModule,
    StoresModule,
  ],
  providers: [ProductsService, OrdersService, ExpiryJob],
  controllers: [ShopCatalogueController, ShopStoresController, ShopOrdersController, AdminShopController, SellerController],
  exports: [ProductsService],
})
export class ShopModule implements OnModuleInit {
  constructor(
    private readonly orders: OrdersService,
    private readonly payments: PaymentsService,
  ) {}

  onModuleInit() {
    this.payments.registerHandler('shop_order', (p) => this.orders.onPaymentPaid(p));
  }
}
