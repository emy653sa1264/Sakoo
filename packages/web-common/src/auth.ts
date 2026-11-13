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
  firstName: z.string(),
  lastName: z.string(),
});
export type AuthUser = z.infer<typeof AuthUserSchema>;
/** GET /api/auth/me answers a BARE user; POST /api/auth/login answers { user }. No cross-tolerance. */
export const MeSchema = AuthUserSchema;
export const LoginSchema = z.object({ user: AuthUserSchema });
