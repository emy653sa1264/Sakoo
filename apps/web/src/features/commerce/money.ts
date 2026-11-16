import { normalizeSheba } from '@seko/shared';
import { faNum, parseFaNumber } from '@/lib/format';

/**
 * Whole Toman from user text. Accepts Persian/Arabic/Latin digits and the separators `٬ , space`.
 * Returns null for empty, decimals, signs or any other character.
 */
export function parseToman(input: string): number | null {
  const n = parseFaNumber(input);
  return Number.isSafeInteger(n) ? n : null;
}

/** `1250000` → `۱٬۲۵۰٬۰۰۰` (no unit). */
export function groupDigits(n: number): string {
  return faNum(String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '٬'));
}

/** Canonical Sheba text for the field (`IR` + digits, upper-case, no spaces). */
export const formatShebaInput = (s: string) => normalizeSheba(s);
