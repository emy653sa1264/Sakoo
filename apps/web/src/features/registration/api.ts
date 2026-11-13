import { z } from 'zod';
import { ApiError, MSG_OFFLINE } from '@sakko/web-common';
import { apiClient } from '@/api/client';
import { messageOf } from '@/api/errors';
import { UploadError } from './upload';

/** Registration endpoints. The registration token travels ONLY as a per-request bearer header on the token routes. */
export const REG_PATHS = {
  start: '/api/registration/start',
  resendOtp: '/api/registration/resend-otp',
  verifyOtp: '/api/registration/verify-otp',
  submit: '/api/registration/submit',
  uploadUrl: '/api/documents/upload-url',
  documents: '/api/documents',
} as const;

export const MSG_UNEXPECTED = 'پاسخ نامعتبر از سرور دریافت شد؛ لطفاً دوباره تلاش کنید';
export const MSG_SESSION_EXPIRED = 'نشست ثبت‌نام منقضی شده است';

const StartSchema = z.object({ registrationToken: z.string().min(1), expiresInSeconds: z.number().positive() });
const ResendSchema = z.object({ expiresInSeconds: z.number().positive(), resendAfterSeconds: z.number().nonnegative() });
const VerifySchema = z.object({ verified: z.literal(true) });
/** Presigned targets must be https; plain http only for localhost/127.0.0.1 or a dev build. */
export function isAllowedUploadUrl(v: string): boolean {
  try {
    const u = new URL(v);
    if (u.protocol === 'https:') return true;
    return u.protocol === 'http:' && (import.meta.env.DEV || u.hostname === 'localhost' || u.hostname === '127.0.0.1');
  } catch {
    return false;
  }
}

const UploadUrlSchema = z.object({
  documentId: z.string().min(1),
  upload: z.object({ url: z.string().refine(isAllowedUploadUrl), fields: z.record(z.string(), z.string()) }),
});
const CompleteSchema = z.object({ id: z.string().min(1), type: z.string(), status: z.string() });
const DocumentsSchema = z.array(z.object({ id: z.string().min(1), type: z.string(), status: z.string(), rejectReason: z.string().nullish() }));
const SubmitSchema = z.object({ status: z.enum(['pending_review', 'approved']) });

export type StartResult = z.infer<typeof StartSchema>;
export type ResendResult = z.infer<typeof ResendSchema>;
export type UploadTarget = z.infer<typeof UploadUrlSchema>;
export type CompleteResult = z.infer<typeof CompleteSchema>;
export type ServerDocument = z.infer<typeof DocumentsSchema>[number];
export type SubmitResult = z.infer<typeof SubmitSchema>['status'];

/** A response that does not match the agreed shape is an error state, never silently accepted. */
export class UnexpectedResponse extends Error {}
function parse<S extends z.ZodType>(schema: S, value: unknown): z.infer<S> {
  const r = schema.safeParse(value);
  if (!r.success) throw new UnexpectedResponse('unexpected response');
  return r.data;
}

const bearer = (token: string) => ({ headers: { authorization: `Bearer ${token}` } });

export const startRegistration = async (body: object) => parse(StartSchema, await apiClient.request('POST', REG_PATHS.start, body));
export const resendRegistrationOtp = async (token: string) =>
  parse(ResendSchema, await apiClient.request('POST', REG_PATHS.resendOtp, {}, bearer(token)));
export const verifyRegistrationOtp = async (token: string, code: string) => {
  parse(VerifySchema, await apiClient.request('POST', REG_PATHS.verifyOtp, { code }, bearer(token)));
};
export const requestUploadUrl = async (token: string, body: { type: string; fileName: string; size: number; mime: string }) =>
  parse(UploadUrlSchema, await apiClient.request('POST', REG_PATHS.uploadUrl, body, bearer(token)));
export const completeDocument = async (token: string, id: string) =>
  parse(CompleteSchema, await apiClient.request('POST', `${REG_PATHS.documents}/${encodeURIComponent(id)}/complete`, {}, bearer(token)));
export const listDocuments = async (token: string, signal?: AbortSignal) =>
  parse(DocumentsSchema, await apiClient.request('GET', REG_PATHS.documents, undefined, { ...bearer(token), signal }));
export const deleteDocument = async (token: string, id: string) => {
  await apiClient.request('DELETE', `${REG_PATHS.documents}/${encodeURIComponent(id)}`, undefined, bearer(token));
};
export const submitRegistration = async (token: string) =>
  parse(SubmitSchema, await apiClient.request('POST', REG_PATHS.submit, {}, bearer(token))).status;

// ---- error helpers ----------------------------------------------------------------------------

/** 401 on a registration-token route: the token is expired or invalid. */
export const isSessionExpired = (e: unknown): boolean => e instanceof ApiError && e.status === 401;

const SERVER_MESSAGES: Record<string, string> = {
  DOCUMENT_CONTENT_INVALID: 'محتوای فایل با فرمت اعلام‌شده مطابقت ندارد؛ لطفاً فایل دیگری انتخاب کنید',
  DOCUMENT_TOO_LARGE: 'حجم فایل بیش از حد مجاز است؛ لطفاً فایل کوچک‌تری انتخاب کنید',
  DOCUMENT_TYPE_NOT_ALLOWED: 'این نوع مدرک برای نقش شما مجاز نیست',
  MOBILE_NOT_VERIFIED: 'شمارهٔ موبایل هنوز تأیید نشده است',
};

/** Persian text for any thrown value; offline and unexpected responses get their own neutral messages. */
export function describeError(e: unknown): string {
  if (e instanceof UnexpectedResponse) return MSG_UNEXPECTED;
  if (e instanceof UploadError) return e.message;
  if (e instanceof ApiError) {
    if (e.status === 0) return MSG_OFFLINE;
    return SERVER_MESSAGES[e.code] ?? messageOf(e);
  }
  return messageOf(e);
}

/** Field names a 400 VALIDATION_FAILED names in `details.fields` (strings or { field } objects). */
export function validationFields(e: unknown): string[] {
  if (!(e instanceof ApiError) || e.code !== 'VALIDATION_FAILED') return [];
  const fields = (e.details as { fields?: unknown } | undefined)?.fields;
  if (!Array.isArray(fields)) return [];
  return fields
    .map((f) => (typeof f === 'string' ? f : f && typeof f === 'object' ? ((f as { field?: unknown; path?: unknown; name?: unknown }).field ?? (f as { path?: unknown }).path ?? (f as { name?: unknown }).name) : undefined))
    .filter((f): f is string => typeof f === 'string' && f.length > 0);
}

/** details.missing of a 409 DOCUMENTS_MISSING. */
export function missingDocuments(e: unknown): string[] {
  if (!(e instanceof ApiError) || e.code !== 'DOCUMENTS_MISSING') return [];
  const m = (e.details as { missing?: unknown } | undefined)?.missing;
  return Array.isArray(m) ? m.filter((x): x is string => typeof x === 'string') : [];
}
