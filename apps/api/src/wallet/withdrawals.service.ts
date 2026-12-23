import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { type Model, Types, isValidObjectId } from 'mongoose';
import { toPersianDigits, type WithdrawalStatus } from '@seko/shared';
import { Withdrawal, WithdrawalDocument } from './withdrawal.schema.js';
import { WalletService } from './wallet.service.js';
import { AppException } from '../common/errors.js';
import { ConsentService } from '../consent/consent.module.js';
import { DomainEvents, type WithdrawalDecidedEvent } from '../notifications/domain-events.js';
import type { UserDocument } from '../users/user.schema.js';

const notFound = () => new AppException('WITHDRAWAL_NOT_FOUND', 'درخواست برداشت یافت نشد.', 404);
const decided = () => new AppException('WITHDRAWAL_DECIDED', 'درباره این درخواست قبلاً تصمیم گرفته شده است.', 409);

@Injectable()
export class WithdrawalsService {
  constructor(
    @InjectModel(Withdrawal.name) private readonly withdrawals: Model<Withdrawal>,
    private readonly wallet: WalletService,
    private readonly events: EventEmitter2,
    private readonly consent: ConsentService,
  ) {}

  /**
   * Holds the money first (debit keyed by the new id), then records the request. If the debit fails nothing is
   * stored; a request can therefore never exist without its hold, so approving it can never pay out unheld money.
   */
  async request(user: UserDocument, input: { amount: number; sheba: string; accountHolder: string }) {
    const item = { kind: 'withdrawal' as const, key: `${input.sheba}:${input.accountHolder}`, title: `برداشت به حساب ${input.accountHolder}، شبای ${toPersianDigits(input.sheba)}`, amount: input.amount, link: '/wallet', once: true };
    return this.consent.guard(user, item, () => this.hold(user, input));
  }

  private async hold(user: UserDocument, input: { amount: number; sheba: string; accountHolder: string }) {
    const _id = new Types.ObjectId();
    await this.wallet.debit(user._id, input.amount, {
      kind: 'withdrawal',
      description: `برداشت به شبا ${input.sheba}`,
      idempotencyKey: `withdrawal:${_id}`,
      ref: { type: 'withdrawal', id: String(_id) },
    });
    return this.withdrawals.create({ _id, userId: user._id, ...input, status: 'pending' });
  }

  async listForUser(userId: Types.ObjectId, page: number, limit: number) {
    return this.page({ userId }, page, limit, -1);
  }

  async list(filter: { status?: WithdrawalStatus }, page: number, limit: number) {
    // Pending queue: oldest first (fair order); history: newest first.
    return this.page(filter.status ? { status: filter.status } : {}, page, limit, filter.status === 'pending' ? 1 : -1);
  }

  private async page(filter: Record<string, unknown>, page: number, limit: number, dir: 1 | -1) {
    const [items, total] = await Promise.all([
      this.withdrawals.find(filter).sort({ createdAt: dir }).skip((page - 1) * limit).limit(limit),
      this.withdrawals.countDocuments(filter),
    ]);
    return { items, total, page, limit };
  }

  async approve(id: string, admin: UserDocument, bankRef?: string): Promise<WithdrawalDocument> {
    return this.decide(id, admin, 'approved', bankRef ? { bankRef } : {});
  }

  /** Rejects and refunds the hold. Re-rejecting is idempotent and completes a refund interrupted by a crash. */
  async reject(id: string, admin: UserDocument, reason: string): Promise<WithdrawalDocument> {
    let w: WithdrawalDocument;
    try {
      w = await this.decide(id, admin, 'rejected', { adminNote: reason });
    } catch (e) {
      const current = await this.withdrawals.findById(id);
      if (!(e instanceof AppException) || e.code !== 'WITHDRAWAL_DECIDED' || current?.status !== 'rejected') throw e;
      w = current;
    }
    await this.wallet.credit(w.userId, w.amount, {
      kind: 'withdrawal_refund',
      description: 'بازگشت مبلغ درخواست برداشت رد شده',
      idempotencyKey: `withdrawal-refund:${w.id}`,
      ref: { type: 'withdrawal', id: w.id },
    });
    return w;
  }

  /** pending → decided, atomically: concurrent decisions on one request have exactly one winner. */
  private async decide(id: string, admin: UserDocument, status: WithdrawalStatus, extra: Partial<Withdrawal>) {
    if (!isValidObjectId(id)) throw notFound();
    const w = await this.withdrawals.findOneAndUpdate(
      { _id: id, status: 'pending' },
      { $set: { status, decidedAt: new Date(), decidedBy: admin._id, ...extra } },
      { returnDocument: 'after' },
    );
    if (w) {
      const e: WithdrawalDecidedEvent = { withdrawalId: w.id, userId: String(w.userId), status, amount: w.amount, note: w.adminNote };
      this.events.emit(DomainEvents.WithdrawalDecided, e);
      return w;
    }
    if (!(await this.withdrawals.exists({ _id: id }))) throw notFound();
    throw decided();
  }
}
