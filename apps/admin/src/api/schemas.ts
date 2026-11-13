import { z } from 'zod';

/**
 * Strict response schemas for the admin API. A mismatch makes the query FAIL (error state):
 * unvalidated server data is never rendered. Unknown extra keys are stripped.
 */
export const ACCOUNT_STATUSES = ['unverified', 'pending_review', 'approved', 'rejected', 'suspended', 'blocked'] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];
const StatusSchema = z.enum(ACCOUNT_STATUSES);

const IsoDate = z.string().refine((s) => !Number.isNaN(Date.parse(s)), 'invalid date');
const Id = z.string().min(1);
const NamedRef = z.object({ id: Id, name: z.string() });

export const RefListSchema = z.array(NamedRef);
export type NamedRef = z.infer<typeof NamedRef>;

export const UserListItemSchema = z.object({
  id: Id,
  fullName: z.string(),
  role: z.string().min(1),
  status: StatusSchema,
  maskedNationalId: z.string(),
  mobile: z.string(),
  province: z.string(),
  city: z.string(),
  sport: z.string(),
  createdAt: IsoDate,
});
export type UserListItem = z.infer<typeof UserListItemSchema>;

export const UserSearchResponseSchema = z.object({
  items: z.array(UserListItemSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
});
export type UserSearchResponse = z.infer<typeof UserSearchResponseSchema>;

export const UserDetailSchema = z.object({
  id: Id,
  role: z.string().min(1),
  status: StatusSchema,
  statusReason: z.string().optional(),
  firstName: z.string(),
  lastName: z.string(),
  nationalId: z.string(),
  mobile: z.string(),
  birthDate: IsoDate,
  gender: z.string(),
  province: NamedRef,
  city: NamedRef,
  sport: NamedRef,
  profile: z.record(z.string(), z.unknown()),
  documents: z.array(
    z.object({ id: Id, type: z.string(), status: z.string(), rejectReason: z.string().optional() }),
  ),
  statusHistory: z.array(
    z.object({
      from: StatusSchema,
      to: StatusSchema,
      reason: z.string().optional(),
      actorName: z.string().optional(),
      createdAt: IsoDate,
    }),
  ),
  createdAt: IsoDate,
  lastLoginAt: IsoDate.optional(),
});
export type UserDetail = z.infer<typeof UserDetailSchema>;

/** Parses or throws: callers (react-query) surface the throw as an error state. */
export function parseOrThrow<T>(schema: z.ZodType<T>, data: unknown): T {
  const r = schema.safeParse(data);
  if (!r.success) throw new Error('unexpected API response shape');
  return r.data;
}
