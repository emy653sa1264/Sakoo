import { describe, expect, it } from 'vitest';
import { formatToman, normalizeDigits, toJalali, toPersianDigits } from './persian';
import vectors from '../../../../packages/vectors/persian-input.json';

describe('toPersianDigits', () => {
  it('converts latin digits', () => expect(toPersianDigits('1234')).toBe('۱۲۳۴'));
  it('leaves other text and existing persian digits', () =>
    expect(toPersianDigits('order #12 ۳۴')).toBe('order #۱۲ ۳۴'));
  it('leaves arabic-indic digits untouched', () => expect(toPersianDigits('٣')).toBe('٣'));
});

describe('formatToman', () => {
  it('formats with separators', () => expect(formatToman(100000)).toBe('۱۰۰٬۰۰۰ تومان'));
  it('formats zero', () => expect(formatToman(0)).toBe('۰ تومان'));
  it('formats negative', () => expect(formatToman(-1500)).toBe('-۱٬۵۰۰ تومان'));
  it('normalises -0 to zero', () => expect(formatToman(-0)).toBe('۰ تومان'));
  it('formats the largest safe integer', () =>
    expect(formatToman(9007199254740991)).toBe('۹٬۰۰۷٬۱۹۹٬۲۵۴٬۷۴۰٬۹۹۱ تومان'));
  it.each([1.5, NaN, Infinity, -Infinity, 9007199254740992, -9007199254740992, 1e21])(
    'throws RangeError for %s',
    (v) => expect(() => formatToman(v)).toThrow(RangeError),
  );
});

describe('toJalali', () => {
  it('converts Nowruz 1404', () =>
    expect(toJalali(new Date('2025-03-21T12:00:00Z'))).toBe('۱۴۰۴/۰۱/۰۱'));
  it('uses Asia/Tehran, not host zone (20:30Z on 20 Mar is already 21 Mar in Tehran)', () =>
    expect(toJalali(new Date('2025-03-20T20:30:00Z'))).toBe('۱۴۰۴/۰۱/۰۱'));
  it('just before Tehran midnight is still the previous day', () =>
    expect(toJalali(new Date('2025-03-20T20:29:00Z'))).toBe('۱۴۰۳/۱۲/۳۰'));
  it('Esfand 30 of a leap year', () =>
    expect(toJalali(new Date('2025-03-20T12:00:00Z'))).toBe('۱۴۰۳/۱۲/۳۰'));
  it('fixed +03:30 offset, even for a pre-2022 summer instant (shared vector with Dart)', () =>
    expect(toJalali(new Date('2021-06-01T19:45:00Z'))).toBe('۱۴۰۰/۰۳/۱۱'));
});

type Rep = { unit: string; times: number };
type DigitVec = { input?: string; expected?: string; repeat?: Rep; expectedRepeat?: Rep };
const expand = (r: Rep) => r.unit.repeat(r.times);

describe('normalizeDigits', () => {
  it.each((vectors as DigitVec[]).map((v, i) => [i, v] as const))('shared vector #%i', (_i, v) => {
    const input = v.repeat ? expand(v.repeat) : (v.input as string);
    const expected = v.expectedRepeat ? expand(v.expectedRepeat) : (v.expected as string);
    expect(normalizeDigits(input)).toBe(expected);
  });
});
