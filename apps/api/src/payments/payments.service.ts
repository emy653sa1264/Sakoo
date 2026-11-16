import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, Types, isValidObjectId } from 'mongoose';
import type { PaymentPurpose } from '@seko/shared';
import { Payment, PaymentDocument } from './payment.schema.js';
import { PAYMENT_GATEWAY, type PaymentGateway } from './gateway.js';
import { AppException } from '../common/errors.js';
import { env } from '../config/env.js';
import type { UserDocument } from '../users/user.schema.js';

/** Runs when a payment of its purpose is confirmed paid. MUST be idempotent: it can run more than once. */
export type PaymentHandler = (payment: PaymentDocument) => Promise<void>;

export const CALLBACK_PATH = '/api/v1/payments/zibal/callback';
const notFound = () => new AppException('PAYMENT_NOT_FOUND', 'پرداخت یافت نشد.', 404);

@Injectable()
export class PaymentsService {
  private readonly log = new Logger('Payments');
  private readonly handlers = new Map<PaymentPurpose, PaymentHandler>();
  private readonly expiryHandlers = new Map<PaymentPurpose, PaymentHandler>();

  constructor(
    @InjectModel(Payment.name) private readonly payments: Model<Payment>,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
  ) {}

  /** Modules call this in onModuleInit to fulfil their own purpose (wallet top-up, shop order, tuition, club fee). */
  registerHandler(purpose: PaymentPurpose, handler: PaymentHandler) {
    this.handlers.set(purpose, handler);
  }

  /**
   * Modules whose purpose holds a claim while a payment is pending (club fee: membership payment_pending) release it
   * here when that payment expires. MUST be conditional on the claim still belonging to this payment.
   */
  registerExpiryHandler(purpose: PaymentPurpose, handler: PaymentHandler) {
    this.expiryHandlers.set(purpose, handler);
  }

  /** Creates a pending payment and asks the gateway for a payment page. */
  async start(
    user: UserDocument,
    input: { purpose: PaymentPurpose; amount: number; description: string; refId?: string; clubSlug?: string },
  ) {
    const payment = await this.payments.create({ ...input, userId: user._id, gateway: this.gateway.name, status: 'pending' });
    try {
      // Zibal needs an absolute callback; the web origin proxies /api to this server.
      const { trackId, redirectUrl } = await this.gateway.request({
        amount: input.amount,
        callbackUrl: env().WEB_ORIGIN + CALLBACK_PATH,
        description: input.description,
        orderId: payment.id,
        mobile: user.mobile,
      });
      payment.trackId = trackId;
      await payment.save();
      return { paymentId: payment.id, redirectUrl, payment };
    } catch (e) {
      await this.payments.updateOne({ _id: payment._id }, { $set: { status: 'failed', failedAt: new Date() } });
      this.log.error(e);
      throw new AppException('GATEWAY_UNAVAILABLE', 'اتصال به درگاه پرداخت برقرار نشد. دوباره تلاش کنید.', 502);
    }
  }

  /**
   * Gateway callback. Never trusts query flags: verifies with the gateway, then flips pending → paid with a
   * conditional update so concurrent callbacks agree, then runs the (idempotent) purpose handler.
   */
  async handleCallback(trackId: string): Promise<PaymentDocument> {
    let payment = await this.payments.findOne({ trackId });
    if (!payment) throw notFound();
    if (payment.status === 'pending' || payment.status === 'expired') {
      let result;
      try {
        result = await this.gateway.verify(trackId);
      } catch (e) {
        this.log.warn(`verify failed for ${trackId}: ${String(e)}`);
        return payment; // stays pending; the next callback (or a reconciliation job) retries
      }
      // Not paid and not decided yet (payer still on the gateway page): stay pending. Without this, anyone could
      // hit the public callback with another user's trackId and fail their in-flight payment.
      if (!result.paid && result.final === false) return payment;
      const ok = result.paid && result.amount === payment.amount;
      const set = ok
        ? { status: 'paid', paidAt: new Date(), refNumber: result.refNumber }
        : { status: 'failed', failedAt: new Date() };
      // Pending and expired are both undecided: the expiry job may flip pending → expired while we verify, and the
      // gateway's answer must still win. A concurrent callback that already decided (paid/failed) is left alone.
      await this.payments.updateOne({ _id: payment._id, status: { $in: ['pending', 'expired'] } }, { $set: set });
      payment = (await this.payments.findById(payment._id))!;
    }
    if (payment.status === 'paid' && !payment.fulfilledAt) {
      try {
        await this.fulfil(payment);
      } catch (e) {
        // Money is confirmed; fulfilment retries on the next callback. Never show the payer an error page here.
        this.log.error(`fulfilment failed for payment ${payment.id}`, e as Error);
      }
    }
    return payment;
  }

  private async fulfil(payment: PaymentDocument): Promise<boolean> {
    const handler = this.handlers.get(payment.purpose);
    if (!handler) {
      this.log.error(`no handler for payment purpose ${payment.purpose} (${payment.id})`);
      return false;
    }
    await handler(payment);
    const r = await this.payments.updateOne({ _id: payment._id, fulfilledAt: { $exists: false } }, { $set: { fulfilledAt: new Date() } });
    return r.modifiedCount > 0;
  }

  async findForUser(id: string, user: UserDocument): Promise<PaymentDocument> {
    const p = isValidObjectId(id) ? await this.payments.findById(id) : null;
    const isAdmin = user.roles.some((r) => r.role === 'super_admin' && r.status === 'approved');
    if (!p || (!isAdmin && !p.userId.equals(user._id))) throw notFound();
    return p;
  }

  async listForUser(userId: Types.ObjectId, page: number, limit: number) {
    const [items, total] = await Promise.all([
      this.payments.find({ userId }).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
      this.payments.countDocuments({ userId }),
    ]);
    return { items, total, page, limit };
  }

  /**
   * Marks gateway payments still pending since before `cutoff` as expired (each with a conditional update, so a
   * racing callback wins), then lets the purpose module release its claim. Returns how many expired.
   */
  async expireStale(cutoff: Date): Promise<number> {
    const stale = await this.payments.find({ status: 'pending', createdAt: { $lt: cutoff } }).limit(500);
    let n = 0;
    for (const p of stale) {
      // Ask the gateway before giving up: the payer may have paid while our callback was lost (timeout, closed tab).
      if (p.trackId) {
        let result;
        try {
          result = await this.gateway.verify(p.trackId);
        } catch (e) {
          this.log.warn(`expiry: verify failed for ${p.trackId}, retrying next run: ${String(e)}`);
          continue;
        }
        if (result.paid) {
          await this.handleCallback(p.trackId);
          continue;
        }
      }
      const r = await this.payments.updateOne({ _id: p._id, status: 'pending' }, { $set: { status: 'expired' } });
      if (!r.modifiedCount) continue;
      n++;
      const handler = this.expiryHandlers.get(p.purpose);
      if (!handler) continue;
      try {
        p.status = 'expired';
        await handler(p);
      } catch (e) {
        this.log.error(`expiry handler failed for payment ${p.id}`, e as Error);
      }
    }
    return n;
  }

  /**
   * Reconciliation: paid payments (paid before `paidBefore`, so in-flight callbacks are left alone) whose purpose
   * handler never completed get it run again. Handlers are idempotent, so overlapping runs are safe.
   * Returns how many were fulfilled.
   */
  async reconcile(paidBefore: Date): Promise<number> {
    const stuck = await this.payments
      .find({ status: 'paid', fulfilledAt: { $exists: false }, paidAt: { $lt: paidBefore } })
      .sort({ paidAt: 1 })
      .limit(200);
    let n = 0;
    for (const p of stuck) {
      try {
        if (await this.fulfil(p)) n++;
      } catch (e) {
        this.log.error(`reconciliation failed for payment ${p.id}`, e as Error);
      }
    }
    return n;
  }

  /** Paid payment for a purpose+ref, if any (lets a purpose module check before taking money twice). */
  findPaid(purpose: PaymentPurpose, refId: string) {
    return this.payments.findOne({ purpose, refId, status: 'paid' });
  }
}
