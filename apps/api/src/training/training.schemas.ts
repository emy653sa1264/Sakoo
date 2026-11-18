import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { type HydratedDocument, Types } from 'mongoose';
import type { AttendanceStatus } from '@seko/shared';

@Schema({ _id: false })
export class ScheduleSlot {
  /** 0 = Saturday … 6 = Friday. */
  @Prop({ required: true }) weekday: number;
  @Prop({ required: true }) start: string;
  @Prop({ required: true }) end: string;
}

@Schema({ timestamps: true, collection: 'training_classes' })
export class TrainingClass {
  @Prop({ type: Types.ObjectId, required: true, index: true }) coachId: Types.ObjectId;
  @Prop({ required: true }) title: string;
  @Prop({ required: true }) disciplineId: string;
  @Prop() level?: string;
  @Prop() location?: string;
  @Prop({ type: [SchemaFactory.createForClass(ScheduleSlot)], required: true }) schedule: ScheduleSlot[];
  @Prop({ required: true }) capacity: number;
  /** Monthly tuition per student, Toman. */
  @Prop({ required: true }) feeToman: number;
  @Prop({ type: [Types.ObjectId], default: [] }) studentIds: Types.ObjectId[];
  @Prop({ type: Types.ObjectId }) programId?: Types.ObjectId;
  @Prop({ default: true }) active: boolean;
  createdAt: Date;
}
export type TrainingClassDocument = HydratedDocument<TrainingClass>;
export const TrainingClassSchema = SchemaFactory.createForClass(TrainingClass);
TrainingClassSchema.index({ studentIds: 1 });

@Schema({ _id: false })
export class AttendanceMark {
  @Prop({ type: Types.ObjectId, required: true }) studentId: Types.ObjectId;
  @Prop({ required: true, type: String }) status: AttendanceStatus;
}

@Schema({ timestamps: true, collection: 'class_sessions' })
export class ClassSession {
  @Prop({ type: Types.ObjectId, required: true }) classId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true, index: true }) coachId: Types.ObjectId;
  /** Tehran calendar date, YYYY-MM-DD. */
  @Prop({ required: true }) date: string;
  @Prop({ required: true }) start: string;
  @Prop({ required: true }) end: string;
  @Prop({ required: true }) startsAt: Date;
  @Prop({ type: [SchemaFactory.createForClass(AttendanceMark)], default: [] }) attendance: AttendanceMark[];
  @Prop() recordedAt?: Date;
}
export type ClassSessionDocument = HydratedDocument<ClassSession>;
export const ClassSessionSchema = SchemaFactory.createForClass(ClassSession);
ClassSessionSchema.index({ classId: 1, date: 1 }, { unique: true });
ClassSessionSchema.index({ 'attendance.studentId': 1, date: -1 });

@Schema()
export class ProgramItem {
  @Prop({ required: true }) week: number;
  @Prop({ required: true }) title: string;
  @Prop() detail?: string;
  @Prop() durationMin?: number;
}

@Schema({ timestamps: true, collection: 'training_programs' })
export class TrainingProgram {
  @Prop({ type: Types.ObjectId, required: true, index: true }) coachId: Types.ObjectId;
  @Prop() templateId?: string;
  @Prop({ required: true }) title: string;
  @Prop({ required: true }) disciplineId: string;
  @Prop() level?: string;
  @Prop() description?: string;
  @Prop({ required: true }) weeks: number;
  @Prop({ required: true }) sessionsPerWeek: number;
  @Prop({ type: [SchemaFactory.createForClass(ProgramItem)], default: [] }) items: (ProgramItem & { _id: Types.ObjectId })[];
  @Prop({ type: [Types.ObjectId], default: [] }) studentIds: Types.ObjectId[];
  @Prop({ type: [Types.ObjectId], default: [] }) classIds: Types.ObjectId[];
  /** Tehran date week 1 starts on. */
  @Prop({ required: true }) startsOn: string;
  createdAt: Date;
  updatedAt: Date;
}
export type TrainingProgramDocument = HydratedDocument<TrainingProgram>;
export const TrainingProgramSchema = SchemaFactory.createForClass(TrainingProgram);
TrainingProgramSchema.index({ studentIds: 1 });
TrainingProgramSchema.index({ classIds: 1 });

@Schema({ _id: false })
export class ProgressEntry {
  @Prop({ required: true }) value: number;
  @Prop({ required: true }) delta: number;
  @Prop() note?: string;
  @Prop({ required: true }) at: Date;
  @Prop({ type: Types.ObjectId }) by?: Types.ObjectId;
}

@Schema({ timestamps: true, collection: 'skill_progress' })
export class SkillProgress {
  @Prop({ type: Types.ObjectId, required: true }) studentId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true, index: true }) coachId: Types.ObjectId;
  @Prop({ required: true }) skillKey: string;
  @Prop({ required: true }) skillName: string;
  @Prop({ required: true }) value: number;
  @Prop({ type: [SchemaFactory.createForClass(ProgressEntry)], default: [] }) history: ProgressEntry[];
  updatedAt: Date;
}
export type SkillProgressDocument = HydratedDocument<SkillProgress>;
export const SkillProgressSchema = SchemaFactory.createForClass(SkillProgress);
SkillProgressSchema.index({ studentId: 1, skillKey: 1 }, { unique: true });

export type BadgeKind = 'skill' | 'milestone' | 'manual';

@Schema({ collection: 'badges' })
export class Badge {
  @Prop({ type: Types.ObjectId, required: true }) studentId: Types.ObjectId;
  @Prop({ required: true, type: String }) kind: BadgeKind;
  /** Unique per student, e.g. skill:split-180, milestone:attendance-50. */
  @Prop({ required: true }) key: string;
  @Prop({ required: true }) title: string;
  @Prop({ type: Types.ObjectId }) awardedBy?: Types.ObjectId;
  @Prop({ required: true }) awardedAt: Date;
}
export type BadgeDocument = HydratedDocument<Badge>;
export const BadgeSchema = SchemaFactory.createForClass(Badge);
BadgeSchema.index({ studentId: 1, key: 1 }, { unique: true });

@Schema({ timestamps: true, collection: 'student_profiles' })
export class StudentProfile {
  @Prop({ type: Types.ObjectId, required: true, unique: true }) studentId: Types.ObjectId;
  @Prop() belt?: string;
  @Prop() level?: string;
}
export const StudentProfileSchema = SchemaFactory.createForClass(StudentProfile);

@Schema({ timestamps: { createdAt: true, updatedAt: false }, collection: 'parent_links' })
export class ParentLink {
  @Prop({ type: Types.ObjectId, required: true }) parentId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true, index: true }) studentId: Types.ObjectId;
  createdAt: Date;
}
export const ParentLinkSchema = SchemaFactory.createForClass(ParentLink);
ParentLinkSchema.index({ parentId: 1, studentId: 1 }, { unique: true });

export type CoachLinkStatus = 'active' | 'invited';
export type CoachLinkSource = 'registration' | 'student' | 'coach';

/**
 * Coach ↔ student relationship (a student may have several coaches). Only `active` links give the coach access;
 * an `invited` link (the coach added an existing student account) waits for the student to accept.
 */
@Schema({ timestamps: { createdAt: true, updatedAt: false }, collection: 'coach_links' })
export class CoachLink {
  @Prop({ type: Types.ObjectId, required: true }) studentId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true }) coachId: Types.ObjectId;
  @Prop({ required: true, type: String }) status: CoachLinkStatus;
  @Prop({ required: true, type: String }) source: CoachLinkSource;
  @Prop({ type: Types.ObjectId }) invitedBy?: Types.ObjectId;
  /** When the link became active (an invitation is created earlier); coach revenue share counts the link's age from here. */
  @Prop() activatedAt?: Date;
  createdAt: Date;
}
export const CoachLinkSchema = SchemaFactory.createForClass(CoachLink);
CoachLinkSchema.index({ studentId: 1, coachId: 1 }, { unique: true });
CoachLinkSchema.index({ coachId: 1, status: 1 });

export const TRAINING_MODELS = [
  { name: TrainingClass.name, schema: TrainingClassSchema },
  { name: ClassSession.name, schema: ClassSessionSchema },
  { name: TrainingProgram.name, schema: TrainingProgramSchema },
  { name: SkillProgress.name, schema: SkillProgressSchema },
  { name: Badge.name, schema: BadgeSchema },
  { name: StudentProfile.name, schema: StudentProfileSchema },
  { name: ParentLink.name, schema: ParentLinkSchema },
  { name: CoachLink.name, schema: CoachLinkSchema },
];
