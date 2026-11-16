import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { type HydratedDocument, Schema as MSchema, Types } from 'mongoose';
import type { ApplicantRole, ApplicationItemKey, RegistrationStatus, RoleApplicationInput } from '@seko/shared';

export type ItemStatus = 'ok' | 'rejected' | 'pending';

@Schema({ _id: false })
export class ApplicationItem {
  @Prop({ required: true, type: String }) key: ApplicationItemKey;
  @Prop({ required: true, type: String }) status: ItemStatus;
  @Prop() note?: string;
}

@Schema({ _id: false })
export class HistoryEntry {
  @Prop({ required: true, type: String }) status: RegistrationStatus;
  @Prop({ required: true }) at: Date;
  @Prop({ type: Types.ObjectId }) by?: Types.ObjectId;
  @Prop() note?: string;
}

@Schema({ timestamps: true })
export class Application {
  @Prop({ type: Types.ObjectId, required: true, index: true }) userId: Types.ObjectId;
  @Prop({ required: true, type: String, index: true }) role: ApplicantRole;
  @Prop({ required: true, type: String, index: true }) status: RegistrationStatus;
  /** true while pending or correction_required (backs the one-open-application unique index). */
  @Prop({ required: true, default: true }) open: boolean;
  @Prop({ required: true, unique: true }) trackingCode: string;
  /** Validated, normalized RoleApplicationInput (minus `role`). Student data also stores `coachUserId`. */
  @Prop({ type: MSchema.Types.Mixed, required: true }) data: Omit<RoleApplicationInput, 'role'> & Record<string, unknown>;
  /** Normalized "first last" for search. */
  @Prop({ required: true, index: true }) searchName: string;
  @Prop({ type: [SchemaFactory.createForClass(ApplicationItem)], default: [] }) items: ApplicationItem[];
  @Prop() adminMessage?: string;
  @Prop({ type: [SchemaFactory.createForClass(HistoryEntry)], default: [] }) history: HistoryEntry[];
  @Prop({ required: true }) submittedAt: Date;
  @Prop() decidedAt?: Date;
  @Prop({ type: Types.ObjectId }) decidedBy?: Types.ObjectId;
}
export type ApplicationDocument = HydratedDocument<Application>;
export const ApplicationSchema = SchemaFactory.createForClass(Application);
ApplicationSchema.index({ status: 1, submittedAt: 1 });
/** At most one open (pending / correction_required) application per user and role, enforced by the database. */
ApplicationSchema.index({ userId: 1, role: 1 }, { unique: true, partialFilterExpression: { open: true } });

export const ApplicationEvents = { StatusChanged: 'registration.status_changed' } as const;
export interface ApplicationStatusChangedEvent {
  applicationId: string;
  userId: string;
  role: ApplicantRole;
  status: RegistrationStatus;
}
