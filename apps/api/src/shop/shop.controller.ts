import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, Types, isValidObjectId } from 'mongoose';
import { z } from 'zod';
import {
  OrderStatus, digitsSchema, mobileSchema, normalizePersianText, slugSchema, toAsciiDigits, tomanSchema,
} from '@seko/shared';
import { ProductsService, type SellerScope } from './products.service.js';
import { OrdersService } from './orders.service.js';
import { StoresService } from './stores.service.js';
import { toStoreDto, toStoreTerms } from './store.schema.js';
import { toOrderDto, toProductDto, type OrderDocument, type ProductDocument } from './shop.schema.js';
import { User } from '../users/user.schema.js';
import { Public } from '../auth/public.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';

const text = (min: number, max: number) => z.string().transform(normalizePersianText).pipe(z.string().min(min).max(max));
export const PageQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
const CatalogueQuery = PageQuery.extend({ q: z.string().max(60).optional(), category: z.string().max(40).optional() });

/** Product form (admin and sellers share it). */
export const ProductBody = z.object({
  title: text(2, 120),
  slug: slugSchema,
  description: z.string().max(5000).default(''),
  price: tomanSchema,
  category: text(1, 40),
  imageFileIds: z.array(z.string()).max(8).default([]),
  stock: z.coerce.number().int().min(0).max(1_000_000),
  active: z.boolean().default(true),
});
export const ProductPatch = z
  .object({
    title: text(2, 120),
    slug: slugSchema,
    description: z.string().max(5000),
    price: tomanSchema,
    category: text(1, 40),
    imageFileIds: z.array(z.string()).max(8),
    stock: z.coerce.number().int().min(0).max(1_000_000),
    active: z.boolean(),
  })
  .partial();

const PayWith = z.enum(['wallet', 'gateway']);
const OrderBody = z.object({
  items: z
    .array(z.object({ productId: z.string(), qty: z.coerce.number().int().min(1).max(20) }))
    .min(1, 'سبد خرید خالی است.')
    .max(20),
  payWith: PayWith,
  /** The coach code from a «store link», kept by the browser for a week. */
  ref: z.string().regex(/^\d{4}$/).optional(),
  shipping: z.object({
    fullName: text(3, 80),
    mobile: mobileSchema,
    provinceId: z.string().min(1).max(60),
    cityId: z.string().min(1).max(60),
    address: text(10, 300),
    postalCode: digitsSchema(10),
  }),
});
const statuses = Object.values(OrderStatus) as [OrderStatus, ...OrderStatus[]];
const AdminOrdersQuery = PageQuery.extend({ status: z.enum(statuses).optional() });
/** Tracking codes are stored with ASCII digits. */
const DisputeBody = z.object({ reason: z.string().trim().min(10, 'مشکل را در چند کلمه توضیح دهید.').max(500) });

export const trackingCodeSchema = z.string().transform((v) => toAsciiDigits(v).trim()).pipe(z.string().min(1).max(60));
const StatusBody = z.object({
  status: z.enum(statuses),
  /** Move this seller's part instead of SEKO's own (disputes). */
  sellerId: z.string().max(40).optional(),
  trackingCode: trackingCodeSchema.optional(),
});
const AdminProductsQuery = CatalogueQuery.extend({ seller: z.string().max(40).optional() });
const StoreTermsBody = z
  .object({
    active: z.boolean(),
    commissionPercent: z.number().int('درصد باید عدد صحیح باشد.').min(0).max(100).nullable(),
    contractNumber: z.string().trim().max(60),
    contractDate: z.string().trim().max(20),
    contractFileId: z.string().max(40),
  })
  .partial()
  .strict();

/** Order DTO with the store names of its sellers' parts. */
async function orderDto(products: ProductsService, o: OrderDocument, admin = false) {
  return toOrderDto(o, await products.sellersOf(o.parts), admin);
}
export async function productDtos(products: ProductsService, items: ProductDocument[], admin = false) {
  const sellers = await products.sellersOf(items);
  return items.map((p) => toProductDto(p, admin, p.sellerId ? (sellers.get(String(p.sellerId)) ?? null) : null));
}

const withRedirect = async (products: ProductsService, r: { order: OrderDocument; redirectUrl?: string }) => ({
  order: await orderDto(products, r.order),
  ...(r.redirectUrl ? { redirectUrl: r.redirectUrl } : {}),
});

@Public()
@Controller('shop/products')
export class ShopCatalogueController {
  constructor(private readonly products: ProductsService) {}

  @Get()
  async list(@Query() query: unknown) {
    const q = parse(CatalogueQuery, query);
    const [r, categories] = await Promise.all([this.products.list({ ...q, activeOnly: true }), this.products.categories()]);
    return { ...r, items: await productDtos(this.products, r.items), categories };
  }

  @Get(':slug')
  async get(@Param('slug') slug: string) {
    return (await productDtos(this.products, [await this.products.bySlug(slug)]))[0];
  }
}

/** Public store page: the store and its active products (a deactivated store is 404). */
@Public()
@Controller('shop/stores')
export class ShopStoresController {
  constructor(
    private readonly products: ProductsService,
    private readonly stores: StoresService,
  ) {}

  @Get(':slug')
  async get(@Param('slug') slug: string, @Query() query: unknown) {
    const { page, limit } = parse(PageQuery, query);
    const store = await this.stores.activeBySlug(slug);
    const r = await this.products.list({ page, limit, activeOnly: true, seller: store.ownerId });
    return { store: toStoreDto(store, this.stores.cityName(store.cityId)), ...r, items: await productDtos(this.products, r.items) };
  }
}

@Controller('shop/orders')
export class ShopOrdersController {
  constructor(
    private readonly orders: OrdersService,
    private readonly products: ProductsService,
  ) {}

  @Post()
  async create(@CurrentUser() user: UserDocument, @Body() body: unknown) {
    return withRedirect(this.products, await this.orders.create(user, parse(OrderBody, body)));
  }

  @Get()
  async mine(@CurrentUser() user: UserDocument, @Query() query: unknown) {
    const { page, limit } = parse(PageQuery, query);
    const r = await this.orders.list({ userId: user._id }, page, limit);
    const stores = await this.products.sellersOf(r.items.flatMap((o) => o.parts));
    return { ...r, items: r.items.map((o) => toOrderDto(o, stores)) };
  }

  @Get(':id')
  async get(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return orderDto(this.products, await this.orders.findOwned(user, id));
  }

  @Post(':id/pay')
  @HttpCode(200)
  async pay(@CurrentUser() user: UserDocument, @Param('id') id: string, @Body() body: unknown) {
    const { payWith } = parse(z.object({ payWith: PayWith }), body);
    return withRedirect(this.products, await this.orders.pay(user, id, payWith));
  }

  @Post(':id/cancel')
  @HttpCode(200)
  async cancel(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return orderDto(this.products, await this.orders.cancelByOwner(user, id));
  }

  /** «گزارش مشکل» for one shipped part: stops its automatic payout until the admin resolves it. */
  @Post(':id/parts/:key/dispute')
  @HttpCode(200)
  async dispute(@CurrentUser() user: UserDocument, @Param('id') id: string, @Param('key') key: string, @Body() body: unknown) {
    const { reason } = parse(DisputeBody, body ?? {});
    return orderDto(this.products, await this.orders.disputePart(user, id, key, reason));
  }

  /** «دریافت کردم» for one part (`key` = the seller's id, or `seko`); settles a seller's part. */
  @Post(':id/parts/:key/confirm')
  @HttpCode(200)
  async confirm(@CurrentUser() user: UserDocument, @Param('id') id: string, @Param('key') key: string) {
    return orderDto(this.products, await this.orders.confirmReceipt(user, id, key));
  }
}

@Controller('admin/shop')
@Roles('super_admin')
export class AdminShopController {
  constructor(
    private readonly products: ProductsService,
    private readonly orders: OrdersService,
    private readonly stores: StoresService,
    @InjectModel(User.name) private readonly users: Model<User>,
  ) {}

  private async userSummaries(ids: Types.ObjectId[]) {
    const users = await this.users
      .find({ _id: { $in: ids } })
      .select({ mobile: 1, firstName: 1, lastName: 1 })
      .lean<{ _id: Types.ObjectId; mobile: string; firstName?: string; lastName?: string }[]>();
    return new Map(
      users.map((u) => [String(u._id), { id: String(u._id), mobile: u.mobile, name: [u.firstName, u.lastName].filter(Boolean).join(' ') || undefined }]),
    );
  }

  /** `seller`: a store owner's id, or `seko` for SEKO's own products. */
  @Get('products')
  async listProducts(@Query() query: unknown) {
    const { seller, ...q } = parse(AdminProductsQuery, query);
    const scope: SellerScope = seller === 'seko' ? 'seko' : seller && isValidObjectId(seller) ? new Types.ObjectId(seller) : undefined;
    const r = await this.products.list({ ...q, activeOnly: false, seller: scope });
    return { ...r, items: await productDtos(this.products, r.items, true) };
  }

  @Post('products')
  async createProduct(@CurrentUser() admin: UserDocument, @Body() body: unknown) {
    return toProductDto(await this.products.create(admin, parse(ProductBody, body)), true);
  }

  @Patch('products/:id')
  async updateProduct(@CurrentUser() admin: UserDocument, @Param('id') id: string, @Body() body: unknown) {
    return (await productDtos(this.products, [await this.products.update(admin, id, parse(ProductPatch, body))], true))[0];
  }

  @Delete('products/:id')
  @HttpCode(204)
  async deleteProduct(@Param('id') id: string) {
    await this.products.remove(id);
  }

  @Get('stores')
  async listStores(@Query() query: unknown) {
    const { page, limit, q } = parse(PageQuery.extend({ q: z.string().max(60).optional() }), query);
    const r = await this.stores.list(page, limit, q);
    const owners = r.items.map((s) => s.ownerId);
    const [users, counts] = await Promise.all([this.userSummaries(owners), this.products.countBySeller(owners)]);
    const countOf = new Map(counts.map((c) => [String(c._id), c.n]));
    return {
      ...r,
      items: r.items.map((s) => ({
        ...toStoreDto(s, this.stores.cityName(s.cityId)),
        ...toStoreTerms(s),
        ownerId: String(s.ownerId),
        owner: users.get(String(s.ownerId)),
        productCount: countOf.get(String(s.ownerId)) ?? 0,
      })),
    };
  }

  /** Deactivating a store hides all its products from the shop (they stay as they are for the seller). */
  @Patch('stores/:id')
  async updateStore(@CurrentUser() admin: UserDocument, @Param('id') id: string, @Body() body: unknown) {
    const s = await this.stores.setTerms(id, parse(StoreTermsBody, body), admin._id);
    return { ...toStoreDto(s, this.stores.cityName(s.cityId)), ...toStoreTerms(s) };
  }

  @Get('orders')
  async listOrders(@Query() query: unknown) {
    const { status, page, limit } = parse(AdminOrdersQuery, query);
    const r = await this.orders.list({ status }, page, limit);
    const [users, stores] = await Promise.all([
      this.userSummaries(r.items.map((o) => o.userId)),
      this.products.sellersOf(r.items.flatMap((o) => o.parts)),
    ]);
    return { ...r, items: r.items.map((o) => ({ ...toOrderDto(o, stores, true), user: users.get(String(o.userId)) })) };
  }

  @Get('orders/:id')
  async getOrder(@Param('id') id: string) {
    return orderDto(this.products, await this.orders.findById(id), true);
  }

  /** Moves SEKO's part (or `sellerId`'s part) of a paid order, or cancels an unpaid order. */
  @Patch('orders/:id/status')
  async setStatus(@CurrentUser() admin: UserDocument, @Param('id') id: string, @Body() body: unknown) {
    const { status, sellerId, trackingCode } = parse(StatusBody, body);
    return orderDto(this.products, await this.orders.setStatusByAdmin(admin, id, status, sellerId, trackingCode), true);
  }
}
