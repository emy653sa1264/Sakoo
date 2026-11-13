/** Independent TS copy of apps/api/src/common/input-rules.ts; both are proven identical by packages/vectors. */
import { normalizeDigits } from './persian';

/** Raw inputs longer than this can never be valid; reject before any work. */
const MAX_RAW_LENGTH = 40;

export function isValidIranianNationalId(id: string): boolean {
  if (id.length > MAX_RAW_LENGTH) return false;
  const s = normalizeDigits(id);
  if (!/^[0-9]{10}$/.test(s) || /^([0-9])\1{9}$/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(s[i]) * (10 - i);
  const r = sum % 11;
  const check = Number(s[9]);
  return r < 2 ? check === r : check === 11 - r;
}

export function isValidIranMobile(m: string): boolean {
  if (m.length > MAX_RAW_LENGTH) return false;
  return /^09[0-9]{9}$/.test(normalizeDigits(m));
}

export function isStrongPassword(p: string): boolean {
  return p.length >= 8 && p.length <= 128 && /[A-Za-z]/.test(p) && /[0-9]/.test(p);
}

/** First 3 + **** + last 3 for a valid-format ID; '***' for anything else (never echoes malformed input). */
export function maskNationalId(id: string): string {
  const s = normalizeDigits(id);
  return /^[0-9]{10}$/.test(s) ? `${s.slice(0, 3)}****${s.slice(7)}` : '***';
}
