import { z } from 'zod';

/**
 * Post-login redirect target. Only same-origin relative paths: a single leading "/", no "//" anywhere,
 * no backslashes, no control characters, no scheme, no (double-)encoded slash or backslash.
 */
export function safeNext(next: string | null | undefined, fallback = '/'): string {
  if (typeof next !== 'string' || next === '') return fallback;
  if (!next.startsWith('/') || next.includes('//')) return fallback;
  if (/[\\\u0000-\u001f\u007f]/.test(next)) return fallback;
  if (/%(25)*(2f|5c)/i.test(next)) return fallback; // (double-)encoded slash/backslash can be decoded into // later
  try {
    const u = new URL(next, 'http://same.invalid');
    if (u.origin !== 'http://same.invalid' || u.pathname.startsWith('//')) return fallback;
  } catch {
    return fallback;
  }
  return next;
}

/** Tokens live in HttpOnly cookies only. Unknown roles/statuses parse fine and are treated by the apps. */
export const AuthUserSchema = z.object({
  id: z.string().min(1),
  role: z.string().min(1),
  status: z.string().min(1),
  // Staff accounts may have no names: a missing name parses to '' and the UI falls back to a role label.
  firstName: z.string().optional().transform((v) => v ?? ''),
  lastName: z.string().optional().transform((v) => v ?? ''),
  /** Staff-written reason; the server sends it only for rejected/suspended/blocked. */
  statusReason: z.string().optional(),
});
export type AuthUser = z.infer<typeof AuthUserSchema>;
/** GET /api/auth/me answers a BARE user; POST /api/auth/login answers { user }. No cross-tolerance. */
export const MeSchema = AuthUserSchema;
export const LoginSchema = z.object({ user: AuthUserSchema });

export const ROLE_LABELS: Record<string, string> = {
  student: 'هنرجو',
  trainer: 'مربی',
  club_manager: 'مدیر باشگاه',
  organization: 'شخص حقوقی',
  referee: 'داور',
  super_admin: 'مدیر کل',
  users_admin: 'مدیر کاربران',
  finance_admin: 'مدیر مالی',
  shop_admin: 'مدیر فروشگاه',
  clubs_admin: 'مدیر باشگاه‌ها',
  judging_admin: 'مدیر داوری',
  content_admin: 'مدیر محتوا',
  support: 'پشتیبانی',
};
const roleLabel = (role: string) => ROLE_LABELS[role] ?? role;
type Named = { role: string; firstName?: string; lastName?: string };

/** Full name for headings; a user without names shows the role label. */
export function userDisplayName(u: Named): string {
  const full = `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim();
  return full || roleLabel(u.role);
}
/** First name for compact UI (menu); falls back to the role label. */
export function userShortName(u: Named): string {
  return (u.firstName ?? '').trim() || roleLabel(u.role);
}
