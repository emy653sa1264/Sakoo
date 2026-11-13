import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { normalizeDigits } from '@sakko/web-common';
import { apiClient } from '@/api/client';

/** Each field is parsed on its own: one malformed value must not discard the others. */
const opt = z.string().nullish().catch(undefined);
export const ContactInfoSchema = z.object({
  address: opt,
  phone: opt,
  mobile: opt,
  email: opt,
  hours: opt,
  instagram: opt,
  telegram: opt,
  youtube: opt,
  aparat: opt,
  inamadUrl: opt,
  registrationNumber: opt,
  introText: opt,
});
export type ContactInfo = z.infer<typeof ContactInfoSchema>;

/** GET /api/settings/public answers the public subset keyed by setting key. */
const PublicSettingsSchema = z.object({ 'contact.info': ContactInfoSchema.optional().catch(undefined) });

/** Footer data. Any failure yields "nothing configured": the footer then renders no contact values (never fake ones). */
export function usePublicContact(): ContactInfo {
  const q = useQuery({
    queryKey: ['settings', 'public'],
    queryFn: async ({ signal }) => PublicSettingsSchema.parse(await apiClient.request('GET', '/api/settings/public', undefined, { signal })),
    staleTime: 5 * 60_000,
  });
  return q.data?.['contact.info'] ?? {};
}

/** Trimmed non-empty string, else null. */
export function filled(v: string | null | undefined): string | null {
  const t = v?.trim();
  return t ? t : null;
}

/** Social/trust links are only rendered for absolute http(s) URLs. */
export function safeUrl(v: string | null | undefined): string | null {
  const t = filled(v);
  if (!t) return null;
  try {
    const u = new URL(t);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch {
    return null;
  }
}

/** tel: href with only digits and a leading plus; null when nothing dialable remains (then render text only). */
export function telHref(v: string | null | undefined): string | null {
  const t = filled(v);
  if (!t) return null;
  const digits = normalizeDigits(t).replace(/[^+\d]/g, '');
  const cleaned = digits.replace(/(?!^)\+/g, '');
  return /\d/.test(cleaned) ? `tel:${cleaned}` : null;
}

/** mailto: href only for a plain address (no spaces, no ?/&/# header injection); null otherwise. */
export function mailHref(v: string | null | undefined): string | null {
  const t = filled(v);
  return t && /^[^\s@?&#,;<>]+@[^\s@?&#,;<>]+\.[^\s@?&#,;<>]+$/.test(t) ? `mailto:${t}` : null;
}
