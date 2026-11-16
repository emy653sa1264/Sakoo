import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { type HydratedDocument, Types } from 'mongoose';
import type { RegistrationStatus, Role } from '@seko/shared';

@Schema({ _id: false })
export class RoleEntry {
  @Prop({ required: true, type: String }) role: Role;
  @Prop({ required: true, type: String }) status: RegistrationStatus;
  @Prop({ type: Types.ObjectId }) applicationId?: Types.ObjectId;
  @Prop({ type: String }) coachCode?: string;
}
const RoleEntrySchema = SchemaFactory.createForClass(RoleEntry);

@Schema({ timestamps: true })
export class User {
  @Prop({ required: true, unique: true, index: true }) mobile: string;
  @Prop() passwordHash?: string;
  @Prop() firstName?: string;
  @Prop() lastName?: string;
  @Prop({ type: [RoleEntrySchema], default: [] }) roles: RoleEntry[];
  @Prop({ type: String }) activeRole?: Role;
  /** Set by a super admin: the user cannot sign in, refresh or use an access token. */
  @Prop({ default: false, index: true }) suspended?: boolean;
  @Prop() suspendedAt?: Date;
  @Prop() suspendReason?: string;
  /** Last time tokens were issued (login, OTP login or refresh). */
  @Prop() lastLoginAt?: Date;
  createdAt: Date;
}
export type UserDocument = HydratedDocument<User>;
export const UserSchema = SchemaFactory.createForClass(User);
UserSchema.index(
  { 'roles.coachCode': 1 },
  { unique: true, partialFilterExpression: { 'roles.coachCode': { $type: 'string' } } },
);

export interface MeDto {
  id: string;
  mobile: string;
  firstName?: string;
  lastName?: string;
  roles: { role: Role; status: RegistrationStatus; coachCode?: string }[];
  activeRole?: Role;
}

export function toMe(u: UserDocument): MeDto {
  return {
    id: u.id,
    mobile: u.mobile,
    firstName: u.firstName,
    lastName: u.lastName,
    roles: u.roles.map((r) => ({ role: r.role, status: r.status, ...(r.coachCode ? { coachCode: r.coachCode } : {}) })),
    activeRole: u.activeRole,
  };
}
