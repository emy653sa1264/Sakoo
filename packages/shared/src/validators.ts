import { z } from 'zod';
import { normalizeMobile, toAsciiDigits } from './normalize';

export function isValidIranNationalId(input: string): boolean {
  const s = toAsciiDigits(input).trim();
  if (!/^\d{10}$/.test(s) || /^(\d)\1{9}$/.test(s)) return false;
  const d = s.split('').map(Number);
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += d[i] * (10 - i);
  const r = sum % 11;
  return r < 2 ? d[9] === r : d[9] === 11 - r;
}

export const mobileSchema = z
  .string()
  .transform((v, ctx) => {
    const m = normalizeMobile(v);
    if (!m) {
      ctx.addIssue({ code: 'custom', message: 'شماره موبایل باید ۱۱ رقم باشد و با ۰۹ شروع شود.' });
      return z.NEVER;
    }
    return m;
  });

export const nationalIdSchema = z
  .string()
  .transform((v) => toAsciiDigits(v).trim())
  .refine(isValidIranNationalId, { message: 'کد ملی معتبر نیست.' });

export const digitsSchema = (len: number) =>
  z.string().transform((v) => toAsciiDigits(v).trim()).refine((v) => new RegExp(`^[0-9]{${len}}$`).test(v), {
    message: `باید ${len} رقم باشد.`,
  });

export const passwordSchema = z.string().min(8, 'رمز عبور حداقل ۸ کاراکتر است.').max(128);
