import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { OrderPartStatus, normalizePersianText } from '@seko/shared';
import { ProductsService } from './products.service.js';
import { OrdersService } from './orders.service.js';
import { StoresService } from './stores.service.js';
import { toStoreDto } from './store.schema.js';
import { toProductDto, toSellerOrderDto } from './shop.schema.js';
import { PageQuery, ProductBody, ProductPatch, productDtos, trackingCodeSchema } from './shop.controller.js';
import { Roles } from '../auth/roles.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';
import { jalaliMonthStart, tehranDate, tehranInstant } from '../training/tehran.js';

const text = (min: number, max: number) => z.string().transform(normalizePersianText).pipe(z.string().min(min).max(max));
const StorePatch = z
  .object({
    name: text(2, 60),
    description: z.string().transform(normalizePersianText).pipe(z.string().max(1000)),
    logoFileId: z.string().min(1).max(40),
    provinceId: z.string().min(1).max(60),
    cityId: z.string().min(1).max(60),
  })
  .partial();
const partStatuses = Object.values(OrderPartStatus) as [OrderPartStatus, ...OrderPartStatus[]];
const SellerOrdersQuery = PageQuery.extend({ status: z.enum(partStatuses).optional() });
const SellerProductsQuery = PageQuery.extend({ q: z.string().max(60).optional() });
const ShipBody = z.object({ trackingCode: trackingCodeSchema });
const CancelBody = z.object({ reason: text(2, 300) });

/**
 * The seller's own area. Every route is scoped to the caller: their store, products whose sellerId is theirs and the
 * part of an order holding their items. Anything else answers 404.
 */
@Controller('seller')
@Roles('seller')
export class SellerController {
  constructor(
    private readonly products: ProductsService,
    private readonly orders: OrdersService,
    private readonly stores: StoresService,
  ) {}

  @Get('store')
  async store(@CurrentUser() user: UserDocument) {
    const s = await this.stores.mine(user._id);
    return toStoreDto(s, this.stores.cityName(s.cityId));
  }

  /** Name, description, logo and city; the slug never changes. */
  @Patch('store')
  async updateStore(@CurrentUser() user: UserDocument, @Body() body: unknown) {
    const s = await this.stores.update(user._id, parse(StorePatch, body ?? {}));
    return toStoreDto(s, this.stores.cityName(s.cityId));
  }

  @Get('dashboard')
  async dashboard(@CurrentUser() user: UserDocument) {
    const monthStart = tehranInstant(jalaliMonthStart(tehranDate()), '00:00');
    const [d, productCount] = await Promise.all([
      this.orders.sellerDashboard(user._id, monthStart),
      this.products.list({ page: 1, limit: 1, activeOnly: false, seller: user._id }).then((r) => r.total),
    ]);
    return { ...d, productCount };
  }

  @Get('products')
  async listProducts(@CurrentUser() user: UserDocument, @Query() query: unknown) {
    const q = parse(SellerProductsQuery, query);
    const r = await this.products.list({ ...q, activeOnly: false, seller: user._id });
    return { ...r, items: await productDtos(this.products, r.items, true) };
  }

  @Post('products')
  async createProduct(@CurrentUser() user: UserDocument, @Body() body: unknown) {
    return toProductDto(await this.products.create(user, parse(ProductBody, body), user._id), true);
  }

  @Patch('products/:id')
  async updateProduct(@CurrentUser() user: UserDocument, @Param('id') id: string, @Body() body: unknown) {
    return toProductDto(await this.products.updateOwn(user, id, parse(ProductPatch, body)), true);
  }

  @Get('orders')
  async listOrders(@CurrentUser() user: UserDocument, @Query() query: unknown) {
    const { status, page, limit } = parse(SellerOrdersQuery, query);
    const r = await this.orders.listForSeller(user._id, status, page, limit);
    return { ...r, items: r.items.map((o) => toSellerOrderDto(o, user._id)) };
  }

  @Get('orders/:id')
  async getOrder(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return toSellerOrderDto(await this.orders.findForSeller(user._id, id), user._id);
  }

  @Post('orders/:id/process')
  @HttpCode(200)
  async process(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return toSellerOrderDto(await this.orders.sellerMove(user, id, 'processing', {}), user._id);
  }

  @Post('orders/:id/ship')
  @HttpCode(200)
  async ship(@CurrentUser() user: UserDocument, @Param('id') id: string, @Body() body: unknown) {
    const { trackingCode } = parse(ShipBody, body ?? {});
    return toSellerOrderDto(await this.orders.sellerMove(user, id, 'shipped', { trackingCode }), user._id);
  }

  /** Before shipping only; refunds this part to the buyer's wallet and restocks its items. */
  @Post('orders/:id/cancel')
  @HttpCode(200)
  async cancel(@CurrentUser() user: UserDocument, @Param('id') id: string, @Body() body: unknown) {
    const { reason } = parse(CancelBody, body ?? {});
    return toSellerOrderDto(await this.orders.sellerMove(user, id, 'cancelled', { reason }), user._id);
  }
}
