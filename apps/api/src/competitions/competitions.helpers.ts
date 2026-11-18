import { Types } from 'mongoose';
import type { UserDocument } from '../users/user.schema.js';
import { AppException } from '../common/errors.js';

export type ActorRole = 'super_admin' | 'club_manager' | 'coach' | 'user';
export interface Actor {
  id: Types.ObjectId;
  role: ActorRole;
  admin: boolean;
  name: string;
}

export function actorOf(user: UserDocument): Actor {
  const approved = user.roles.filter((r) => r.status === 'approved').map((r) => r.role);
  const admin = approved.includes('super_admin');
  const role: ActorRole = admin ? 'super_admin' : approved.includes('club_manager') ? 'club_manager' : approved.includes('coach') ? 'coach' : 'user';
  return { id: user._id, role, admin, name: [user.firstName, user.lastName].filter(Boolean).join(' ') || 'کاربر' };
}

export const hasRole = (user: UserDocument, ...roles: string[]) => user.roles.some((r) => r.status === 'approved' && roles.includes(r.role));
export const fullName = (u: { firstName?: string; lastName?: string }) => [u.firstName, u.lastName].filter(Boolean).join(' ') || 'کاربر';

export const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const isDup = (e: unknown) => typeof e === 'object' && e !== null && (e as { code?: number }).code === 11000;

export const competitionNotFound = () => new AppException('COMPETITION_NOT_FOUND', 'مسابقه یافت نشد.', 404);
export const registrationNotFound = () => new AppException('REGISTRATION_NOT_FOUND', 'ثبت‌نام یافت نشد.', 404);
export const matchNotFound = () => new AppException('MATCH_NOT_FOUND', 'مسابقهٔ مورد نظر یافت نشد.', 404);
export const invalidState = (message: string, code = 'INVALID_STATE') => new AppException(code, message, 409);

export const posterUrl = (fileId?: string) => (fileId ? `/api/v1/public/files/${fileId}` : undefined);
export const HOUR = 3_600_000;

export const oneOf = (value: string, ...list: string[]) => list.includes(value);
