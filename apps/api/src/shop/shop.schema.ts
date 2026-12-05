import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { type HydratedDocument, Types } from 'mongoose';
import type { OrderPartStatus, OrderStatus } from '@seko/shared';

@Schema({ timestamps: true })
export class Product {
  @Prop({ required: true }) title: string;
  @Prop({ required: true, unique: true }) slug: string;
  @Prop({ default: '' }) description: string;
  /** Toman. */
  @Prop({ required: true, min: 1 }) price: number;
  @Prop({ required: true, index: true }) category: string;
  @Prop({ type: [Types.ObjectId], default: [] }) imageFileIds: Types.ObjectId[];
  /** Units available; reserved atomically when an order is placed. */
  @Prop({ required: true, min: 0 }) stock: number;
  @Prop({ required: true, default: true, index: true }) active: boolean;
  /** Store owner selling it; absent = SEKO's own shop (managed by the admin). */
  @Prop({ type: Types.ObjectId, index: true }) sellerId?: Types.ObjectId;
  /** Deactivated by the admin: the seller cannot switch it back on. */
  @Prop() adminDisabled?: boolean;
  createdAt: Date;
  updatedAt: Date;
}
export type ProductDocument = HydratedDocument<Product>;
export const ProductSchema = SchemaFactory.createForClass(Product);

export interface SellerRef {
  name: string;
  slug: string;
}

/** `seller`: the store selling it (null = SEKO's own shop); `admin` adds stock/active and, for sellers, the owner id. */
export const toProductDto = (p: ProductDocument, admin = false, seller: SellerRef | null = null) => ({
  id: p.id,
  title: p.title,
  slug: p.slug,
  description: p.description,
  price: p.price,
  category: p.category,
  imageFileIds: p.imageFileIds.map(String),
  inStock: p.stock > 0,
  seller,
  ...(admin
    ? {
        stock: p.stock,
        active: p.active,
        adminDisabled: !!p.adminDisabled,
        ...(p.sellerId ? { sellerId: String(p.sellerId) } : {}),
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
      }
    : {}),
});

@Schema({ _id: false })
export class OrderItem {
  @Prop({ type: Types.ObjectId, required: true }) productId: Types.ObjectId;
  /** Title and price are snapshots taken when the order was placed. */
  @Prop({ required: true }) title: string;
  @Prop({ required: true }) price: number;
  @Prop({ required: true, min: 1 }) qty: number;
  @Prop({ required: true }) lineTotal: number;
  /** Seller of the product when ordered; absent = SEKO. */
  @Prop({ type: Types.ObjectId }) sellerId?: Types.ObjectId;
}

/** One seller's share of a paid order (SEKO's own items: sellerId null), fulfilled and settled on its own. */
@Schema({ _id: false })
export class OrderPart {
  @Prop({ type: Types.ObjectId, default: null }) sellerId: Types.ObjectId | null;
  /** Sum of this seller's line totals (Toman). */
  @Prop({ required: true }) subtotal: number;
  @Prop({ required: true, type: String }) status: OrderPartStatus;
  @Prop() trackingCode?: string;
  @Prop() cancelReason?: string;
  @Prop() shippedAt?: Date;
  @Prop() deliveredAt?: Date;
  @Prop() cancelledAt?: Date;
  /** Buyer reported a problem with a shipped part: no automatic payout until the admin resolves it. */
  @Prop() disputedAt?: Date;
  @Prop() disputeReason?: string;
  /** Seller credited (sellers only). */
  @Prop() settledAt?: Date;
  /** Toman credited to the seller: subtotal minus the commission, rounded down. */
  @Prop() payout?: number;
  @Prop() commissionPercent?: number;
}

@Schema({ _id: false })
export class Shipping {
  @Prop({ required: true }) fullName: string;
  @Prop({ required: true }) mobile: string;
  @Prop({ required: true }) provinceId: string;
  @Prop({ required: true }) cityId: string;
  @Prop({ required: true }) address: string;
  @Prop({ required: true }) postalCode: string;
}

@Schema({ _id: false })
export class OrderHistory {
  @Prop({ required: true, type: String }) status: OrderStatus;
  @Prop({ required: true }) at: Date;
  @Prop({ type: Types.ObjectId }) by?: Types.ObjectId;
}

@Schema({ timestamps: true })
export class Order {
  @Prop({ required: true, unique: true }) number: string;
  @Prop({ type: Types.ObjectId, required: true, index: true }) userId: Types.ObjectId;
  @Prop({ type: [SchemaFactory.createForClass(OrderItem)], required: true }) items: OrderItem[];
  /** Toman, computed server-side. */
  @Prop({ required: true }) total: number;
  @Prop({ required: true, type: String, index: true }) status: OrderStatus;
  @Prop({ required: true, type: String }) payWith: 'wallet' | 'gateway';
  @Prop({ type: String }) paymentId?: string;
  @Prop({ type: SchemaFactory.createForClass(Shipping), required: true }) shipping: Shipping;
  @Prop({ type: [SchemaFactory.createForClass(OrderHistory)], default: [] }) history: OrderHistory[];
  /** Set when the order is paid: one part per seller (SEKO = sellerId null). Empty while unpaid. */
  @Prop({ type: [SchemaFactory.createForClass(OrderPart)], default: [] }) parts: OrderPart[];
  @Prop() paidAt?: Date;
  /** The coach whose store link brought this order. */
  @Prop({ type: Types.ObjectId }) referrerId?: Types.ObjectId;
  /** Set when stock went back to the shelf (cancel), so it is released only once. */
  @Prop() restockedAt?: Date;
  createdAt: Date;
}
export type OrderDocument = HydratedDocument<Order>;
export const OrderSchema = SchemaFactory.createForClass(Order);
OrderSchema.index({ status: 1, createdAt: -1 });
OrderSchema.index({ 'parts.sellerId': 1, createdAt: -1 });
OrderSchema.index({ 'parts.status': 1, 'parts.shippedAt': 1 });

export const partKey = (sellerId: Types.ObjectId | null | undefined) => (sellerId ? String(sellerId) : 'seko');

const partDto = (p: OrderPart, stores: Map<string, SellerRef>, withPayout: boolean) => ({
  key: partKey(p.sellerId),
  sellerId: p.sellerId ? String(p.sellerId) : null,
  store: p.sellerId ? (stores.get(String(p.sellerId)) ?? null) : null,
  subtotal: p.subtotal,
  status: p.status,
  trackingCode: p.trackingCode,
  cancelReason: p.cancelReason,
  shippedAt: p.shippedAt,
  deliveredAt: p.deliveredAt,
  cancelledAt: p.cancelledAt,
  disputed: !!p.disputedAt,
  disputeReason: p.disputeReason,
  ...(withPayout ? { settledAt: p.settledAt, payout: p.payout, commissionPercent: p.commissionPercent } : {}),
});

const itemDto = (i: OrderItem) => ({
  productId: String(i.productId),
  title: i.title,
  price: i.price,
  qty: i.qty,
  lineTotal: i.lineTotal,
  ...(i.sellerId ? { sellerId: String(i.sellerId) } : {}),
});

/** Buyer/admin view. `stores` names the sellers of the parts; `admin` adds each part's settlement. */
export const toOrderDto = (o: OrderDocument, stores: Map<string, SellerRef> = new Map(), admin = false) => ({
  id: o.id,
  number: o.number,
  items: o.items.map(itemDto),
  parts: (o.parts ?? []).map((p) => partDto(p, stores, admin)),
  total: o.total,
  status: o.status,
  payWith: o.payWith,
  paymentId: o.paymentId,
  shipping: {
    fullName: o.shipping.fullName,
    mobile: o.shipping.mobile,
    provinceId: o.shipping.provinceId,
    cityId: o.shipping.cityId,
    address: o.shipping.address,
    postalCode: o.shipping.postalCode,
  },
  history: o.history.map((h) => ({ status: h.status, at: h.at })),
  paidAt: o.paidAt,
  createdAt: o.createdAt,
});

/** A seller's view of an order: only their items, their part and the shipping address (no total, no other sellers). */
export const toSellerOrderDto = (o: OrderDocument, sellerId: Types.ObjectId) => {
  const part = o.parts.find((p) => p.sellerId && p.sellerId.equals(sellerId))!;
  return {
    id: o.id,
    number: o.number,
    items: o.items.filter((i) => i.sellerId?.equals(sellerId)).map(itemDto),
    part: partDto(part, new Map(), true),
    shipping: toOrderDto(o).shipping,
    paidAt: o.paidAt,
    createdAt: o.createdAt,
  };
};
