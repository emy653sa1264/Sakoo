import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { type HydratedDocument, Types } from 'mongoose';
import type { PaymentPurpose, PaymentStatus } from '@seko/shared';

@Schema({ timestamps: true })
export class Payment {
  @Prop({ type: Types.ObjectId, required: true, index: true }) userId: Types.ObjectId;
  @Prop({ required: true, type: String }) purpose: PaymentPurpose;
  /** Id of the thing being paid for (order, invoice, membership); absent for wallet top-ups. */
  @Prop({ type: String, index: true }) refId?: string;
  /** club_fee only: the club's slug, so the result page can link back to that club's join steps. */
  @Prop({ type: String }) clubSlug?: string;
  /** Toman. */
  @Prop({ required: true, min: 1 }) amount: number;
  @Prop({ required: true, type: String, default: 'pending', index: true }) status: PaymentStatus;
  @Prop({ required: true }) gateway: string;
  @Prop({ required: true }) description: string;
  @Prop({ type: String, unique: true, sparse: true }) trackId?: string;
  @Prop() refNumber?: string;
  @Prop() paidAt?: Date;
  @Prop() failedAt?: Date;
  /** Set once the purpose handler (credit wallet, mark order paid…) has completed. */
  @Prop() fulfilledAt?: Date;
  createdAt: Date;
}
export type PaymentDocument = HydratedDocument<Payment>;
export const PaymentSchema = SchemaFactory.createForClass(Payment);

export const toPaymentDto = (p: PaymentDocument) => ({
  id: p.id,
  purpose: p.purpose,
  refId: p.refId,
  ...(p.clubSlug ? { clubSlug: p.clubSlug } : {}),
  amount: p.amount,
  status: p.status,
  gateway: p.gateway,
  description: p.description,
  refNumber: p.refNumber,
  paidAt: p.paidAt,
  createdAt: p.createdAt,
});
