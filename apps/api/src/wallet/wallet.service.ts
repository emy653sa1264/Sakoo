import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, Types } from 'mongoose';
import type { WalletEntryKind } from '@seko/shared';
import { Wallet, WalletEntry, WalletEntryDocument } from './wallet.schema.js';
import { AppException } from '../common/errors.js';

type Id = string | Types.ObjectId;
export interface PostOptions {
  kind: WalletEntryKind;
  description: string;
  /** Unique per logical operation; replaying it returns the original entry instead of posting twice. */
  idempotencyKey: string;
  ref?: { type: string; id: string };
}
export interface TransferInput {
  fromUserId: Id;
  toUserId: Id;
  amount: number;
  debitKind: WalletEntryKind;
  creditKind: WalletEntryKind;
  description: string;
  /** Payee's line; defaults to `description`. */
  creditDescription?: string;
  idempotencyKey: string;
  ref?: { type: string; id: string };
}

const MAX_ATTEMPTS = 60;
const oid = (id: Id) => new Types.ObjectId(String(id));
const isDup = (e: unknown): e is { code: number; keyPattern?: Record<string, unknown> } =>
  typeof e === 'object' && e !== null && (e as { code?: number }).code === 11000;

export const insufficient = () => new AppException('INSUFFICIENT_BALANCE', 'موجودی کیف پول کافی نیست.', 402);

@Injectable()
export class WalletService {
  constructor(
    @InjectModel(WalletEntry.name) private readonly entries: Model<WalletEntry>,
    @InjectModel(Wallet.name) private readonly wallets: Model<Wallet>,
  ) {}

  async balance(userId: Id): Promise<number> {
    const last = await this.entries.findOne({ userId: oid(userId) }).sort({ seq: -1 }).select({ balanceAfter: 1 }).lean();
    return last?.balanceAfter ?? 0;
  }

  credit(userId: Id, amount: number, opts: PostOptions) {
    return this.post(userId, amount, opts);
  }

  debit(userId: Id, amount: number, opts: PostOptions) {
    return this.post(userId, -amount, opts);
  }

  /** Whether the operation with this key has already been posted. */
  async hasEntry(idempotencyKey: string): Promise<boolean> {
    return !!(await this.entries.exists({ idempotencyKey }));
  }

  /** Debit payer then credit payee. Replaying the same key finishes a half-done transfer and never doubles it. */
  async transfer(input: TransferInput): Promise<{ debit: WalletEntryDocument; credit: WalletEntryDocument }> {
    if (oid(input.fromUserId).equals(oid(input.toUserId))) {
      throw new AppException('SAME_WALLET', 'پرداخت به کیف پول خودتان ممکن نیست.', 400);
    }
    const debit = await this.debit(input.fromUserId, input.amount, {
      kind: input.debitKind, description: input.description, ref: input.ref, idempotencyKey: `${input.idempotencyKey}:debit`,
    });
    const credit = await this.credit(input.toUserId, input.amount, {
      kind: input.creditKind, description: input.creditDescription ?? input.description, ref: input.ref, idempotencyKey: `${input.idempotencyKey}:credit`,
    });
    return { debit, credit };
  }

  async history(userId: Id, page: number, limit: number) {
    const filter = { userId: oid(userId) };
    const [items, total] = await Promise.all([
      this.entries.find(filter).sort({ seq: -1 }).skip((page - 1) * limit).limit(limit),
      this.entries.countDocuments(filter),
    ]);
    return { items, total, page, limit };
  }

  /**
   * Appends one ledger entry. Concurrency: the new entry claims seq = last.seq + 1; a concurrent writer that
   * claimed the same seq makes the unique index reject this insert, and we re-read and retry. So the balance
   * check and the write are a single atomic step and the running balance can never go below zero.
   */
  private async post(userId: Id, amount: number, opts: PostOptions): Promise<WalletEntryDocument> {
    if (!Number.isSafeInteger(amount) || amount === 0) {
      throw new AppException('INVALID_AMOUNT', 'مبلغ باید عدد صحیح و بیشتر از صفر باشد.', 400);
    }
    const uid = oid(userId);
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const existing = await this.entries.findOne({ idempotencyKey: opts.idempotencyKey });
      if (existing) return this.replay(existing, uid, amount);
      const last = await this.entries.findOne({ userId: uid }).sort({ seq: -1 }).select({ seq: 1, balanceAfter: 1 }).lean();
      const balanceAfter = (last?.balanceAfter ?? 0) + amount;
      if (balanceAfter < 0) throw insufficient();
      const seq = (last?.seq ?? 0) + 1;
      try {
        const entry = await this.entries.create({
          userId: uid,
          seq,
          amount,
          balanceAfter,
          kind: opts.kind,
          description: opts.description,
          refType: opts.ref?.type,
          refId: opts.ref?.id,
          idempotencyKey: opts.idempotencyKey,
        });
        await this.cache(uid, seq, balanceAfter);
        return entry;
      } catch (e) {
        if (!isDup(e)) throw e;
        // Lost the race for this seq (or for the idempotency key): back off briefly and re-read.
        await new Promise((r) => setTimeout(r, Math.random() * 5 * (attempt + 1)));
      }
    }
    throw new AppException('WALLET_BUSY', 'کیف پول در حال پردازش است. چند لحظه بعد دوباره تلاش کنید.', 503);
  }

  private replay(existing: WalletEntryDocument, uid: Types.ObjectId, amount: number) {
    if (!existing.userId.equals(uid) || existing.amount !== amount) {
      throw new AppException('IDEMPOTENCY_CONFLICT', 'این درخواست قبلاً با مشخصات دیگری ثبت شده است.', 409);
    }
    return existing;
  }

  private async cache(userId: Types.ObjectId, seq: number, balance: number) {
    try {
      await this.wallets.updateOne({ userId, seq: { $lt: seq } }, { $set: { balance, seq } }, { upsert: true });
    } catch (e) {
      if (!isDup(e)) throw e; // a newer entry already updated the cache
    }
  }
}
