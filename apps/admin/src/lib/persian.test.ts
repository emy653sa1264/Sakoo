import { describe, expect, it } from 'vitest';
import { formatToman, toJalali, toPersianDigits } from './persian';

describe('toPersianDigits', () => {
  it('converts latin digits', () => expect(toPersianDigits('1234')).toBe('۱۲۳۴'));
  it('leaves other text and existing persian digits', () =>
    expect(toPersianDigits('order #12 ۳۴')).toBe('order #۱۲ ۳۴'));
  it('leaves arabic-indic digits untouched', () => expect(toPersianDigits('٣')).toBe('٣'));
});

describe('formatToman', () => {
  it('formats with separators', () => expect(formatToman(100000)).toBe('۱۰۰٬۰۰۰ تومان'));
  it('formats zero', () => expect(formatToman(0)).toBe('۰ تومان'));
  it.each([1.5, NaN, Infinity, -Infinity, -0])('throws RangeError for %s', (v) =>
    expect(() => formatToman(v)).toThrow(RangeError),
  );
});

describe('toJalali', () => {
  it('converts Nowruz 1404', () =>
    expect(toJalali(new Date('2025-03-21T12:00:00Z'))).toBe('۱۴۰۴/۰۱/۰۱'));
  it('uses Asia/Tehran, not host zone (20:30Z on 20 Mar is already 21 Mar in Tehran)', () =>
    expect(toJalali(new Date('2025-03-20T20:30:00Z'))).toBe('۱۴۰۴/۰۱/۰۱'));
});
