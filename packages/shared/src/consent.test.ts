import { describe, expect, it } from 'vitest';
import { birthDateSchema, isMinor } from './consent';
import { guardianIssue } from './registration';
import { formatJalali, fromJalali, parseJalali, toJalali } from './jalali';

describe('jalali', () => {
  it('round-trips every day of 150 years', () => {
    for (let t = Date.UTC(1921, 2, 21); t < Date.UTC(2071, 2, 21); t += 86_400_000) {
      const iso = new Date(t).toISOString().slice(0, 10);
      expect(fromJalali(toJalali(iso))).toBe(iso);
    }
  }, 60_000);

  it('reads typed dates in any digits and refuses days that do not exist', () => {
    expect(parseJalali('۱۴۰۵/۱/۱')).toBe('2026-03-21');
    expect(parseJalali('1403-12-30')).toBe('2025-03-20');
    expect(parseJalali('1404/12/30')).toBeNull();
    expect(parseJalali('1404/7/31')).toBeNull();
    expect(parseJalali('2013-06-28')).toBeNull();
    expect(parseJalali('')).toBeNull();
    expect(formatJalali('2026-03-21')).toBe('1405/01/01');
  });
});

describe('age', () => {
  it('becomes an adult on the 18th birthday', () => {
    expect(isMinor('2008-12-23', '2026-12-22')).toBe(true);
    expect(isMinor('2008-12-23', '2026-12-23')).toBe(false);
  });
  it('accepts plausible birth dates only', () => {
    for (const bad of ['2099-01-01', '1900-01-01', 'x', '2010-02-30']) expect(birthDateSchema.safeParse(bad).success).toBe(false);
    expect(birthDateSchema.safeParse('2012-05-01').success).toBe(true);
  });
  it('asks a minor, and only a minor, for a parent number and consent', () => {
    expect(guardianIssue({ birthDate: '1990-01-01' })).toBeNull();
    const child = { birthDate: `${new Date().getFullYear() - 10}-01-01` };
    expect(guardianIssue(child)?.field).toBe('guardianMobile');
    expect(guardianIssue({ ...child, guardianMobile: '09120000001', guardianConsent: true }, '09120000001')?.field).toBe('guardianMobile');
    expect(guardianIssue({ ...child, guardianMobile: '09120000001' })?.field).toBe('guardianConsent');
    expect(guardianIssue({ ...child, guardianMobile: '09120000001', guardianConsent: true })).toBeNull();
  });
});
