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

  constructor(
    @InjectModel(Payment.name) private readonly payments: Model<Payment>,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
  ) {}

  /** Modules call this in onModuleInit to fulfil their own purpose (wallet top-up, shop order, tuition, club fee). */
  registerHandler(purpose: PaymentPurpose, handler: PaymentHandler) {
    this.handlers.set(purpose, handler);
  }

  /** Creates a pending payment and asks the gateway for a payment page. */
  async start(user: UserDocument, input: { purpose: PaymentPurpose; amount: number; description: string; refId?: string }) {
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
      const ok = result.paid && result.amount === payment.amount;
      const set = ok
        ? { status: 'paid', paidAt: new Date(), refNumber: result.refNumber }
        : { status: 'failed', failedAt: new Date() };
      await this.payments.updateOne({ _id: payment._id, status: payment.status }, { $set: set });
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

  private async fulfil(payment: PaymentDocument) {
    const handler = this.handlers.get(payment.purpose);
    if (!handler) {
      this.log.error(`no handler for payment purpose ${payment.purpose} (${payment.id})`);
      return;
    }
    await handler(payment);
    await this.payments.updateOne({ _id: payment._id }, { $set: { fulfilledAt: new Date() } });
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

  /** Marks gateway payments still pending since before `cutoff` as expired. Returns how many. */
  async expireStale(cutoff: Date): Promise<number> {
    const r = await this.payments.updateMany({ status: 'pending', createdAt: { $lt: cutoff } }, { $set: { status: 'expired' } });
    return r.modifiedCount;
  }

  /** Paid payment for a purpose+ref, if any (lets a purpose module check before taking money twice). */
  findPaid(purpose: PaymentPurpose, refId: string) {
    return this.payments.findOne({ purpose, refId, status: 'paid' });
  }
}
