import { normalizeDigits } from '../common/input-rules';

/** The roles a person may register as. Staff roles are never self-registered. */
export const REGISTRATION_ROLES = ['student', 'trainer', 'club_manager', 'organization', 'referee'] as const;
export type RegistrationRole = (typeof REGISTRATION_ROLES)[number];

/** Today's date in Tehran (fixed +03:30, no DST). */
export function tehranToday(now: number = Date.now()): string {
  return new Date(now + (3 * 60 + 30) * 60_000).toISOString().slice(0, 10);
}

const shiftYears = (iso: string, years: number) => `${String(Number(iso.slice(0, 4)) + years).padStart(4, '0')}${iso.slice(4)}`;

/** Real calendar date in YYYY-MM-DD (Persian digits accepted) as a UTC-midnight Date, else null. */
export function parseIsoDate(text: unknown): Date | null {
  if (typeof text !== 'string' || text.length > 40) return null;
  const s = normalizeDigits(text.trim());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? null : d;
}

/** Birth date: a real date, age between 5 and 100 years (inclusive) relative to `today`. */
export function parseBirthDate(text: unknown, today: string): Date | null {
  const d = parseIsoDate(text);
  if (!d) return null;
  const iso = d.toISOString().slice(0, 10);
  return iso <= shiftYears(today, -5) && iso >= shiftYears(today, -100) ? d : null;
}

type Kind = 'text' | 'int' | 'date' | 'entity';
interface Spec {
  name: string;
  kind: Kind;
  required: boolean;
}
const TEXT_MAX = 100;
const text = (name: string, required = true): Spec => ({ name, kind: 'text', required });

/** docs/v1.1/10 section 5-3; field names match the web wizard's role forms. */
const SPECS: Record<RegistrationRole, Spec[]> = {
  student: [text('clubName', false)],
  trainer: [text('level'), { name: 'yearsOfExperience', kind: 'int', required: true }, text('clubName', false)],
  club_manager: [
    text('clubName'),
    text('licenseNumber'),
    { name: 'licenseIssuedAt', kind: 'date', required: true },
    { name: 'licenseExpiresAt', kind: 'date', required: true },
  ],
  organization: [
    text('legalName'),
    { name: 'nationalEntityId', kind: 'entity', required: true },
    text('registrationNumber'),
    text('representativeName'),
    text('representativeTitle'),
  ],
  referee: [text('level'), { name: 'yearsOfExperience', kind: 'int', required: true }, text('refereeCertificateNumber')],
};

const path = (n: string) => `roleFields.${n}`;
const empty = (v: unknown) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

/**
 * Validates and normalises the per-role fields. `fields` names the offending ones as `roleFields.<name>`.
 * Unknown keys are refused (nothing client-supplied reaches the profile unreviewed). Dates come back as Date.
 */
export function validateRoleFields(
  role: RegistrationRole,
  raw: unknown,
  today: string,
): { clean: Record<string, string | number | Date>; fields: string[] } {
  const spec = SPECS[role];
  const input = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const clean: Record<string, string | number | Date> = {};
  const fields: string[] = [];

  for (const f of spec) {
    const v = Object.prototype.hasOwnProperty.call(input, f.name) ? input[f.name] : undefined;
    if (empty(v)) {
      if (f.required) fields.push(path(f.name));
      continue;
    }
    if (f.kind === 'text') {
      const t = typeof v === 'string' ? v.trim() : '';
      if (!t || t.length > TEXT_MAX || /\p{Cc}/u.test(t)) fields.push(path(f.name));
      else clean[f.name] = t;
    } else if (f.kind === 'int') {
      const s = typeof v === 'number' ? String(v) : typeof v === 'string' ? normalizeDigits(v.trim()) : '';
      if (/^\d{1,2}$/.test(s) && Number(s) <= 70) clean[f.name] = Number(s);
      else fields.push(path(f.name));
    } else if (f.kind === 'entity') {
      const s = typeof v === 'string' ? normalizeDigits(v.trim()) : '';
      if (/^\d{11}$/.test(s)) clean[f.name] = s;
      else fields.push(path(f.name));
    } else {
      const d = parseIsoDate(v);
      if (d) clean[f.name] = d;
      else fields.push(path(f.name));
    }
  }

  for (const k of Object.keys(input)) {
    if (!spec.some((f) => f.name === k)) fields.push(path(k.slice(0, 40)));
  }

  if (role === 'club_manager' && fields.length === 0) {
    const issued = (clean.licenseIssuedAt as Date).toISOString().slice(0, 10);
    const expires = (clean.licenseExpiresAt as Date).toISOString().slice(0, 10);
    if (issued > today) fields.push(path('licenseIssuedAt'));
    else if (expires <= today || expires <= issued) fields.push(path('licenseExpiresAt'));
  }
  return { clean: fields.length ? {} : clean, fields };
}
