import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { type HydratedDocument, Types } from 'mongoose';
import type { WithdrawalStatus } from '@seko/shared';

/** Payout request to a Sheba account. The amount is debited (held) from the wallet when requested. */
@Schema({ timestamps: true })
export class Withdrawal {
  @Prop({ type: Types.ObjectId, required: true, index: true }) userId: Types.ObjectId;
  /** Toman. */
  @Prop({ required: true, min: 1 }) amount: number;
  @Prop({ required: true }) sheba: string;
  @Prop({ required: true }) accountHolder: string;
  @Prop({ required: true, type: String, default: 'pending', index: true }) status: WithdrawalStatus;
  /** Rejection reason (shown to the user). */
  @Prop() adminNote?: string;
  /** Bank transfer reference entered by the admin on approval. */
  @Prop() bankRef?: string;
  @Prop() decidedAt?: Date;
  @Prop({ type: Types.ObjectId }) decidedBy?: Types.ObjectId;
  createdAt: Date;
}
export type WithdrawalDocument = HydratedDocument<Withdrawal>;
export const WithdrawalSchema = SchemaFactory.createForClass(Withdrawal);
WithdrawalSchema.index({ status: 1, createdAt: 1 });

export const toWithdrawalDto = (w: WithdrawalDocument) => ({
  id: w.id,
  amount: w.amount,
  sheba: w.sheba,
  accountHolder: w.accountHolder,
  status: w.status,
  adminNote: w.adminNote,
  bankRef: w.bankRef,
  decidedAt: w.decidedAt,
  createdAt: w.createdAt,
});
