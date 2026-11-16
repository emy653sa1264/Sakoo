import { Injectable } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { type Connection, type Model, Types, isValidObjectId } from 'mongoose';
import type { OrderStatus } from '@seko/shared';
import { Order, OrderDocument, Shipping } from './shop.schema.js';
import { ProductsService } from './products.service.js';
import { WalletService } from '../wallet/wallet.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import type { PaymentDocument } from '../payments/payment.schema.js';
import { AppException } from '../common/errors.js';
import { DomainEvents, type OrderStatusChangedEvent } from '../notifications/domain-events.js';
import type { UserDocument } from '../users/user.schema.js';

export type PayWith = 'wallet' | 'gateway';
export interface OrderInput {
  items: { productId: string; qty: number }[];
  payWith: PayWith;
  shipping: Shipping;
}

/** Admin-allowed transitions. pending_payment → paid only happens through a payment. */
const NEXT: Record<OrderStatus, OrderStatus[]> = {
  pending_payment: ['cancelled'],
  paid: ['processing', 'cancelled'],
  processing: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: [],
  cancelled: [],
};

const notFound = () => new AppException('ORDER_NOT_FOUND', 'سفارش یافت نشد.', 404);
const unavailable = () => new AppException('PRODUCT_UNAVAILABLE', 'یکی از محصولات انتخاب‌شده دیگر موجود نیست.', 400);
const notPayable = () => new AppException('ORDER_NOT_PAYABLE', 'این سفارش در انتظار پرداخت نیست.', 409);

@Injectable()
export class OrdersService {
  constructor(
    @InjectModel(Order.name) private readonly orders: Model<Order>,
    @InjectConnection() private readonly connection: Connection,
    private readonly products: ProductsService,
    private readonly wallet: WalletService,
    private readonly payments: PaymentsService,
    private readonly events: EventEmitter2,
  ) {}

  private async nextNumber(): Promise<string> {
    // `counters` is shared with certificate serials, which keep a unique index on `key`: always carry one.
    const c = await this.connection
      .collection<{ _id: string; key?: string; seq: number }>('counters')
      .findOneAndUpdate({ _id: 'shop_order' }, { $inc: { seq: 1 }, $set: { key: 'shop_order' } }, { upsert: true, returnDocument: 'after' });
    return String(100_000 + (c?.seq ?? 0));
  }

  /** Places an order: prices from the DB, stock reserved atomically, then paid by wallet or sent to the gateway. */
  async create(user: UserDocument, input: OrderInput) {
    const qty = new Map<string, number>();
    for (const i of input.items) {
      if (!isValidObjectId(i.productId)) throw unavailable();
      qty.set(i.productId, (qty.get(i.productId) ?? 0) + i.qty);
    }
    const ids = [...qty.keys()].map((id) => new Types.ObjectId(id));
    const found = await this.products.findActive(ids);
    if (found.length !== ids.length) throw unavailable();
    const byId = new Map(found.map((p) => [p.id as string, p]));

    const reserved: [Types.ObjectId, number][] = [];
    for (const [id, n] of qty) {
      const p = byId.get(id)!;
      if (!(await this.products.reserve(p._id, n))) {
        await Promise.all(reserved.map(([rid, rn]) => this.products.release(rid, rn)));
        throw new AppException('OUT_OF_STOCK', `موجودی «${p.title}» کافی نیست.`, 409);
      }
      reserved.push([p._id, n]);
    }

    const items = [...qty].map(([id, n]) => {
      const p = byId.get(id)!;
      return { productId: p._id, title: p.title, price: p.price, qty: n, lineTotal: p.price * n };
    });
    const order = await this.orders.create({
      number: await this.nextNumber(),
      userId: user._id,
      items,
      total: items.reduce((s, i) => s + i.lineTotal, 0),
      status: 'pending_payment',
      payWith: input.payWith,
      shipping: input.shipping,
      history: [{ status: 'pending_payment', at: new Date(), by: user._id }],
    });

    if (input.payWith === 'gateway') return this.startGateway(user, order);
    try {
      return { order: await this.payFromWallet(user, order) };
    } catch (e) {
      // Placing + paying is one step for the user: if the wallet can't cover it, don't leave stock reserved.
      await this.cancel(order, 'pending_payment', user._id);
      throw e;
    }
  }

  /** Retry payment of a pending order. */
  async pay(user: UserDocument, id: string, payWith: PayWith) {
    const order = await this.findOwned(user, id);
    if (order.status !== 'pending_payment') throw notPayable();
    if (payWith === 'gateway') return this.startGateway(user, order);
    return { order: await this.payFromWallet(user, order) };
  }

  private async startGateway(user: UserDocument, order: OrderDocument) {
    const { redirectUrl } = await this.payments.start(user, {
      purpose: 'shop_order',
      amount: order.total,
      refId: order.id,
      description: `پرداخت سفارش ${order.number} فروشگاه سِکو`,
    });
    return { order, redirectUrl };
  }

  private async payFromWallet(user: UserDocument, order: OrderDocument) {
    await this.wallet.debit(user._id, order.total, {
      kind: 'shop_order',
      description: `خرید از فروشگاه — سفارش ${order.number}`,
      idempotencyKey: `order:${order.id}`,
      ref: { type: 'order', id: order.id },
    });
    const paid = await this.transition(order._id, 'pending_payment', 'paid', user._id, { paidAt: new Date(), payWith: 'wallet' });
    if (paid) return paid;
    const current = (await this.orders.findById(order._id))!;
    // A wallet-paid order (paidAt, no paymentId) consumed this very debit (same idempotency key): a parallel request won.
    if (current.paidAt && !current.paymentId) {
      if (current.status === 'paid') return current;
      throw notPayable();
    }
    // Paid by the gateway or cancelled while unpaid in the meantime: give the wallet money back.
    await this.refund(order, `order:${order.id}:revert`, user._id);
    throw notPayable();
  }

  /** Payment handler for purpose `shop_order` (idempotent). */
  async onPaymentPaid(payment: PaymentDocument) {
    const order = payment.refId && isValidObjectId(payment.refId) ? await this.orders.findById(payment.refId) : null;
    if (!order) return;
    const paid = await this.transition(order._id, 'pending_payment', 'paid', undefined, {
      paidAt: new Date(),
      payWith: 'gateway',
      paymentId: payment.id,
    });
    if (paid) return;
    const current = await this.orders.findById(order._id);
    if (current?.paymentId === payment.id) return;
    // The order was cancelled or already paid another way: the money must not be lost.
    await this.wallet.credit(payment.userId, payment.amount, {
      kind: 'shop_refund',
      description: `بازگشت وجه پرداخت سفارش ${order.number}`,
      idempotencyKey: `payment-refund:${payment.id}`,
      ref: { type: 'order', id: order.id },
    });
  }

  async cancelByOwner(user: UserDocument, id: string) {
    const order = await this.findOwned(user, id);
    const cancelled = order.status === 'pending_payment' ? await this.cancel(order, 'pending_payment', user._id) : null;
    if (!cancelled) throw new AppException('ORDER_NOT_CANCELLABLE', 'فقط سفارش پرداخت‌نشده را می‌توانید لغو کنید.', 409);
    return cancelled;
  }

  async setStatusByAdmin(admin: UserDocument, id: string, to: OrderStatus) {
    const order = isValidObjectId(id) ? await this.orders.findById(id) : null;
    if (!order) throw notFound();
    const from = order.status;
    const invalid = () => new AppException('INVALID_ORDER_TRANSITION', 'تغییر وضعیت سفارش به این مرحله مجاز نیست.', 409);
    if (!NEXT[from].includes(to)) throw invalid();
    const updated = to === 'cancelled' ? await this.cancel(order, from, admin._id) : await this.transition(order._id, from, to, admin._id);
    if (!updated) throw invalid();
    return updated;
  }

  /** from → cancelled; refunds a paid order to the wallet and puts the stock back (each at most once). */
  /** Cancels (and restocks) orders still waiting for payment since before `cutoff`. Returns how many. */
  async cancelStale(cutoff: Date): Promise<number> {
    const stale = await this.orders.find({ status: 'pending_payment', createdAt: { $lt: cutoff } }).limit(500);
    let n = 0;
    for (const o of stale) if (await this.cancel(o, 'pending_payment')) n++;
    return n;
  }

  private async cancel(order: OrderDocument, from: OrderStatus, by?: Types.ObjectId) {
    const cancelled = await this.transition(order._id, from, 'cancelled', by);
    if (!cancelled) return null;
    if (from !== 'pending_payment') await this.refund(cancelled, `order-refund:${order.id}`, cancelled.userId);
    const claimed = await this.orders.updateOne({ _id: order._id, restockedAt: { $exists: false } }, { $set: { restockedAt: new Date() } });
    if (claimed.modifiedCount) await Promise.all(order.items.map((i) => this.products.release(i.productId, i.qty)));
    return cancelled;
  }

  private refund(order: OrderDocument, key: string, userId: Types.ObjectId) {
    return this.wallet.credit(userId, order.total, {
      kind: 'shop_refund',
      description: `بازگشت وجه سفارش ${order.number}`,
      idempotencyKey: key,
      ref: { type: 'order', id: order.id },
    });
  }

  /** Conditional status change: only applies if the order is still in `from` (one winner under concurrency). */
  private async transition(id: Types.ObjectId, from: OrderStatus, to: OrderStatus, by?: Types.ObjectId, extra: Partial<Order> = {}) {
    const o = await this.orders.findOneAndUpdate(
      { _id: id, status: from },
      { $set: { status: to, ...extra }, $push: { history: { status: to, at: new Date(), ...(by ? { by } : {}) } } },
      { returnDocument: 'after' },
    );
    if (o) {
      const e: OrderStatusChangedEvent = { orderId: o.id, number: o.number, userId: String(o.userId), status: to };
      this.events.emit(DomainEvents.OrderStatusChanged, e);
    }
    return o;
  }

  async findOwned(user: UserDocument, id: string) {
    const o = isValidObjectId(id) ? await this.orders.findOne({ _id: id, userId: user._id }) : null;
    if (!o) throw notFound();
    return o;
  }

  async list(filter: { userId?: Types.ObjectId; status?: OrderStatus }, page: number, limit: number) {
    const f = Object.fromEntries(Object.entries(filter).filter(([, v]) => v !== undefined));
    const [items, total] = await Promise.all([
      this.orders.find(f).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit),
      this.orders.countDocuments(f),
    ]);
    return { items, total, page, limit };
  }

  async findById(id: string) {
    const o = isValidObjectId(id) ? await this.orders.findById(id) : null;
    if (!o) throw notFound();
    return o;
  }
}
