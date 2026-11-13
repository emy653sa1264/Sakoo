import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';
import { ACCOUNT_STATUSES, ROLES, type AccountStatus, type Role } from './account-status';

@Schema({ collection: 'users', strict: true, timestamps: { createdAt: true, updatedAt: false } })
export class User {
  /** Stored as normalised Latin digits. */
  @Prop({ type: String, required: true, unique: true }) nationalId!: string;
  @Prop({ type: String, required: true, unique: true }) mobile!: string;
  @Prop({ type: String, required: true, select: false }) passwordHash!: string;
  @Prop({ type: String, required: true, enum: ROLES }) role!: Role;
  @Prop({ type: String, enum: ACCOUNT_STATUSES, default: 'unverified' }) status!: AccountStatus;
  @Prop({ type: String }) firstName?: string;
  @Prop({ type: String }) lastName?: string;
  @Prop({ type: Date }) birthDate?: Date;
  @Prop({ type: String }) gender?: string;
  @Prop({ type: String }) provinceId?: string;
  @Prop({ type: String }) cityId?: string;
  @Prop({ type: String }) sportId?: string;
  @Prop({ type: Boolean, default: true }) smsInformational!: boolean;
  @Prop({ type: Date }) termsAcceptedAt?: Date;
  @Prop({ type: Date }) lastLoginAt?: Date;
  /** Set when the registration OTP was verified (additive field; absent for older rows). */
  @Prop({ type: Date }) mobileVerifiedAt?: Date;
  /** Why the account is currently rejected/suspended/blocked (cleared on approval). The full trail lives in account_status_history. */
  @Prop({ type: String }) statusReason?: string;
  /** searchKey(firstName + lastName) / searchKey(lastName + firstName): anchored-prefix admin name search (indexed). Maintained by UsersService/AdminUsersService. */
  @Prop({ type: String }) searchName?: string;
  @Prop({ type: String }) searchNameRev?: string;
  createdAt!: Date;
}

export type UserDocument = HydratedDocument<User>;
export const UserSchema = SchemaFactory.createForClass(User);
UserSchema.index({ createdAt: -1, _id: 1 });
UserSchema.index({ role: 1, status: 1, createdAt: -1 });
UserSchema.index({ searchName: 1 });
UserSchema.index({ searchNameRev: 1 });
