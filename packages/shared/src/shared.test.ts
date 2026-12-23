import {
  toAsciiDigits, toPersianDigits, normalizePersianText, normalizeMobile,
  isValidIranNationalId, mobileSchema, nationalIdSchema, RoleApplicationInput, Role, RegistrationStatus, ClubStatus,
} from './index';

const base = { firstName: 'علی', lastName: 'رضایی', nationalId: '0499370899', termsAccepted: true as const };
const validCoach = { ...base, role: 'coach', photoFileId: 'p', certificateFileId: 'c', disciplines: ['taekwondo'], provinceId: 'fars', cityId: 'fars-shiraz' };
const validStudent = { birthDate: '1995-05-01', ...base, role: 'student', photoFileId: 'p', coachCode: '4218' };

describe('normalize', () => {
  it('converts Persian and Arabic-Indic digits', () => {
    expect(toAsciiDigits('۰۹۱۲٣')).toBe('09123');
    expect(toPersianDigits(1405)).toBe('۱۴۰۵');
  });
  it('normalizes mobile numbers', () => {
    expect(normalizeMobile('۰۹۱۲ ۴۵۶ ۷۸۹۰')).toBe('09124567890');
    expect(normalizeMobile('+989124567890')).toBe('09124567890');
    expect(normalizeMobile('9124567890')).toBe('09124567890');
    expect(normalizeMobile('0912')).toBeNull();
  });
  it('normalizes Arabic ye/kaf', () => {
    expect(normalizePersianText('علي رضايي')).toBe('علی رضایی');
    expect(normalizePersianText('  كلاس  ')).toBe('کلاس');
  });
});

describe('validators', () => {
  it('validates Iranian national id checksum', () => {
    expect(isValidIranNationalId('0499370899')).toBe(true);
    expect(isValidIranNationalId('1111111111')).toBe(false);
    expect(isValidIranNationalId('0499370898')).toBe(false);
    expect(isValidIranNationalId('۰۴۹۹۳۷۰۸۹۹')).toBe(true);
  });
  it('zod schemas normalize input', () => {
    expect(mobileSchema.parse('۰۹۱۲۴۵۶۷۸۹۰')).toBe('09124567890');
    expect(nationalIdSchema.parse('۰۴۹۹۳۷۰۸۹۹')).toBe('0499370899');
    expect(mobileSchema.safeParse('12345').success).toBe(false);
  });
});

describe('RoleApplicationInput', () => {
  it('accepts valid coach and student', () => {
    expect(RoleApplicationInput.safeParse(validCoach).success).toBe(true);
    expect(RoleApplicationInput.safeParse(validStudent).success).toBe(true);
  });
  it('rejects more than 3 disciplines', () => {
    expect(RoleApplicationInput.safeParse({ ...validCoach, disciplines: ['a', 'b', 'c', 'd'] }).success).toBe(false);
  });
  it('requires terms acceptance', () => {
    expect(RoleApplicationInput.safeParse({ ...validStudent, termsAccepted: false }).success).toBe(false);
  });
  it('normalizes coach code digits', () => {
    const r = RoleApplicationInput.parse({ ...validStudent, coachCode: '۴۲۱۸' });
    expect(r.role === 'student' && r.coachCode).toBe('4218');
  });
  it('parent requires relation father|mother', () => {
    const parent = { ...base, role: 'parent', relation: 'uncle', studentName: 'سارا', disciplineId: 'taekwondo', provinceId: 'fars', cityId: 'fars-shiraz' };
    expect(RoleApplicationInput.safeParse(parent).success).toBe(false);
    expect(RoleApplicationInput.safeParse({ ...parent, relation: 'mother' }).success).toBe(true);
  });
});

describe('enums', () => {
  it('has exact values', () => {
    expect(Object.values(Role)).toEqual(['coach', 'student', 'club_manager', 'parent', 'legal_entity', 'seller', 'super_admin']);
    expect(Object.values(RegistrationStatus)).toEqual(['pending', 'approved', 'rejected', 'correction_required']);
    expect(Object.values(ClubStatus)).toHaveLength(10);
  });
});
