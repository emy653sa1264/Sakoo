import { z } from 'zod';
import { EMPTY_COMMON, ROLES } from './model';

/**
 * Registration draft in sessionStorage under ONE key. It never contains the password, its confirmation, an OTP code or
 * document bytes; the registration token is the only credential (it is required to resume the document/OTP steps).
 */
export const DRAFT_KEY = 'sakko.registration.draft.v1';

const str = z.string().max(200);
const DraftSchema = z.object({
  v: z.literal(1),
  step: z.number().int().min(0).max(5),
  role: z.enum(ROLES).nullable(),
  common: z.object({
    firstName: str, lastName: str, nationalId: str, birthDate: str,
    gender: z.enum(['', 'male', 'female']),
    mobile: str, provinceId: str, cityId: str, sportId: str,
  }),
  roleFields: z.record(z.string(), str),
  token: z.string().min(1).max(4096).nullable(),
  tokenExpiresAt: z.number().nullable(),
  otpVerified: z.boolean(),
});
export type Draft = z.infer<typeof DraftSchema>;

export const emptyDraft = (): Draft => ({
  v: 1, step: 0, role: null, common: { ...EMPTY_COMMON }, roleFields: {}, token: null, tokenExpiresAt: null, otpVerified: false,
});

/** Returns a usable draft or null (missing, malformed, expired token, or a step that needs a token it does not have). */
export function loadDraft(now: number = Date.now()): Draft | null {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const r = DraftSchema.safeParse(JSON.parse(raw));
    if (!r.success) return null;
    const d = r.data;
    if (d.token && (d.tokenExpiresAt === null || d.tokenExpiresAt <= now)) return null;
    if (d.step >= 3 && !d.token) return null;
    if (d.step >= 1 && !d.role) return null;
    return d;
  } catch {
    return null;
  }
}

export function saveDraft(d: Draft): void {
  try {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(d));
  } catch {
    // storage unavailable (private mode / quota): the flow still works, it just cannot be resumed
  }
}

export function clearDraft(): void {
  try {
    sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    // ignore
  }
}
