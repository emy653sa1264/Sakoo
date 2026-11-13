import { afterEach, describe, expect, it } from 'vitest';
import { toJalali } from '@sakko/web-common';
import { DRAFT_KEY, clearDraft, emptyDraft, loadDraft, saveDraft } from './draft';
import {
  DOC_LABELS, ROLE_DOCS, ROLE_INFO, ROLES, defaultLimit, passwordStrength, todayIso, validateBirthDate, validateCommon, validateFile, EMPTY_COMMON,
} from './model';
import { ROLE_SPECS } from './roles';
import { buildRoleFields, validateSpec } from './roles/shared';
import { filterByName, normalizeSearch } from './useGeo';

afterEach(() => sessionStorage.clear());

const TODAY = '2026-11-13';
const jal = (iso: string) => toJalali(new Date(`${iso}T12:00:00Z`)).replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0));

describe('roles', () => {
  it('has the five roles with the v1.1 titles, descriptions and SLA', () => {
    expect(ROLES).toEqual(['student', 'trainer', 'club_manager', 'organization', 'referee']);
    expect(ROLES.map((r) => ROLE_INFO[r].title)).toEqual(['هنرجو', 'مربی', 'مدیر باشگاه', 'شخص حقوقی', 'داور']);
    expect(ROLES.map((r) => ROLE_INFO[r].sla)).toEqual(['فوری', '۳ روز کاری', '۵ روز کاری', '۵ روز کاری', '۳ روز کاری']);
  });
  it('document checklist per role is exactly the v1.1 table', () => {
    expect(ROLE_DOCS.student).toEqual({ required: ['profile_photo'], optional: [] });
    expect(ROLE_DOCS.trainer).toEqual({ required: ['profile_photo', 'national_card', 'coaching_certificate'], optional: ['education_certificate'] });
    expect(ROLE_DOCS.club_manager.required).toEqual(['profile_photo', 'national_card', 'club_license', 'club_stamp']);
    expect(ROLE_DOCS.organization.required).toEqual(['national_card', 'establishment_notice', 'representative_letter']);
    expect(ROLE_DOCS.referee.required).toEqual(['profile_photo', 'national_card', 'referee_certificate']);
    expect(DOC_LABELS.club_stamp).toBe('تصویر مهر باشگاه');
  });
  it('role field specs are exactly the v1.1 5-3 fields', () => {
    const names = (r: (typeof ROLES)[number]) => ROLE_SPECS[r].fields.map((f) => `${f.name}${f.required ? '' : '?'}`);
    expect(names('student')).toEqual(['clubName?']);
    expect(names('trainer')).toEqual(['level', 'yearsOfExperience', 'clubName?']);
    expect(names('club_manager')).toEqual(['clubName', 'licenseNumber', 'licenseIssuedAt', 'licenseExpiresAt']);
    expect(names('organization')).toEqual(['legalName', 'nationalEntityId', 'registrationNumber', 'representativeName', 'representativeTitle']);
    expect(names('referee')).toEqual(['level', 'yearsOfExperience', 'refereeCertificateNumber']);
  });
});

describe('role field validation', () => {
  it('requires the required fields and accepts a student with none', () => {
    expect(validateSpec(ROLE_SPECS.student, {})).toEqual({});
    expect(Object.keys(validateSpec(ROLE_SPECS.trainer, {}))).toEqual(['level', 'yearsOfExperience']);
    expect(Object.keys(validateSpec(ROLE_SPECS.organization, {}))).toHaveLength(5);
  });
  it('years must be an integer 0..70 (Persian digits normalised)', () => {
    const v = (y: string) => validateSpec(ROLE_SPECS.referee, { level: 'x', yearsOfExperience: y, refereeCertificateNumber: '1' });
    expect(v('۱۲')).toEqual({});
    expect(v('0')).toEqual({});
    expect(v('71').yearsOfExperience).toBeTruthy();
    expect(v('-1').yearsOfExperience).toBeTruthy();
    expect(v('2.5').yearsOfExperience).toBeTruthy();
  });
  it('national entity id is 11 digits', () => {
    const base = { legalName: 'a', registrationNumber: '1', representativeName: 'b', representativeTitle: 'c' };
    expect(validateSpec(ROLE_SPECS.organization, { ...base, nationalEntityId: '10101010101' })).toEqual({});
    expect(validateSpec(ROLE_SPECS.organization, { ...base, nationalEntityId: '1010' }).nationalEntityId).toBeTruthy();
  });
  it('licence: expiry must be in the future, issue not in the future, expiry after issue', () => {
    const base = { clubName: 'x', licenseNumber: '1' };
    const v = (issued: string, expires: string) => validateSpec(ROLE_SPECS.club_manager, { ...base, licenseIssuedAt: issued, licenseExpiresAt: expires }, TODAY);
    expect(v('1400/01/01', '1499/12/29')).toEqual({});
    expect(v('1400/01/01', jal('2026-11-13')).licenseExpiresAt).toMatch(/آینده/); // today is not the future
    expect(v('1400/01/01', '1404/01/01').licenseExpiresAt).toMatch(/آینده/);
    expect(v(jal('2026-11-14'), '1499/12/29').licenseIssuedAt).toBeTruthy();
    expect(v('1404/12/30', '1499/12/29').licenseIssuedAt).toBeTruthy(); // impossible date (1404 is not leap)
  });
  it('buildRoleFields: numbers, ISO dates, optional empties omitted', () => {
    expect(buildRoleFields(ROLE_SPECS.trainer, { level: ' درجه ۲ ', yearsOfExperience: '۵', clubName: '  ' })).toEqual({ level: 'درجه ۲', yearsOfExperience: 5 });
    expect(buildRoleFields(ROLE_SPECS.club_manager, { clubName: 'c', licenseNumber: '1', licenseIssuedAt: '1404/01/01', licenseExpiresAt: '1403/12/30' })).toEqual({
      clubName: 'c', licenseNumber: '1', licenseIssuedAt: '2025-03-21', licenseExpiresAt: '2025-03-20',
    });
  });
});

describe('common validation', () => {
  const ok = { ...EMPTY_COMMON, firstName: 'علی', lastName: 'رضایی', nationalId: '0499370899', birthDate: '1380/05/10', gender: 'male' as const, mobile: '09123456789', provinceId: 'p', cityId: 'c', sportId: 's' };
  it('accepts a complete valid set', () => expect(validateCommon(ok, 'Passw0rd1', 'Passw0rd1', TODAY)).toEqual({}));
  it('checks checksum, mobile, password rules and confirmation', () => {
    const e = validateCommon({ ...ok, nationalId: '1234567890', mobile: '0812' }, 'short', 'other', TODAY);
    expect(Object.keys(e)).toEqual(['nationalId', 'mobile', 'password', 'passwordConfirm']);
    expect(validateCommon(ok, 'onlyletters', 'onlyletters', TODAY).password).toBeTruthy();
    expect(validateCommon(ok, '12345678', '12345678', TODAY).password).toBeTruthy();
  });
  it('city needs a province first', () => {
    expect(validateCommon({ ...ok, provinceId: '', cityId: '' }, 'Passw0rd1', 'Passw0rd1', TODAY).cityId).toMatch(/ابتدا استان/);
  });
  it('age bounds: 5 years ok, 4y364d rejected; 100 years ok, 100y1d rejected', () => {
    const shift = (iso: string, y: number, d = 0) => {
      const dt = new Date(`${iso}T12:00:00Z`);
      dt.setUTCFullYear(dt.getUTCFullYear() + y);
      dt.setUTCDate(dt.getUTCDate() + d);
      return dt.toISOString().slice(0, 10);
    };
    expect(shift(TODAY, -5)).toBe('2021-11-13'); // the helper itself is pinned to literals
    expect(validateBirthDate(jal('2021-11-13'), TODAY).iso).toBe('2021-11-13');
    expect(validateBirthDate(jal(shift(TODAY, -5, 1)), TODAY).error).toMatch(/حداقل ۵/);
    expect(validateBirthDate(jal('1926-11-13'), TODAY).iso).toBe('1926-11-13');
    expect(validateBirthDate(jal(shift(TODAY, -100, -1)), TODAY).error).toMatch(/۱۰۰/);
  });
  it('birth date converts Jalali to Gregorian incl. the leap day, and rejects impossible dates', () => {
    expect(validateBirthDate('۱۳۸۰/۰۱/۰۱', TODAY).iso).toBe('2001-03-21');
    expect(validateBirthDate('1382/12/10', TODAY).iso).toBe('2004-02-29'); // Gregorian leap day
    expect(validateBirthDate('1375/12/30', TODAY).iso).toBe('1997-03-20'); // Esfand 30 of a leap year
    expect(validateBirthDate('1380/12/30', TODAY).error).toBeTruthy(); // 1380 is not leap
    expect(validateBirthDate('1380/13/01', TODAY).error).toBeTruthy();
    expect(validateBirthDate('', TODAY).error).toBeTruthy();
  });
  it('todayIso uses the fixed Tehran offset', () => {
    expect(todayIso(Date.UTC(2026, 10, 13, 20, 29))).toBe('2026-11-13');
    expect(todayIso(Date.UTC(2026, 10, 13, 20, 30))).toBe('2026-11-14');
  });
  it('password strength hint', () => {
    expect(passwordStrength('').level).toBe(0);
    expect(passwordStrength('abc').label).toBe('ضعیف');
    expect(passwordStrength('abcdefg1').label).toBe('متوسط');
    expect(passwordStrength('Abcdefghij1!x').label).toBe('قوی');
  });
});

describe('document file validation (local)', () => {
  it('photo: JPG/PNG up to 2 MB; others JPG/PNG/PDF up to 5 MB by default', () => {
    const photo = defaultLimit('profile_photo');
    expect(validateFile({ size: 2 * 1024 * 1024, type: 'image/png' }, photo)).toBeNull();
    expect(validateFile({ size: 2 * 1024 * 1024 + 1, type: 'image/png' }, photo)).toMatch(/حجم.*۲/);
    expect(validateFile({ size: 10, type: 'application/pdf' }, photo)).toMatch(/فرمت.*JPG، PNG/);
    expect(validateFile({ size: 5 * 1024 * 1024, type: 'application/pdf' }, defaultLimit('national_card'))).toBeNull();
    expect(validateFile({ size: 0, type: 'image/png' }, photo)).toMatch(/خالی/);
  });
});

describe('city search normalisation', () => {
  const cities = [{ id: '1', name: 'كرمانشاه' }, { id: '2', name: 'می‌بد' }, { id: '3', name: 'يزد' }, { id: '4', name: 'شیراز' }];
  it('treats Arabic yeh/kaf and ZWNJ as their Persian forms', () => {
    expect(normalizeSearch('كي‌ك')).toBe('کیک');
    expect(filterByName(cities, 'کرمانشاه').map((c) => c.id)).toEqual(['1']);
    expect(filterByName(cities, 'ميبد').map((c) => c.id)).toEqual(['2']);
    expect(filterByName(cities, 'یزد').map((c) => c.id)).toEqual(['3']);
    expect(filterByName(cities, '  ').length).toBe(4);
    expect(filterByName(cities, 'zzz')).toEqual([]);
  });
});

describe('draft storage', () => {
  it('round-trips, never stores secrets, and respects token expiry', () => {
    const d = { ...emptyDraft(), step: 3, role: 'trainer' as const, token: 'tok', tokenExpiresAt: Date.now() + 60_000 };
    saveDraft(d);
    expect(loadDraft()).toEqual(d);
    const raw = sessionStorage.getItem(DRAFT_KEY)!;
    expect(raw).not.toMatch(/password|code/i);
    expect(loadDraft(Date.now() + 120_000)).toBeNull();
    clearDraft();
    expect(loadDraft()).toBeNull();
  });
  it('rejects malformed or inconsistent drafts', () => {
    sessionStorage.setItem(DRAFT_KEY, '{not json');
    expect(loadDraft()).toBeNull();
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ ...emptyDraft(), step: 3 })); // documents step without a token
    expect(loadDraft()).toBeNull();
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ ...emptyDraft(), role: 'admin' }));
    expect(loadDraft()).toBeNull();
  });
});
