import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { type HydratedDocument, Types } from 'mongoose';
import type { WalletEntryKind } from '@seko/shared';

/**
 * Append-only wallet ledger: the source of truth for every balance.
 * Each user's entries form a gap-free sequence (seq 1, 2, 3…); `balanceAfter` is the running balance.
 * The unique {userId, seq} index makes every append an optimistic, atomic compare-and-swap.
 */
@Schema({ collection: 'wallet_entries', timestamps: { createdAt: true, updatedAt: false } })
export class WalletEntry {
  @Prop({ type: Types.ObjectId, required: true }) userId: Types.ObjectId;
  @Prop({ required: true }) seq: number;
  /** Signed Toman amount: positive = credit, negative = debit. */
  @Prop({ required: true }) amount: number;
  @Prop({ required: true, min: 0 }) balanceAfter: number;
  @Prop({ required: true, type: String, index: true }) kind: WalletEntryKind;
  @Prop({ required: true }) description: string;
  @Prop({ type: String }) refType?: string;
  @Prop({ type: String }) refId?: string;
  @Prop({ required: true, unique: true }) idempotencyKey: string;
  createdAt: Date;
}
export type WalletEntryDocument = HydratedDocument<WalletEntry>;
export const WalletEntrySchema = SchemaFactory.createForClass(WalletEntry);
WalletEntrySchema.index({ userId: 1, seq: -1 }, { unique: true });
WalletEntrySchema.index({ createdAt: -1 });

/** Cached balance per user (monotonic by seq), for admin listings. The ledger stays authoritative. */
@Schema({ collection: 'wallets', timestamps: true })
export class Wallet {
  @Prop({ type: Types.ObjectId, required: true, unique: true }) userId: Types.ObjectId;
  @Prop({ required: true, default: 0 }) balance: number;
  @Prop({ required: true, default: 0 }) seq: number;
  updatedAt: Date;
}
export const WalletSchema = SchemaFactory.createForClass(Wallet);

export interface WalletEntryDto {
  id: string;
  amount: number;
  balanceAfter: number;
  kind: WalletEntryKind;
  description: string;
  ref?: { type: string; id: string };
  createdAt: Date;
}
export const toEntryDto = (e: WalletEntryDocument): WalletEntryDto => ({
  id: e.id,
  amount: e.amount,
  balanceAfter: e.balanceAfter,
  kind: e.kind,
  description: e.description,
  ...(e.refType && e.refId ? { ref: { type: e.refType, id: e.refId } } : {}),
  createdAt: e.createdAt,
});
