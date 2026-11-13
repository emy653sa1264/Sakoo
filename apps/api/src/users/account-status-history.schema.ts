import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { ACCOUNT_STATUSES, type AccountStatus } from './account-status';

/** Append-only log of account status transitions. */
@Schema({ collection: 'account_status_history', strict: true, timestamps: { createdAt: true, updatedAt: false } })
export class AccountStatusHistory {
  @Prop({ type: String, required: true }) userId!: string;
  @Prop({ type: String, required: true, enum: ACCOUNT_STATUSES }) from!: AccountStatus;
  @Prop({ type: String, required: true, enum: ACCOUNT_STATUSES }) to!: AccountStatus;
  @Prop({ type: String, default: null }) actorId!: string | null;
  @Prop({ type: String }) reason?: string;
  createdAt!: Date;
}
export const AccountStatusHistorySchema = SchemaFactory.createForClass(AccountStatusHistory);
AccountStatusHistorySchema.index({ userId: 1, createdAt: -1 });
