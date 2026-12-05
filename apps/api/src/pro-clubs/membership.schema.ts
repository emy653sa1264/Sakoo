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

/** One judge on a video's panel with the judge's evaluation and the admin's approval of it. */
@Schema({ _id: false })
export class PanelJudge {
  @Prop({ type: Types.ObjectId, required: true }) judgeId: Types.ObjectId;
  /** Name at assignment time. */
  @Prop({ required: true }) name: string;
  @Prop({ type: Object }) evaluation?: {
    decision: 'approve' | 'reject' | 'correction';
    scores?: { angle?: number; stability?: number; unassisted?: number };
    feedback?: string;
    by: Types.ObjectId;
    at: Date;
  };
  @Prop({ type: Object }) approval?: {
    status: 'approved' | 'rejected';
    note?: string;
    by: Types.ObjectId;
    at: Date;
    /** Judge fee (Toman) recorded when the evaluation was approved; `owed` until credited to a linked wallet. */
    fee?: number;
    feeStatus?: 'owed' | 'paid';
  };
}

/** Exactly three judges per submission; the outcome is the majority of the admin-approved evaluations. */
@Schema({ _id: false })
export class JudgingPanel {
  @Prop({ type: [SchemaFactory.createForClass(PanelJudge)], default: [] }) judges: PanelJudge[];
  @Prop({ type: Types.ObjectId, required: true }) assignedBy: Types.ObjectId;
  @Prop({ required: true }) assignedAt: Date;
  /** The judges' share of the club fee when this panel was assigned; 0 = flat fees. */
  @Prop() percent?: number;
  @Prop({ type: String }) outcome?: 'approved' | 'rejected' | 'correction_required';
  @Prop() decidedAt?: Date;
}

/** Student appeal against a rejection (one per attempt). */
@Schema({ _id: false })
export class ClubAppeal {
  @Prop({ required: true, type: String }) status: 'pending' | 'upheld' | 'denied';
  @Prop({ required: true }) reason: string;
  @Prop({ required: true }) filedAt: Date;
  @Prop() decidedAt?: Date;
  @Prop({ type: Types.ObjectId }) decidedBy?: Types.ObjectId;
  @Prop() decisionNote?: string;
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
  /** Absent on memberships that predate the judges panel. */
  @Prop({ type: SchemaFactory.createForClass(JudgingPanel) }) judging?: JudgingPanel;
  @Prop({ type: SchemaFactory.createForClass(ClubAppeal) }) appeal?: ClubAppeal;
  /** After a denied appeal the member may upload exactly one more video: `available` → `used`. */
  @Prop({ type: String }) extraSubmission?: 'available' | 'used';
  @Prop() certificateCode?: string;
  @Prop({ type: [SchemaFactory.createForClass(ClubHistoryEntry)], default: [] }) history: ClubHistoryEntry[];
  updatedAt: Date;
}
export type ClubMembershipDocument = HydratedDocument<ClubMembership>;
export const ClubMembershipSchema = SchemaFactory.createForClass(ClubMembership);
ClubMembershipSchema.index({ userId: 1, clubId: 1 }, { unique: true });
ClubMembershipSchema.index({ status: 1, updatedAt: 1 });

export const ClubEvents = {
  MembershipStatusChanged: 'club.membership_status_changed',
  CertificateIssued: 'club.certificate_issued',
  AppealFiled: 'club.appeal_filed',
  AppealDecided: 'club.appeal_decided',
} as const;
export interface ClubAppealEvent {
  membershipId: string;
  userId: string;
  clubId: string;
  /** Set on `AppealDecided`. */
  decision?: 'upheld' | 'denied';
  note?: string;
}
export interface ClubMembershipStatusChangedEvent {
  membershipId: string;
  userId: string;
  clubId: string;
  status: ClubStatus;
}
