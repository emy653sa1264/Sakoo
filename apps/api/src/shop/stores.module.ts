import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Store, StoreSchema } from './store.schema.js';
import { StoresService } from './stores.service.js';
import { FilesModule } from '../files/files.controller.js';

/** Seller stores; separate from ShopModule so registrations (store on approval) can use it without the shop. */
@Module({
  imports: [MongooseModule.forFeature([{ name: Store.name, schema: StoreSchema }]), FilesModule],
  providers: [StoresService],
  exports: [StoresService],
})
export class StoresModule {}
