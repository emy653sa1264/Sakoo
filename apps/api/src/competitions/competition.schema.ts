import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { type HydratedDocument, Schema as MSchema, Types } from 'mongoose';
import type {
  AgeGroup,
  BracketFormat,
  CompetitionEarningStatus,
  CompetitionRegistrationPaymentStatus,
  CompetitionRegistrationStatus,
  CompetitionRules,
  CompetitionStatus,
  Gender,
  MatchStatus,
  MatchWinner,
  SkillLevel,
  WeightClass,
} from '@seko/shared';

const Mixed = MSchema.Types.Mixed;

/** Per-competition referee assignment (no global role). */
@Schema({ _id: false })
export class RefereeEntry {
  @Prop({ type: Types.ObjectId, required: true }) userId: Types.ObjectId;
  @Prop({ required: true }) name: string;
  @Prop({ required: true }) mobile: string;
}
export const RefereeEntrySchema = SchemaFactory.createForClass(RefereeEntry);

@Schema({ timestamps: true, collection: 'competitions' })
export class Competition {
  @Prop({ type: Types.ObjectId, required: true }) ownerId: Types.ObjectId;
  @Prop({ required: true }) organizerName: string;
  @Prop() clubName?: string;

  @Prop({ required: true }) title: string;
  @Prop({ required: true }) sportId: string;
  @Prop({ default: '' }) description: string;
  @Prop() posterFileId?: string;
  @Prop({ required: true }) provinceId: string;
  @Prop({ required: true }) cityId: string;
  @Prop({ required: true }) venue: string;
  @Prop() address?: string;
  /** Gregorian YYYY-MM-DD (Tehran). */
  @Prop({ required: true }) eventDate: string;
  @Prop({ required: true }) eventEndDate: string;
  /** Start of `eventDate` and end of `eventEndDate` (Tehran); owner earnings settle after `endsAt`. */
  @Prop({ required: true }) startsAt: Date;
  @Prop({ required: true }) endsAt: Date;
  @Prop({ required: true }) registrationDeadline: Date;
  @Prop({ required: true }) capacity: number;
  /** Held and paid registrations. Moved only by guarded atomic updates. */
  @Prop({ required: true, default: 0 }) registeredCount: number;
  @Prop({ required: true }) fee: number;
  @Prop({ type: [String], default: ['male', 'female'] }) genders: Gender[];
  @Prop({ type: Mixed, default: [] }) ageGroups: AgeGroup[];
  @Prop({ type: Mixed, default: [] }) weightClasses: WeightClass[];
  @Prop({ type: Mixed, required: true }) rules: CompetitionRules;

  @Prop({ required: true, type: String, default: 'draft' }) status: CompetitionStatus;
  @Prop() rejectionReason?: string;
  @Prop() cancelReason?: string;
  @Prop() publishedAt?: Date;
  @Prop() startedAt?: Date;
  @Prop() finishedAt?: Date;
  @Prop({ default: false }) resultsPublished: boolean;
  @Prop({ type: [RefereeEntrySchema], default: [] }) referees: RefereeEntry[];
  /** Bib number sequence. */
  @Prop({ default: 0 }) bibCounter: number;
  @Prop({ required: true }) searchTitle: string;
  createdAt: Date;
  updatedAt: Date;
}
export type CompetitionDocument = HydratedDocument<Competition>;
export const CompetitionSchema = SchemaFactory.createForClass(Competition);
CompetitionSchema.index({ status: 1, eventDate: 1 });
CompetitionSchema.index({ ownerId: 1, createdAt: -1 });
CompetitionSchema.index({ status: 1, registrationDeadline: 1 });

/** A category group of one competition (age group x gender x weight class x skill), created on demand. */
@Schema({ timestamps: true, collection: 'competition_categories' })
export class CompetitionCategory {
  @Prop({ type: Types.ObjectId, required: true }) competitionId: Types.ObjectId;
  @Prop({ required: true }) key: string;
  @Prop({ required: true }) label: string;
  @Prop({ required: true }) ageGroup: string;
  @Prop({ required: true, type: String }) gender: Gender;
  @Prop({ type: String, default: null }) weightClass: string | null;
  @Prop({ type: String, default: null }) skillLevel: SkillLevel | null;
  /** Set when the organizer merged this group into another one. */
  @Prop({ type: Types.ObjectId }) mergedIntoId?: Types.ObjectId;
  createdAt: Date;
}
export type CompetitionCategoryDocument = HydratedDocument<CompetitionCategory>;
export const CompetitionCategorySchema = SchemaFactory.createForClass(CompetitionCategory);
CompetitionCategorySchema.index({ competitionId: 1, key: 1 }, { unique: true });

@Schema({ timestamps: true, collection: 'competition_registrations' })
export class CompetitionRegistration {
  @Prop({ type: Types.ObjectId, required: true }) competitionId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true }) ownerId: Types.ObjectId;
  @Prop({ required: true }) competitionTitle: string;
  @Prop({ required: true }) eventDate: string;
  @Prop({ type: Types.ObjectId, required: true }) athleteId: Types.ObjectId;
  /** Who pays and gets refunds: the athlete, or the parent. */
  @Prop({ type: Types.ObjectId, required: true }) payerId: Types.ObjectId;
  @Prop({ required: true }) athleteName: string;
  @Prop() clubName?: string;
  @Prop({ required: true }) birthDate: string;
  @Prop({ required: true, type: String }) gender: Gender;
  @Prop({ type: String }) skillLevel?: SkillLevel;
  @Prop({ required: true }) declaredWeight: number;
  @Prop() weighedWeight?: number;
  @Prop() weighedAt?: Date;
  @Prop({ type: Types.ObjectId }) weighedBy?: Types.ObjectId;

  @Prop({ required: true, type: String, default: 'pending_payment' }) status: CompetitionRegistrationStatus;
  @Prop({ required: true, type: String, default: 'unpaid' }) paymentStatus: CompetitionRegistrationPaymentStatus;
  /** true while the registration occupies a seat; the partial unique index below blocks a second active one. */
  @Prop({ default: true }) active?: boolean;
  @Prop({ required: true }) fee: number;
  @Prop() commissionPercent?: number;
  @Prop() commissionAmount?: number;
  @Prop() ownerEarning?: number;
  /** A platform-run competition: `ownerEarning` belongs to the athlete's coaches, not to the organizer. */
  @Prop() toCoaches?: boolean;
  @Prop({ type: String }) payWith?: 'wallet' | 'gateway';
  @Prop({ type: Types.ObjectId }) paymentId?: Types.ObjectId;
  @Prop() holdExpiresAt?: Date;
  @Prop() paidAt?: Date;
  @Prop() refundAmount?: number;
  @Prop() cancelledAt?: Date;

  @Prop({ type: Types.ObjectId }) categoryId?: Types.ObjectId;
  @Prop() categoryKey?: string;
  @Prop() categoryLabel?: string;
  @Prop({ required: true, type: String, default: 'eligible' }) eligibility: 'eligible' | 'ineligible';
  @Prop() bibNumber?: number;
  @Prop() cardCode?: string;
  createdAt: Date;
}
export type CompetitionRegistrationDocument = HydratedDocument<CompetitionRegistration>;
export const CompetitionRegistrationSchema = SchemaFactory.createForClass(CompetitionRegistration);
CompetitionRegistrationSchema.index({ competitionId: 1, athleteId: 1 }, { unique: true, partialFilterExpression: { active: true } });
CompetitionRegistrationSchema.index({ competitionId: 1, status: 1, createdAt: 1 });
CompetitionRegistrationSchema.index({ payerId: 1, createdAt: -1 });
CompetitionRegistrationSchema.index({ athleteId: 1, createdAt: -1 });
CompetitionRegistrationSchema.index({ status: 1, holdExpiresAt: 1 });
CompetitionRegistrationSchema.index({ competitionId: 1, categoryId: 1 });

/** One generated bracket version of one category. History is kept: older versions become `superseded`. */
@Schema({ timestamps: true, collection: 'competition_brackets' })
export class CompetitionBracket {
  @Prop({ type: Types.ObjectId, required: true }) competitionId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true }) categoryId: Types.ObjectId;
  @Prop({ required: true }) categoryLabel: string;
  @Prop({ required: true, type: String }) format: BracketFormat;
  @Prop({ required: true }) size: number;
  @Prop({ required: true }) rounds: number;
  @Prop({ required: true }) byes: number;
  @Prop({ required: true }) generationVersion: number;
  @Prop({ required: true, type: String, default: 'active' }) status: 'active' | 'superseded';
  @Prop({ default: false }) stale: boolean;
  @Prop({ default: false }) complete: boolean;
  /** registrationId -> { athleteName, clubName, bibNumber } snapshot taken at generation. */
  @Prop({ type: Mixed, default: {} }) participants: Record<string, { athleteName: string; clubName?: string; bibNumber?: number }>;
  /** Final places once complete: [{ registrationId, rank }]. */
  @Prop({ type: Mixed }) placements?: { registrationId: string; rank: number }[];
  @Prop({ type: Mixed }) standings?: unknown;
  @Prop({ type: Types.ObjectId }) generatedBy?: Types.ObjectId;
  @Prop({ required: true }) generatedAt: Date;
  createdAt: Date;
}
export type CompetitionBracketDocument = HydratedDocument<CompetitionBracket>;
export const CompetitionBracketSchema = SchemaFactory.createForClass(CompetitionBracket);
CompetitionBracketSchema.index({ categoryId: 1, generationVersion: 1 }, { unique: true });
// At most one active bracket per category, even under concurrent generation.
CompetitionBracketSchema.index({ categoryId: 1 }, { unique: true, partialFilterExpression: { status: 'active' } });
CompetitionBracketSchema.index({ competitionId: 1, status: 1 });

@Schema({ _id: false })
export class MatchCorrection {
  @Prop({ required: true }) at: Date;
  @Prop({ type: Types.ObjectId }) by?: Types.ObjectId;
  @Prop({ required: true }) reason: string;
  @Prop({ type: Mixed }) before: unknown;
}
export const MatchCorrectionSchema = SchemaFactory.createForClass(MatchCorrection);

@Schema({ timestamps: true, collection: 'competition_matches' })
export class CompetitionMatch {
  @Prop({ type: Types.ObjectId, required: true }) competitionId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true }) bracketId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true }) categoryId: Types.ObjectId;
  @Prop({ required: true }) round: number;
  @Prop({ required: true }) number: number;
  @Prop({ type: Types.ObjectId, default: null }) oneRegId: Types.ObjectId | null;
  @Prop({ type: Types.ObjectId, default: null }) twoRegId: Types.ObjectId | null;
  @Prop({ default: false }) bye: boolean;
  @Prop({ required: true, type: String, default: 'pending' }) status: MatchStatus;
  @Prop({ type: String }) winner?: MatchWinner;
  /** The advancing registration (null/absent for a draw). */
  @Prop({ type: Types.ObjectId }) winnerRegId?: Types.ObjectId;
  @Prop() scoreOne?: number;
  @Prop() scoreTwo?: number;
  @Prop() technicalOne?: number;
  @Prop() technicalTwo?: number;
  @Prop({ type: { round: Number, number: Number, slot: Number }, _id: false }) next?: { round: number; number: number; slot: 1 | 2 };
  /** Set once the winner was written into the next match (exactly-once guard, repaired by the job after a crash). */
  @Prop({ default: false }) advanced: boolean;
  @Prop({ type: Types.ObjectId }) refereeId?: Types.ObjectId;
  @Prop() court?: string;
  @Prop() scheduledAt?: Date;
  @Prop() submittedAt?: Date;
  @Prop({ type: Types.ObjectId }) submittedBy?: Types.ObjectId;
  @Prop() confirmedAt?: Date;
  @Prop({ type: Types.ObjectId }) confirmedBy?: Types.ObjectId;
  @Prop({ type: [MatchCorrectionSchema], default: [] }) corrections: MatchCorrection[];
  createdAt: Date;
}
export type CompetitionMatchDocument = HydratedDocument<CompetitionMatch>;
export const CompetitionMatchSchema = SchemaFactory.createForClass(CompetitionMatch);
CompetitionMatchSchema.index({ bracketId: 1, round: 1, number: 1 }, { unique: true });
CompetitionMatchSchema.index({ competitionId: 1, status: 1 });
CompetitionMatchSchema.index({ oneRegId: 1 });
CompetitionMatchSchema.index({ twoRegId: 1 });

@Schema({ timestamps: { createdAt: 'issuedAt', updatedAt: false }, collection: 'athlete_cards' })
export class AthleteCard {
  @Prop({ required: true, unique: true }) code: string;
  @Prop({ type: Types.ObjectId, required: true, unique: true }) registrationId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true }) competitionId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true }) athleteId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true }) payerId: Types.ObjectId;
  @Prop({ required: true }) athleteName: string;
  @Prop() clubName?: string;
  @Prop({ required: true }) competitionTitle: string;
  @Prop({ required: true }) eventDate: string;
  @Prop({ required: true }) venue: string;
  @Prop() categoryLabel?: string;
  @Prop({ required: true }) bibNumber: number;
  @Prop({ required: true, type: String, default: 'active' }) status: 'active' | 'revoked';
  @Prop({ type: { rank: Number, label: String }, _id: false }) result?: { rank: number; label: string };
  issuedAt: Date;
}
export type AthleteCardDocument = HydratedDocument<AthleteCard>;
export const AthleteCardSchema = SchemaFactory.createForClass(AthleteCard);
AthleteCardSchema.index({ athleteId: 1 });
AthleteCardSchema.index({ payerId: 1 });

/** Commission ledger of competition fees (Phase 5 model, kind `competition_fee`): one immutable-amount row per paid registration. */
@Schema({ timestamps: true, collection: 'competition_earnings' })
export class CompetitionEarning {
  @Prop({ required: true, default: 'competition_fee' }) kind: string;
  @Prop({ type: Types.ObjectId, required: true, unique: true }) registrationId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true }) competitionId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true }) ownerId: Types.ObjectId;
  @Prop({ required: true }) title: string;
  @Prop({ required: true }) gross: number;
  @Prop({ required: true }) commissionPercent: number;
  @Prop({ required: true }) commissionAmount: number;
  @Prop({ required: true }) ownerAmount: number;
  /** See CompetitionRegistration.toCoaches. */
  @Prop() toCoaches?: boolean;
  @Prop({ required: true, type: String, default: 'pending' }) status: CompetitionEarningStatus;
  @Prop({ required: true }) paidAt: Date;
  /** The organizer is credited once this instant has passed (end of the competition). */
  @Prop({ required: true }) settleAfter: Date;
  @Prop() settledAt?: Date;
  @Prop() voidedAt?: Date;
  createdAt: Date;
}
export type CompetitionEarningDocument = HydratedDocument<CompetitionEarning>;
export const CompetitionEarningSchema = SchemaFactory.createForClass(CompetitionEarning);
CompetitionEarningSchema.index({ competitionId: 1, status: 1 });
CompetitionEarningSchema.index({ status: 1, settleAfter: 1 });
CompetitionEarningSchema.index({ ownerId: 1, paidAt: -1 });
