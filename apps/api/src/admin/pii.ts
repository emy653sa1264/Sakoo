import { normalizeDigits } from '../common/input-rules';

/** 0912***4567 for a valid-format mobile; '***' for anything else (never echoes malformed input). */
export function maskMobile(mobile: string): string {
  const s = normalizeDigits(mobile);
  return /^09[0-9]{9}$/.test(s) ? `${s.slice(0, 4)}***${s.slice(7)}` : '***';
}
