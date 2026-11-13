import { describe, expect, it } from 'vitest';
import { fromJalali, isJalaliLeapYear, jalaliMonthLength, jalaliToGregorian } from '../src/jalali';
import { toJalali } from '../src/persian';

describe('fromJalali', () => {
  it('converts Nowruz boundaries', () => {
    expect(fromJalali('1404/01/01')).toBe('2025-03-21');
    expect(fromJalali('1403/01/01')).toBe('2024-03-20');
    expect(fromJalali('1400/01/01')).toBe('2021-03-21');
    expect(fromJalali('1403/12/29')).toBe('2025-03-19');
  });
  it('accepts Esfand 30 only in leap years', () => {
    expect(fromJalali('1403/12/30')).toBe('2025-03-20'); // leap: day before Nowruz 1404
    expect(fromJalali('1399/12/30')).toBe('2021-03-20');
    expect(fromJalali('1404/12/30')).toBeNull();
    expect(fromJalali('1402/12/30')).toBeNull();
  });
  it('handles the Gregorian leap day', () => {
    expect(fromJalali('1402/12/10')).toBe('2024-02-29');
  });
  it('normalises Persian/Arabic digits and separators', () => {
    expect(fromJalali('۱۴۰۴/۰۱/۰۱')).toBe('2025-03-21');
    expect(fromJalali('١٤٠٤-١-١')).toBe('2025-03-21');
    expect(fromJalali(' 1404.1.1 ')).toBe('2025-03-21');
  });
  it.each(['', 'abc', '1404/13/01', '1404/00/01', '1404/01/00', '1404/01/32', '1404/07/31', '1404/06/32', '1404/01', '14040101', '1404/01/01/01', '0/1/1', '99999/1/1', '1404/1.5/1'])(
    'rejects impossible/malformed %j',
    (v) => expect(fromJalali(v)).toBeNull(),
  );
  it('month lengths and leap years', () => {
    expect(jalaliMonthLength(1404, 6)).toBe(31);
    expect(jalaliMonthLength(1404, 7)).toBe(30);
    expect(jalaliMonthLength(1404, 12)).toBe(29);
    expect(jalaliMonthLength(1403, 12)).toBe(30);
    expect(isJalaliLeapYear(1403)).toBe(true);
    expect(isJalaliLeapYear(1404)).toBe(false);
  });
  it('agrees with Intl-based toJalali for every day of 1395..1410', () => {
    const start = Date.UTC(2016, 2, 19);
    const end = Date.UTC(2032, 2, 25);
    for (let t = start; t < end; t += 86_400_000) {
      const d = new Date(t + 12 * 3_600_000);
      const [y, m, day] = toJalali(d).split('/').map((x) => Number(x.replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0))));
      const iso = jalaliToGregorian(y, m, day);
      expect(iso).toBe(d.toISOString().slice(0, 10));
    }
  });
});
