import { DOCUMENT_TYPES, type DocumentType } from '../settings/setting-schemas';
import type { Role } from '../users/account-status';

export { DOCUMENT_TYPES };
export type { DocumentType };

/** docs/v1.1/10 section 5-3. Staff roles have no documents. */
const REQUIRED: Partial<Record<Role, readonly DocumentType[]>> = {
  student: ['profile_photo'],
  trainer: ['profile_photo', 'national_card', 'coaching_certificate'],
  club_manager: ['profile_photo', 'national_card', 'club_license', 'club_stamp'],
  organization: ['national_card', 'establishment_notice', 'representative_letter'],
  referee: ['profile_photo', 'national_card', 'referee_certificate'],
};
const OPTIONAL: Partial<Record<Role, readonly DocumentType[]>> = {
  trainer: ['education_certificate'],
};

export const requiredDocuments = (role: Role): DocumentType[] => [...(REQUIRED[role] ?? [])];
export const optionalDocuments = (role: Role): DocumentType[] => [...(OPTIONAL[role] ?? [])];
export const allowedDocuments = (role: Role): DocumentType[] => [...requiredDocuments(role), ...optionalDocuments(role)];

const EXT_BY_MIME: Record<string, 'jpg' | 'png' | 'pdf'> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'application/pdf': 'pdf' };

/** Object-key extension for an allow-listed mime, else null (own-property lookup: `constructor` etc. are not mimes). */
export function extForMime(mime: string): 'jpg' | 'png' | 'pdf' | null {
  return Object.prototype.hasOwnProperty.call(EXT_BY_MIME, mime) ? EXT_BY_MIME[mime] : null;
}

const MAX_NAME_CODE_POINTS = 120;

/**
 * Display-only copy of the client's file name: last path segment, no control / format (bidi, zero-width) / line
 * characters, no lone surrogates, at most 120 code points. It is NEVER used to build an object key.
 */
export function sanitizeFileName(raw: string): string {
  const wellFormed = (raw as string & { toWellFormed(): string }).toWellFormed();
  const last = wellFormed.split(/[\\/]/).pop() ?? '';
  const cleaned = last
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}�]/gu, '')
    .replace(/[<>:"|?*]/g, '_')
    .trim();
  const cut = [...cleaned].slice(0, MAX_NAME_CODE_POINTS).join('');
  return cut === '' || /^\.+$/.test(cut) ? 'file' : cut;
}
