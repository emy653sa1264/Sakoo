import type { Connection } from 'mongoose';
import { hash as argonHash } from '@node-rs/argon2';
import { isStrongPassword, isValidIranMobile, isValidIranianNationalId, normalizeDigits } from '../common/input-rules';
import { User, UserSchema } from '../users/user.schema';
import { nameSearchKeys } from '../users/users.service';

export const ADMIN_PASSWORD_MIN = 12;
const DEFAULT_FIRST = 'مدیر';
const DEFAULT_LAST = 'سامانه';

export interface SeedAdminInput {
  nationalId: string | undefined;
  mobile: string | undefined;
  password: string | undefined;
  firstName?: string;
  lastName?: string;
  /** INITIAL_ADMIN_FORCE_PASSWORD=1: rotate the stored hash of an existing admin. */
  forcePassword?: boolean;
}

/** Messages never contain the password or any submitted value. */
export class SeedAdminError extends Error {}

/** Same argon2id profile as PasswordService (kept literal here so the CLI does not need the Nest container). */
const ARGON2ID = { algorithm: 2, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export function validateSeedAdminInput(i: SeedAdminInput): { nationalId: string; mobile: string; password: string; firstName: string; lastName: string } {
  if (!i.nationalId || !isValidIranianNationalId(i.nationalId)) throw new SeedAdminError('INITIAL_ADMIN_NATIONAL_ID is missing or not a valid national ID');
  if (!i.mobile || !isValidIranMobile(i.mobile)) throw new SeedAdminError('INITIAL_ADMIN_MOBILE is missing or not a valid mobile number');
  const p = i.password ?? '';
  if (p.length < ADMIN_PASSWORD_MIN || !isStrongPassword(p)) {
    throw new SeedAdminError(`INITIAL_ADMIN_PASSWORD is missing or weak: at least ${ADMIN_PASSWORD_MIN} characters with a letter and a digit are required`);
  }
  const firstName = i.firstName?.trim() || DEFAULT_FIRST;
  const lastName = i.lastName?.trim() || DEFAULT_LAST;
  return { nationalId: normalizeDigits(i.nationalId), mobile: normalizeDigits(i.mobile), password: p, firstName, lastName };
}

/**
 * Creates or updates the initial super_admin (idempotent: keyed by national ID). Returns the user id only.
 * An existing account with that national ID that is NOT a super_admin is never promoted (refused), and a mobile
 * already held by someone else is refused.
 */
export async function seedAdmin(conn: Connection, input: SeedAdminInput): Promise<string> {
  const v = validateSeedAdminInput(input);
  const users = conn.models[User.name] ?? conn.model(User.name, UserSchema);
  const existing = await users.findOne({ nationalId: v.nationalId }).select('role mobile').lean<{ _id: { toString(): string }; role: string; mobile: string }>();

  if (!existing) {
    if (await users.exists({ mobile: v.mobile })) throw new SeedAdminError('the mobile number already belongs to another account');
    const created = await users.create({
      nationalId: v.nationalId,
      mobile: v.mobile,
      passwordHash: await argonHash(v.password, ARGON2ID),
      role: 'super_admin',
      status: 'approved',
      firstName: v.firstName,
      lastName: v.lastName,
      ...nameSearchKeys(v.firstName, v.lastName),
    });
    return created._id.toString();
  }
  if (existing.role !== 'super_admin') throw new SeedAdminError('an account with that national ID exists and is not a super_admin; refusing to promote it');
  if (existing.mobile !== v.mobile && (await users.exists({ mobile: v.mobile, _id: { $ne: existing._id } }))) {
    throw new SeedAdminError('the mobile number already belongs to another account');
  }
  const $set: Record<string, unknown> = {
    mobile: v.mobile,
    status: 'approved',
    firstName: v.firstName,
    lastName: v.lastName,
    ...nameSearchKeys(v.firstName, v.lastName),
  };
  if (input.forcePassword) $set.passwordHash = await argonHash(v.password, ARGON2ID);
  await users.updateOne({ _id: existing._id }, { $set, $unset: { statusReason: 1 } });
  return existing._id.toString();
}

/** One-off, idempotent: derives the indexed name-search keys for users created before they existed. Returns the number updated. */
export async function backfillSearchNames(conn: Connection): Promise<number> {
  const users = conn.models[User.name] ?? conn.model(User.name, UserSchema);
  const rows = await users.find({ searchName: { $exists: false } }).select('firstName lastName').lean<{ _id: unknown; firstName?: string; lastName?: string }[]>();
  let n = 0;
  for (const r of rows) {
    await users.updateOne({ _id: r._id as never }, { $set: nameSearchKeys(r.firstName, r.lastName) });
    n += 1;
  }
  return n;
}
