import { Injectable } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { type Connection, type Model, Types, isValidObjectId } from 'mongoose';
import type { OrderPartStatus, OrderStatus } from '@seko/shared';
import { percentOf, toPersianDigits } from '@seko/shared';
import { Order, OrderDocument, OrderPart, Shipping, partKey } from './shop.schema.js';
import { ProductsService } from './products.service.js';
import { WalletService } from '../wallet/wallet.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import type { PaymentDocument } from '../payments/payment.schema.js';
import { SettingsService } from '../settings/settings.module.js';
import { AppException } from '../common/errors.js';
import { ConsentService } from '../consent/consent.module.js';
import {
  DomainEvents,
  type OrderPartChangedEvent,
  type OrderStatusChangedEvent,
  type SellerOrderPaidEvent,
} from '../notifications/domain-events.js';
import type { UserDocument } from '../users/user.schema.js';

export type PayWith = 'wallet' | 'gateway';
export interface OrderInput {
  items: { productId: string; qty: number }[];
  payWith: PayWith;
  shipping: Shipping;
  ref?: string;
}

/** Allowed part transitions (admin on any part; sellers on their own, except delivered — that is the buyer's). */
const NEXT: Record<OrderPartStatus, OrderPartStatus[]> = {
  paid: ['processing', 'shipped', 'cancelled'],
  processing: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: [],
  cancelled: [],
};
/** Who moved a part, for the cancellation refund text and notifications. */
type Actor = { by?: Types.ObjectId; role: 'admin' | 'seller' | 'buyer' | 'system' };

const notFound = () => new AppException('ORDER_NOT_FOUND', 'سفارش یافت نشد.', 404);
const unavailable = () => new AppException('PRODUCT_UNAVAILABLE', 'یکی از محصولات انتخاب‌شده دیگر موجود نیست.', 400);
const notPayable = () => new AppException('ORDER_NOT_PAYABLE', 'این سفارش در انتظار پرداخت نیست.', 409);
const invalidOrder = () => new AppException('INVALID_ORDER_TRANSITION', 'تغییر وضعیت سفارش به این مرحله مجاز نیست.', 409);
const invalidPart = () => new AppException('INVALID_PART_TRANSITION', 'تغییر وضعیت این بخش از سفارش به این مرحله مجاز نیست.', 409);

/** Order status after payment, derived from its parts. */
export function deriveStatus(parts: OrderPart[]): OrderStatus {
  const live = parts.filter((p) => p.status !== 'cancelled');
  if (!live.length) return 'cancelled';
  if (live.every((p) => p.status === 'delivered')) return 'delivered';
  if (live.every((p) => p.status === 'shipped' || p.status === 'delivered')) return 'shipped';
  if (live.some((p) => p.status !== 'paid')) return 'processing';
  return 'paid';
}

const sameSeller = (a: Types.ObjectId | null | undefined, b: Types.ObjectId | null) => (a ? !!b && a.equals(b) : !b);

@Injectable()
export class OrdersService {
  constructor(
    @InjectModel(Order.name) private readonly orders: Model<Order>,
    @InjectConnection() private readonly connection: Connection,
    private readonly products: ProductsService,
    private readonly wallet: WalletService,
    private readonly payments: PaymentsService,
    private readonly settings: SettingsService,
    private readonly events: EventEmitter2,
    private readonly consent: ConsentService,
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
    const ids = [...new Set(input.items.map((i) => i.productId))];
    if (!ids.every((id) => isValidObjectId(id))) throw unavailable();
    const found = await this.products.findActive(ids.map((id) => new Types.ObjectId(id)));
    if (found.length !== ids.length) throw unavailable();
    const lines = found.map((p) => ({ p, qty: input.items.filter((i) => i.productId === p.id).reduce((n, i) => n + i.qty, 0) }));
    const item = {
      kind: 'order' as const,
      key: lines.map((l) => `${l.p.id}x${l.qty}`).sort().join(','),
      title: `خرید ${lines.map((l) => (l.qty > 1 ? `${l.p.title} (${toPersianDigits(l.qty)} عدد)` : l.p.title)).join('، ')}`,
      amount: lines.reduce((n, l) => n + l.p.price * l.qty, 0),
      link: '/shop/cart',
      once: true,
    };
    return this.consent.guard(user, item, () => this.place(user, input, item.amount));
  }

  private async place(user: UserDocument, input: OrderInput, expected: number) {
    const qty = new Map<string, number>();
    for (const i of input.items) {
      if (!isValidObjectId(i.productId)) throw unavailable();
      qty.set(i.productId, (qty.get(i.productId) ?? 0) + i.qty);
    }
    const ids = [...qty.keys()].map((id) => new Types.ObjectId(id));
    const found = await this.products.findActive(ids);
    if (found.length !== ids.length) throw unavailable();
    const byId = new Map(found.map((p) => [p.id as string, p]));

    // The price an approval was given for is the price charged.
    if ([...qty].reduce((n, [id, q]) => n + byId.get(id)!.price * q, 0) !== expected) throw new AppException('PRICE_CHANGED', 'قیمت کالاها تغییر کرده است. دوباره تلاش کنید.', 409);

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
      return {
        productId: p._id,
        title: p.title,
        price: p.price,
        qty: n,
        lineTotal: p.price * n,
        ...(p.sellerId ? { sellerId: p.sellerId } : {}),
      };
    });
    // Whether the buyer is really this coach's student (or a student's parent) is checked when the share is paid.
    const referrer = input.ref
      ? await this.connection.collection('users').findOne({ roles: { $elemMatch: { role: 'coach', status: 'approved', coachCode: input.ref } } }, { projection: { _id: 1 } })
      : null;
    const order = await this.orders.create({
      ...(referrer ? { referrerId: referrer._id as Types.ObjectId } : {}),
      number: await this.nextNumber(),
      userId: user._id,
      items,
      total: items.reduce((s, i) => s + i.lineTotal, 0),
      status: 'pending_payment',
      payWith: input.payWith,
      shipping: input.shipping,
      history: [{ status: 'pending_payment', at: new Date(), by: user._id }],
    });

    try {
      if (input.payWith === 'gateway') return await this.startGateway(user, order);
      return { order: await this.payFromWallet(user, order) };
    } catch (e) {
      // Placing + paying is one step for the user: if it can't start (wallet too low, gateway down), leave no order or reserved stock behind.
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

  /** One part per seller (SEKO first), in item order. */
  private partsOf(order: OrderDocument): OrderPart[] {
    const parts: OrderPart[] = [];
    for (const i of order.items) {
      const sellerId = i.sellerId ?? null;
      let part = parts.find((p) => sameSeller(p.sellerId, sellerId));
      if (!part) {
        part = { sellerId, subtotal: 0, status: 'paid' } as OrderPart;
        if (sellerId) parts.push(part);
        else parts.unshift(part);
      }
      part.subtotal += i.lineTotal;
    }
    return parts;
  }

  /** pending_payment → paid, splitting the order into parts; sellers hear about it. */
  private async markPaid(order: OrderDocument, by: Types.ObjectId | undefined, extra: Partial<Order>) {
    const parts = this.partsOf(order);
    // Each seller's commission is fixed when the order is paid.
    for (const p of parts) if (p.sellerId) p.commissionPercent = await this.commissionOf(p.sellerId);
    const paid = await this.transition(order._id, 'pending_payment', 'paid', by, { ...extra, parts });
    if (paid) {
      for (const p of paid.parts) {
        if (!p.sellerId) continue;
        const e: SellerOrderPaidEvent = { orderId: paid.id, number: paid.number, sellerId: String(p.sellerId), subtotal: p.subtotal };
        this.events.emit(DomainEvents.SellerOrderPaid, e);
      }
    }
    return paid;
  }

  private async payFromWallet(user: UserDocument, order: OrderDocument) {
    await this.wallet.debit(user._id, order.total, {
      kind: 'shop_order',
      description: `خرید از فروشگاه — سفارش ${order.number}`,
      idempotencyKey: `order:${order.id}`,
      ref: { type: 'order', id: order.id },
    });
    const paid = await this.markPaid(order, user._id, { paidAt: new Date(), payWith: 'wallet' });
    if (paid) return paid;
    const current = (await this.orders.findById(order._id))!;
    // A wallet-paid order (paidAt, no paymentId) consumed this very debit (same idempotency key): a parallel request won.
    if (current.paidAt && !current.paymentId) {
      if (current.status === 'paid') return current;
      throw notPayable();
    }
    // Paid by the gateway or cancelled while unpaid in the meantime: give the wallet money back.
    await this.refund(order, order.total, `order:${order.id}:revert`, user._id);
    throw notPayable();
  }

  /** Payment handler for purpose `shop_order` (idempotent). */
  async onPaymentPaid(payment: PaymentDocument) {
    const order = payment.refId && isValidObjectId(payment.refId) ? await this.orders.findById(payment.refId) : null;
    if (!order) return;
    const paid = await this.markPaid(order, undefined, { paidAt: new Date(), payWith: 'gateway', paymentId: payment.id });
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

  /**
   * Admin status change. An unpaid order can only be cancelled (as a whole). A paid order is moved part by part: the
   * SEKO part by default, or the part of `sellerId` (disputes); the order status then follows its parts.
   */
  async setStatusByAdmin(admin: UserDocument, id: string, to: OrderStatus, sellerId?: string, trackingCode?: string) {
    const order = isValidObjectId(id) ? await this.orders.findById(id) : null;
    if (!order) throw notFound();
    if (order.status === 'pending_payment') {
      const cancelled = to === 'cancelled' ? await this.cancel(order, 'pending_payment', admin._id) : null;
      if (!cancelled) throw invalidOrder();
      return cancelled;
    }
    const seller = sellerId ? (isValidObjectId(sellerId) ? new Types.ObjectId(sellerId) : undefined) : null;
    const part = seller === undefined ? undefined : order.parts.find((p) => sameSeller(p.sellerId, seller));
    // Dispute resolution: the admin may also cancel a part already shipped (refund), as long as it is not settled.
    const adminCancelShipped = to === 'cancelled' && part?.status === 'shipped' && !part.settledAt;
    if (!part || to === 'pending_payment' || to === 'paid' || (!NEXT[part.status].includes(to) && !adminCancelShipped)) throw invalidOrder();
    const actor: Actor = { by: admin._id, role: 'admin' };
    const done = await this.movePart(order, part.sellerId, to, actor, { trackingCode });
    if (!done) throw invalidOrder();
    return done;
  }

  /* ---------- parts ---------- */

  /**
   * Moves one part to `to` if it is still in a state that allows it (conditional update: one winner under concurrency),
   * then runs the side effects: refund + restock on cancel, settlement on delivery, notifications, order status.
   * Returns null when the part was not in an allowed state.
   */
  private async movePart(
    order: OrderDocument,
    sellerId: Types.ObjectId | null,
    to: OrderPartStatus,
    actor: Actor,
    info: { trackingCode?: string; reason?: string } = {},
    now = new Date(),
  ): Promise<OrderDocument | null> {
    const from = (Object.keys(NEXT) as OrderPartStatus[]).filter((s) => NEXT[s].includes(to));
    if (to === 'cancelled' && actor.role === 'admin') from.push('shipped');
    const set: Record<string, unknown> = { 'parts.$.status': to };
    if (to === 'shipped') {
      set['parts.$.shippedAt'] = now;
      if (info.trackingCode) set['parts.$.trackingCode'] = info.trackingCode;
    }
    if (to === 'delivered') set['parts.$.deliveredAt'] = now;
    if (to === 'cancelled') {
      set['parts.$.cancelledAt'] = now;
      if (info.reason) set['parts.$.cancelReason'] = info.reason;
    }
    const moved = await this.orders.findOneAndUpdate(
      {
        _id: order._id,
        status: { $ne: 'pending_payment' },
        // A settled part can never be cancelled (the seller was paid); the system never settles a disputed part.
        parts: {
          $elemMatch: {
            sellerId,
            status: { $in: from },
            ...(to === 'cancelled' ? { settledAt: { $exists: false } } : {}),
            ...(actor.role === 'system' ? { disputedAt: { $exists: false } } : {}),
          },
        },
      },
      { $set: set },
      { returnDocument: 'after' },
    );
    if (!moved) return null;
    const part = moved.parts.find((p) => sameSeller(p.sellerId, sellerId))!;
    if (to === 'cancelled') {
      await this.refund(moved, part.subtotal, `order-part-refund:${moved.id}:${partKey(sellerId)}`, moved.userId);
      const items = moved.items.filter((i) => sameSeller(i.sellerId, sellerId));
      await Promise.all(items.map((i) => this.products.release(i.productId, i.qty)));
    }
    if (to === 'delivered' && sellerId) await this.settle(moved, sellerId);
    // An order with sellers notifies per shipment (SEKO's part included); a SEKO-only order keeps order-level notices.
    if (moved.parts.some((p) => p.sellerId) && (to === 'shipped' || to === 'cancelled')) {
      const store = sellerId ? (await this.products.sellersOf([{ sellerId }])).get(String(sellerId)) : { name: 'فروشگاه سِکو' };
      const e: OrderPartChangedEvent = {
        orderId: moved.id,
        number: moved.number,
        userId: String(moved.userId),
        storeName: store?.name ?? 'فروشنده',
        status: to,
        trackingCode: part.trackingCode,
        reason: part.cancelReason,
      };
      this.events.emit(DomainEvents.OrderPartChanged, e);
    }
    return this.syncStatus(moved._id, actor.by);
  }

  /** Brings `order.status` in line with its parts (retries if a concurrent change won the race). */
  private async syncStatus(id: Types.ObjectId, by?: Types.ObjectId): Promise<OrderDocument> {
    for (let i = 0; i < 5; i++) {
      const o = (await this.orders.findById(id))!;
      const to = deriveStatus(o.parts);
      if (to === o.status) return o;
      // Seller parts notify the buyer themselves; order-level notices are for orders SEKO fulfils alone.
      const quiet = o.parts.some((p) => p.sellerId);
      const updated = await this.transition(id, o.status, to, by, {}, quiet);
      if (updated) return updated;
    }
    return (await this.orders.findById(id))!;
  }

  /** The seller's contracted commission, else the general one. */
  private async commissionOf(sellerId: Types.ObjectId): Promise<number> {
    const store = await this.connection.collection('stores').findOne({ ownerId: sellerId }, { projection: { commissionPercent: 1 } });
    return (store?.commissionPercent as number | undefined) ?? (await this.settings.get()).sellerCommissionPercent;
  }

  /** Credits the seller their part minus the commission (once per order and seller). */
  private async settle(order: OrderDocument, sellerId: Types.ObjectId) {
    const part = order.parts.find((p) => sameSeller(p.sellerId, sellerId));
    if (!part || part.settledAt) return;
    const commissionPercent = part.commissionPercent ?? (await this.commissionOf(sellerId));
    const payout = percentOf(part.subtotal, 100 - commissionPercent);
    if (payout > 0) {
      await this.wallet.credit(sellerId, payout, {
        kind: 'shop_sale',
        description: `فروش سفارش ${order.number} (کارمزد ${commissionPercent}٪)`,
        idempotencyKey: `shop-sale:${order.id}:${sellerId}`,
        ref: { type: 'order', id: order.id },
      });
    }
    await this.orders.updateOne(
      { _id: order._id, parts: { $elemMatch: { sellerId, settledAt: { $exists: false } } } },
      { $set: { 'parts.$.settledAt': new Date(), 'parts.$.payout': payout, 'parts.$.commissionPercent': commissionPercent } },
    );
  }

  /** Buyer «دریافت کردم» for one part (key = seller id or `seko`). Idempotent once delivered. */
  async confirmReceipt(user: UserDocument, id: string, key: string) {
    const order = await this.findOwned(user, id);
    const sellerId = key === 'seko' ? null : isValidObjectId(key) ? new Types.ObjectId(key) : undefined;
    const part = sellerId === undefined ? undefined : order.parts.find((p) => sameSeller(p.sellerId, sellerId));
    if (!part) throw notFound();
    if (part.status === 'delivered') return order;
    if (part.status !== 'shipped') throw new AppException('PART_NOT_SHIPPED', 'این مرسوله هنوز ارسال نشده است.', 409);
    const done = await this.movePart(order, part.sellerId, 'delivered', { by: user._id, role: 'buyer' });
    return done ?? (await this.findOwned(user, id));
  }

  /**
   * Buyer «گزارش مشکل» on a shipped part (not received, damaged, wrong item): automatic payout stops until the admin
   * resolves it — delivered (seller paid) or cancelled (buyer refunded). One open dispute per part.
   */
  async disputePart(user: UserDocument, id: string, key: string, reason: string) {
    const order = await this.findOwned(user, id);
    const sellerId = key === 'seko' ? null : isValidObjectId(key) ? new Types.ObjectId(key) : undefined;
    const part = sellerId === undefined ? undefined : order.parts.find((p) => sameSeller(p.sellerId, sellerId));
    if (!part) throw notFound();
    if (part.status !== 'shipped' || part.settledAt) throw new AppException('PART_NOT_SHIPPED', 'فقط برای مرسولهٔ ارسال‌شده‌ای که هنوز تسویه نشده می‌توان مشکل گزارش کرد.', 409);
    if (part.disputedAt) return order;
    await this.orders.updateOne(
      { _id: order._id, parts: { $elemMatch: { sellerId: part.sellerId, status: 'shipped', disputedAt: { $exists: false } } } },
      { $set: { 'parts.$.disputedAt': new Date(), 'parts.$.disputeReason': reason } },
    );
    return this.findOwned(user, id);
  }

  /**
   * Scheduled: seller parts shipped before `shippedBefore` count as delivered and are settled; delivered parts whose
   * settlement did not complete are settled again (the credit is idempotent). Returns how many parts were settled.
   */
  async settleDue(shippedBefore: Date, now = new Date()): Promise<number> {
    let n = 0;
    const due = await this.orders
      .find({ parts: { $elemMatch: { sellerId: { $ne: null }, status: 'shipped', shippedAt: { $lt: shippedBefore }, disputedAt: { $exists: false } } } })
      .limit(500);
    for (const o of due) {
      for (const p of o.parts) {
        if (!p.sellerId || p.status !== 'shipped' || !p.shippedAt || p.shippedAt >= shippedBefore || p.disputedAt) continue;
        if (await this.movePart(o, p.sellerId, 'delivered', { role: 'system' }, {}, now)) n++;
      }
    }
    const unsettled = await this.orders
      .find({ parts: { $elemMatch: { sellerId: { $ne: null }, status: 'delivered', settledAt: { $exists: false } } } })
      .limit(500);
    for (const o of unsettled) {
      for (const p of o.parts) if (p.sellerId && p.status === 'delivered' && !p.settledAt) await this.settle(o, p.sellerId);
    }
    return n;
  }

  /* ---------- seller ---------- */

  private sellerFilter(sellerId: Types.ObjectId, status?: OrderPartStatus) {
    return { parts: { $elemMatch: { sellerId, ...(status ? { status } : {}) } } };
  }

  async listForSeller(sellerId: Types.ObjectId, status: OrderPartStatus | undefined, page: number, limit: number) {
    const f = this.sellerFilter(sellerId, status);
    const [items, total] = await Promise.all([
      this.orders.find(f).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit),
      this.orders.countDocuments(f),
    ]);
    return { items, total, page, limit };
  }

  async findForSeller(sellerId: Types.ObjectId, id: string) {
    const o = isValidObjectId(id) ? await this.orders.findOne({ _id: id, ...this.sellerFilter(sellerId) }) : null;
    if (!o) throw notFound();
    return o;
  }

  /** A seller moves their own part: processing, shipped (tracking code) or cancelled (reason; before shipping). */
  async sellerMove(seller: UserDocument, id: string, to: 'processing' | 'shipped' | 'cancelled', info: { trackingCode?: string; reason?: string }) {
    const order = await this.findForSeller(seller._id, id);
    const done = await this.movePart(order, seller._id, to, { by: seller._id, role: 'seller' }, info);
    if (!done) throw invalidPart();
    return done;
  }

  async sellerDashboard(sellerId: Types.ObjectId, monthStart: Date) {
    const [agg] = await this.orders.aggregate<{ sales: number; toShip: number; settled: number; pendingPayout: number }>([
      { $match: { 'parts.sellerId': sellerId } },
      { $unwind: '$parts' },
      { $match: { 'parts.sellerId': sellerId } },
      {
        $group: {
          _id: null,
          sales: {
            $sum: { $cond: [{ $and: [{ $gte: ['$paidAt', monthStart] }, { $ne: ['$parts.status', 'cancelled'] }] }, '$parts.subtotal', 0] },
          },
          toShip: { $sum: { $cond: [{ $in: ['$parts.status', ['paid', 'processing']] }, 1, 0] } },
          settled: { $sum: { $ifNull: ['$parts.payout', 0] } },
          pendingPayout: { $sum: { $cond: [{ $eq: ['$parts.status', 'shipped'] }, '$parts.subtotal', 0] } },
        },
      },
    ]);
    return { salesThisMonth: agg?.sales ?? 0, toShip: agg?.toShip ?? 0, settledIncome: agg?.settled ?? 0, awaitingDelivery: agg?.pendingPayout ?? 0 };
  }

  /* ---------- whole order ---------- */

  /** Cancels (and restocks) orders still waiting for payment since before `cutoff`. Returns how many. */
  async cancelStale(cutoff: Date): Promise<number> {
    const stale = await this.orders.find({ status: 'pending_payment', createdAt: { $lt: cutoff } }).limit(500);
    let n = 0;
    for (const o of stale) if (await this.cancel(o, 'pending_payment')) n++;
    return n;
  }

  /** Unpaid order → cancelled; puts the stock back (once). Paid orders are cancelled part by part (movePart). */
  private async cancel(order: OrderDocument, from: 'pending_payment', by?: Types.ObjectId) {
    const cancelled = await this.transition(order._id, from, 'cancelled', by);
    if (!cancelled) return null;
    const claimed = await this.orders.updateOne({ _id: order._id, restockedAt: { $exists: false } }, { $set: { restockedAt: new Date() } });
    if (claimed.modifiedCount) await Promise.all(order.items.map((i) => this.products.release(i.productId, i.qty)));
    return cancelled;
  }

  private refund(order: OrderDocument, amount: number, key: string, userId: Types.ObjectId) {
    return this.wallet.credit(userId, amount, {
      kind: 'shop_refund',
      description: `بازگشت وجه سفارش ${order.number}`,
      idempotencyKey: key,
      ref: { type: 'order', id: order.id },
    });
  }

  /** Conditional status change: only applies if the order is still in `from` (one winner under concurrency). */
  private async transition(id: Types.ObjectId, from: OrderStatus, to: OrderStatus, by?: Types.ObjectId, extra: Partial<Order> = {}, quiet = false) {
    const o = await this.orders.findOneAndUpdate(
      { _id: id, status: from },
      { $set: { status: to, ...extra }, $push: { history: { status: to, at: new Date(), ...(by ? { by } : {}) } } },
      { returnDocument: 'after' },
    );
    if (o) {
      const e: OrderStatusChangedEvent = { orderId: o.id, number: o.number, userId: String(o.userId), status: to, quiet };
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
