import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { StartRegistrationRequest, VerifyRegistrationOtpRequest } from '../src/registration/dto/registration.dto';
import { REGISTRATION_ROLES, parseBirthDate, validateRoleFields } from '../src/registration/registration.rules';

const TODAY = '2026-11-13';

const valid = () => ({
  role: 'student',
  firstName: 'سارا',
  lastName: 'کریمی',
  nationalId: '0499370899',
  birthDate: '2000-01-15',
  gender: 'female',
  mobile: '09123456789',
  password: 'Passw0rdOK',
  passwordConfirm: 'Passw0rdOK',
  provinceId: 'a'.repeat(24),
  cityId: 'b'.repeat(24),
  sportId: 'c'.repeat(24),
  acceptTerms: true,
  roleFields: {},
});

async function fieldsOf(body: Record<string, unknown>): Promise<string[]> {
  const errs = await validate(plainToInstance(StartRegistrationRequest, body), { whitelist: true, forbidNonWhitelisted: true });
  return errs.map((e) => e.property).sort();
}

describe('StartRegistrationRequest (DTO shape)', () => {
  it('accepts a well-formed body', async () => {
    expect(await fieldsOf(valid())).toEqual([]);
  });

  it.each([
    ['admin role', { role: 'super_admin' }, ['role']],
    ['unknown role', { role: 'god' }, ['role']],
    ['missing gender', { gender: undefined }, ['gender']],
    ['bad gender', { gender: 'x' }, ['gender']],
    ['acceptTerms false', { acceptTerms: false }, ['acceptTerms']],
    ['acceptTerms as string', { acceptTerms: 'true' }, ['acceptTerms']],
    ['password not a string', { password: 12345678 }, ['password']],
    ['roleFields not an object', { roleFields: 'x' }, ['roleFields']],
    ['roleFields array', { roleFields: [] }, ['roleFields']],
    ['status injection', { status: 'approved' }, ['status']],
    ['unknown extra', { isAdmin: true }, ['isAdmin']],
    ['over-long name', { firstName: 'a'.repeat(300) }, ['firstName']],
  ])('%s is rejected on %j', async (_n, patch, expected) => {
    expect(await fieldsOf({ ...valid(), ...patch })).toEqual(expected);
  });
});

describe('VerifyRegistrationOtpRequest', () => {
  it('needs a string code of bounded length', async () => {
    expect(await validate(plainToInstance(VerifyRegistrationOtpRequest, { code: '123456' }))).toEqual([]);
    expect((await validate(plainToInstance(VerifyRegistrationOtpRequest, {}))).length).toBe(1);
    expect((await validate(plainToInstance(VerifyRegistrationOtpRequest, { code: 'x'.repeat(100) }))).length).toBe(1);
  });
});

describe('parseBirthDate', () => {
  it('accepts a plausible ISO date and normalises Persian digits', () => {
    expect(parseBirthDate('2000-01-15', TODAY)?.toISOString()).toBe('2000-01-15T00:00:00.000Z');
    expect(parseBirthDate('۲۰۰۰-۰۱-۱۵', TODAY)?.toISOString()).toBe('2000-01-15T00:00:00.000Z');
  });
  it.each(['', 'x', '2000-13-01', '2001-02-29', '2000-1-5', '2026-11-13', '2022-01-01', '1900-01-01', '2999-01-01'])('rejects %j', (v) => {
    expect(parseBirthDate(v, TODAY)).toBeNull();
  });
  it('age bounds are 5..100 years', () => {
    expect(parseBirthDate('2021-11-13', TODAY)).not.toBeNull();
    expect(parseBirthDate('2021-11-14', TODAY)).toBeNull();
    expect(parseBirthDate('1926-11-13', TODAY)).not.toBeNull();
    expect(parseBirthDate('1926-11-12', TODAY)).toBeNull();
  });
});

describe('validateRoleFields', () => {
  it('knows the five public roles only', () => {
    expect([...REGISTRATION_ROLES]).toEqual(['student', 'trainer', 'club_manager', 'organization', 'referee']);
  });

  it('student: optional clubName, nothing else', () => {
    expect(validateRoleFields('student', {}, TODAY)).toEqual({ clean: {}, fields: [] });
    expect(validateRoleFields('student', { clubName: ' باشگاه ' }, TODAY).clean).toEqual({ clubName: 'باشگاه' });
    expect(validateRoleFields('student', { level: 'x' }, TODAY).fields).toEqual(['roleFields.level']);
  });

  it('trainer: level and years required, years 0..70 integer, Persian digits normalised', () => {
    expect(validateRoleFields('trainer', {}, TODAY).fields).toEqual(['roleFields.level', 'roleFields.yearsOfExperience']);
    expect(validateRoleFields('trainer', { level: 'A', yearsOfExperience: '۵' }, TODAY).clean).toEqual({ level: 'A', yearsOfExperience: 5 });
    expect(validateRoleFields('trainer', { level: 'A', yearsOfExperience: 71 }, TODAY).fields).toEqual(['roleFields.yearsOfExperience']);
    expect(validateRoleFields('trainer', { level: 'A', yearsOfExperience: 1.5 }, TODAY).fields).toEqual(['roleFields.yearsOfExperience']);
    expect(validateRoleFields('trainer', { level: 'A', yearsOfExperience: -1 }, TODAY).fields).toEqual(['roleFields.yearsOfExperience']);
    expect(validateRoleFields('trainer', { level: { $ne: 1 }, yearsOfExperience: 1 }, TODAY).fields).toEqual(['roleFields.level']);
  });

  it('club_manager: license dates are real, expiry in the future and after issue', () => {
    const base = { clubName: 'ک', licenseNumber: '12', licenseIssuedAt: '2024-01-01', licenseExpiresAt: '2030-01-01' };
    expect(validateRoleFields('club_manager', base, TODAY).fields).toEqual([]);
    expect(validateRoleFields('club_manager', { ...base, licenseExpiresAt: '2026-11-13' }, TODAY).fields).toEqual(['roleFields.licenseExpiresAt']);
    expect(validateRoleFields('club_manager', { ...base, licenseExpiresAt: '2020-01-01' }, TODAY).fields).toEqual(['roleFields.licenseExpiresAt']);
    expect(validateRoleFields('club_manager', { ...base, licenseIssuedAt: '2031-01-01' }, TODAY).fields).toEqual(['roleFields.licenseIssuedAt']);
    expect(validateRoleFields('club_manager', { ...base, licenseExpiresAt: 'soon' }, TODAY).fields).toEqual(['roleFields.licenseExpiresAt']);
    expect(validateRoleFields('club_manager', {}, TODAY).fields).toHaveLength(4);
  });

  it('organization: five required fields, entity id is 11 digits', () => {
    const base = { legalName: 'ش', nationalEntityId: '۱۰۱۰۱۲۳۴۵۶۷', registrationNumber: '9', representativeName: 'ن', representativeTitle: 'م' };
    expect(validateRoleFields('organization', base, TODAY)).toEqual({ clean: { ...base, nationalEntityId: '10101234567' }, fields: [] });
    expect(validateRoleFields('organization', { ...base, nationalEntityId: '123' }, TODAY).fields).toEqual(['roleFields.nationalEntityId']);
    expect(validateRoleFields('organization', {}, TODAY).fields).toHaveLength(5);
  });

  it('referee: level, years and certificate number required', () => {
    expect(validateRoleFields('referee', {}, TODAY).fields).toEqual([
      'roleFields.level', 'roleFields.yearsOfExperience', 'roleFields.refereeCertificateNumber',
    ]);
  });

  it('texts are bounded to 100 characters and unknown keys are refused', () => {
    expect(validateRoleFields('student', { clubName: 'x'.repeat(101) }, TODAY).fields).toEqual(['roleFields.clubName']);
    expect(validateRoleFields('student', { __proto__x: 1, constructor: 1 } as never, TODAY).fields.length).toBeGreaterThan(0);
  });
});
