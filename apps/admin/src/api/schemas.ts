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
/** Optional on the wire may be absent OR null (the server stores nulls); normalised to undefined here. */
const opt = <T extends z.ZodType>(t: T) => t.nullish().transform((v) => v ?? undefined);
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
  statusReason: opt(z.string()),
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
    z.object({ id: Id, type: z.string(), status: z.string(), rejectReason: opt(z.string()) }),
  ),
  statusHistory: z.array(
    z.object({
      from: StatusSchema,
      to: StatusSchema,
      reason: opt(z.string()),
      actorName: opt(z.string()),
      createdAt: IsoDate,
    }),
  ),
  createdAt: IsoDate,
  lastLoginAt: opt(IsoDate),
});
export type UserDetail = z.infer<typeof UserDetailSchema>;

/** Parses or throws: callers (react-query) surface the throw as an error state. */
export function parseOrThrow<T>(schema: z.ZodType<T>, data: unknown): T {
  const r = schema.safeParse(data);
  if (!r.success) throw new Error('unexpected API response shape');
  return r.data;
}

// ---- documents ------------------------------------------------------------------------------

export const DOC_STATUSES = ['pending_upload', 'uploaded', 'approved', 'rejected', 'rejected_content'] as const;
export type DocStatus = (typeof DOC_STATUSES)[number];
const DocStatusSchema = z.enum(DOC_STATUSES);

/** Only the safe queue columns are parsed: anything else the server sends (filename, national ID, ...) is stripped. */
export const DocQueueItemSchema = z.object({
  id: Id,
  type: z.string().min(1),
  status: DocStatusSchema,
  userId: Id,
  userFullName: z.string(),
  role: z.string().min(1),
  province: z.string(),
  sport: z.string(),
  uploadedAt: IsoDate,
});
export type DocQueueItem = z.infer<typeof DocQueueItemSchema>;

export const DocSearchResponseSchema = z.object({
  items: z.array(DocQueueItemSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
});

export const DocByUserSchema = z.object({
  required: z.array(z.string()),
  optional: z.array(z.string()),
  documents: z.array(
    z.object({
      id: Id,
      type: z.string().min(1),
      status: DocStatusSchema,
      rejectReason: opt(z.string()),
      uploadedAt: opt(IsoDate),
      sizeBytes: opt(z.number().nonnegative()),
      mime: opt(z.string()),
    }),
  ),
});
export type DocByUser = z.infer<typeof DocByUserSchema>;
export type UserDocument = DocByUser['documents'][number];

/** The signed URL is short-lived and secret: only http(s) is accepted (no javascript:/data:). */
export const SignedUrlSchema = z.object({
  url: z.string().regex(/^https?:\/\/\S+$/i),
  expiresAt: IsoDate,
});
export type SignedUrl = z.infer<typeof SignedUrlSchema>;

export const DocActionResultSchema = z.object({ id: Id, status: DocStatusSchema });
