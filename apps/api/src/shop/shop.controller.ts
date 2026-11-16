import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, Types } from 'mongoose';
import { z } from 'zod';
import {
  OrderStatus, digitsSchema, mobileSchema, normalizePersianText, slugSchema, tomanSchema,
} from '@seko/shared';
import { ProductsService } from './products.service.js';
import { OrdersService } from './orders.service.js';
import { toOrderDto, toProductDto, type OrderDocument } from './shop.schema.js';
import { User } from '../users/user.schema.js';
import { Public } from '../auth/public.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';

const text = (min: number, max: number) => z.string().transform(normalizePersianText).pipe(z.string().min(min).max(max));
const PageQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
const CatalogueQuery = PageQuery.extend({ q: z.string().max(60).optional(), category: z.string().max(40).optional() });

const ProductBody = z.object({
  title: text(2, 120),
  slug: slugSchema,
  description: z.string().max(5000).default(''),
  price: tomanSchema,
  category: text(1, 40),
  imageFileIds: z.array(z.string()).max(8).default([]),
  stock: z.coerce.number().int().min(0).max(1_000_000),
  active: z.boolean().default(true),
});
const ProductPatch = z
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
const StatusBody = z.object({ status: z.enum(statuses) });

const withRedirect = (r: { order: OrderDocument; redirectUrl?: string }) => ({
  order: toOrderDto(r.order),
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
    return { ...r, items: r.items.map((p) => toProductDto(p)), categories };
  }

  @Get(':slug')
  async get(@Param('slug') slug: string) {
    return toProductDto(await this.products.bySlug(slug));
  }
}

@Controller('shop/orders')
export class ShopOrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Post()
  async create(@CurrentUser() user: UserDocument, @Body() body: unknown) {
    return withRedirect(await this.orders.create(user, parse(OrderBody, body)));
  }

  @Get()
  async mine(@CurrentUser() user: UserDocument, @Query() query: unknown) {
    const { page, limit } = parse(PageQuery, query);
    const r = await this.orders.list({ userId: user._id }, page, limit);
    return { ...r, items: r.items.map(toOrderDto) };
  }

  @Get(':id')
  async get(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return toOrderDto(await this.orders.findOwned(user, id));
  }

  @Post(':id/pay')
  @HttpCode(200)
  async pay(@CurrentUser() user: UserDocument, @Param('id') id: string, @Body() body: unknown) {
    const { payWith } = parse(z.object({ payWith: PayWith }), body);
    return withRedirect(await this.orders.pay(user, id, payWith));
  }

  @Post(':id/cancel')
  @HttpCode(200)
  async cancel(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return toOrderDto(await this.orders.cancelByOwner(user, id));
  }
}

@Controller('admin/shop')
@Roles('super_admin')
export class AdminShopController {
  constructor(
    private readonly products: ProductsService,
    private readonly orders: OrdersService,
    @InjectModel(User.name) private readonly users: Model<User>,
  ) {}

  @Get('products')
  async listProducts(@Query() query: unknown) {
    const q = parse(CatalogueQuery, query);
    const r = await this.products.list({ ...q, activeOnly: false });
    return { ...r, items: r.items.map((p) => toProductDto(p, true)) };
  }

  @Post('products')
  async createProduct(@CurrentUser() admin: UserDocument, @Body() body: unknown) {
    return toProductDto(await this.products.create(admin, parse(ProductBody, body)), true);
  }

  @Patch('products/:id')
  async updateProduct(@CurrentUser() admin: UserDocument, @Param('id') id: string, @Body() body: unknown) {
    return toProductDto(await this.products.update(admin, id, parse(ProductPatch, body)), true);
  }

  @Delete('products/:id')
  @HttpCode(204)
  async deleteProduct(@Param('id') id: string) {
    await this.products.remove(id);
  }

  @Get('orders')
  async listOrders(@Query() query: unknown) {
    const { status, page, limit } = parse(AdminOrdersQuery, query);
    const r = await this.orders.list({ status }, page, limit);
    const users = await this.users
      .find({ _id: { $in: r.items.map((o) => o.userId) } })
      .select({ mobile: 1, firstName: 1, lastName: 1 })
      .lean<{ _id: Types.ObjectId; mobile: string; firstName?: string; lastName?: string }[]>();
    const byId = new Map(users.map((u) => [String(u._id), u]));
    return {
      ...r,
      items: r.items.map((o) => {
        const u = byId.get(String(o.userId));
        const name = [u?.firstName, u?.lastName].filter(Boolean).join(' ') || undefined;
        return { ...toOrderDto(o), user: u ? { id: String(u._id), mobile: u.mobile, name } : undefined };
      }),
    };
  }

  @Get('orders/:id')
  async getOrder(@Param('id') id: string) {
    return toOrderDto(await this.orders.findById(id));
  }

  @Patch('orders/:id/status')
  async setStatus(@CurrentUser() admin: UserDocument, @Param('id') id: string, @Body() body: unknown) {
    const { status } = parse(StatusBody, body);
    return toOrderDto(await this.orders.setStatusByAdmin(admin, id, status));
  }
}
