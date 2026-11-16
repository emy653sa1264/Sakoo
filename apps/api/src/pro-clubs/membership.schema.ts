import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { type HydratedDocument, Types } from 'mongoose';
import type { ClubStatus } from '@seko/shared';

@Schema({ _id: false })
export class ClubPayment {
  @Prop({ required: true }) amount: number;
  @Prop({ required: true }) trackId: string;
  @Prop({ required: true, type: String }) status: 'pending' | 'paid';
  @Prop() refNumber?: string;
  @Prop() paidAt?: Date;
}

@Schema({ _id: false })
export class VideoSubmission {
  @Prop({ type: Types.ObjectId, required: true }) fileId: Types.ObjectId;
  @Prop({ required: true }) submittedAt: Date;
}

@Schema({ _id: false })
export class ClubReview {
  @Prop({ required: true, type: String }) decision: 'approve' | 'reject' | 'correction';
  @Prop({ type: Object }) scores?: { angle?: number; stability?: number; unassisted?: number };
  @Prop() feedback?: string;
  @Prop({ type: Types.ObjectId, required: true }) by: Types.ObjectId;
  @Prop({ required: true }) at: Date;
}

@Schema({ _id: false })
export class ClubHistoryEntry {
  @Prop({ required: true, type: String }) status: ClubStatus;
  @Prop({ required: true }) at: Date;
  @Prop() note?: string;
}

/** One user's membership in one professional club. Membership, payment and achievement approval are separate steps. */
@Schema({ timestamps: true, collection: 'clubmemberships' })
export class ClubMembership {
  @Prop({ type: Types.ObjectId, required: true, index: true }) userId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true, index: true }) clubId: Types.ObjectId;
  @Prop({ required: true, type: String, index: true }) status: ClubStatus;
  @Prop({ required: true }) disciplineId: string;
  /** Name printed on the certificate. */
  @Prop({ required: true }) holderName: string;
  @Prop({ type: SchemaFactory.createForClass(ClubPayment) }) payment?: ClubPayment;
  @Prop({ type: [SchemaFactory.createForClass(VideoSubmission)], default: [] }) submissions: VideoSubmission[];
  @Prop() reviewDueAt?: Date;
  @Prop({ type: SchemaFactory.createForClass(ClubReview) }) review?: ClubReview;
  @Prop() certificateCode?: string;
  @Prop({ type: [SchemaFactory.createForClass(ClubHistoryEntry)], default: [] }) history: ClubHistoryEntry[];
  updatedAt: Date;
}
export type ClubMembershipDocument = HydratedDocument<ClubMembership>;
export const ClubMembershipSchema = SchemaFactory.createForClass(ClubMembership);
ClubMembershipSchema.index({ userId: 1, clubId: 1 }, { unique: true });
ClubMembershipSchema.index({ status: 1, updatedAt: 1 });

export const ClubEvents = { MembershipStatusChanged: 'club.membership_status_changed', CertificateIssued: 'club.certificate_issued' } as const;
export interface ClubMembershipStatusChangedEvent {
  membershipId: string;
  userId: string;
  clubId: string;
  status: ClubStatus;
}
