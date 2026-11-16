import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { type HydratedDocument, Types } from 'mongoose';
import type { OrderStatus } from '@seko/shared';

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
  createdAt: Date;
  updatedAt: Date;
}
export type ProductDocument = HydratedDocument<Product>;
export const ProductSchema = SchemaFactory.createForClass(Product);

export const toProductDto = (p: ProductDocument, admin = false) => ({
  id: p.id,
  title: p.title,
  slug: p.slug,
  description: p.description,
  price: p.price,
  category: p.category,
  imageFileIds: p.imageFileIds.map(String),
  inStock: p.stock > 0,
  ...(admin ? { stock: p.stock, active: p.active, createdAt: p.createdAt, updatedAt: p.updatedAt } : {}),
});

@Schema({ _id: false })
export class OrderItem {
  @Prop({ type: Types.ObjectId, required: true }) productId: Types.ObjectId;
  /** Title and price are snapshots taken when the order was placed. */
  @Prop({ required: true }) title: string;
  @Prop({ required: true }) price: number;
  @Prop({ required: true, min: 1 }) qty: number;
  @Prop({ required: true }) lineTotal: number;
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
  @Prop() paidAt?: Date;
  /** Set when stock went back to the shelf (cancel), so it is released only once. */
  @Prop() restockedAt?: Date;
  createdAt: Date;
}
export type OrderDocument = HydratedDocument<Order>;
export const OrderSchema = SchemaFactory.createForClass(Order);
OrderSchema.index({ status: 1, createdAt: -1 });

export const toOrderDto = (o: OrderDocument) => ({
  id: o.id,
  number: o.number,
  items: o.items.map((i) => ({ productId: String(i.productId), title: i.title, price: i.price, qty: i.qty, lineTotal: i.lineTotal })),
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
