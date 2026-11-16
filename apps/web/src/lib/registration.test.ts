import { RoleApplicationInput } from '@seko/shared';
import { buildPayload, clearAllDrafts, clearDraft, docsInStep, emptyDraft, loadDraft, saveDraft, stepsFor, validateStep, type Draft } from './registration';

const coachDraft = (over: Partial<Draft> = {}): Draft => ({
  ...emptyDraft('coach'),
  firstName: 'علی',
  lastName: 'رضایی',
  nationalId: '۰۰۸۴۵۷۵۹۴۸',
  disciplines: ['taekwondo'],
  provinceId: 'fars',
  cityId: 'fars-shiraz',
  photoFileId: 'f1',
  certificateFileId: 'f2',
  termsAccepted: true,
  ...over,
});

describe('registration config', () => {
  it('gives each role four steps; the student picks a coach instead of a documents step', () => {
    expect(stepsFor('coach')).toEqual(['role', 'info', 'docs', 'review']);
    expect(stepsFor('student')).toEqual(['role', 'info', 'coach', 'review']);
    expect(stepsFor('parent')).toEqual(['role', 'info', 'docs', 'review']);
  });

  it('puts the student photo in the info step', () => {
    expect(docsInStep('student', 'info').map((d) => d.field)).toEqual(['photoFileId', 'nationalCardFileId']);
    expect(docsInStep('coach', 'docs').map((d) => d.field)).toEqual(['photoFileId', 'certificateFileId', 'nationalCardFileId']);
    expect(docsInStep('coach', 'info')).toEqual([]);
  });
});

describe('validateStep', () => {
  it('reports persian required messages for empty info fields', () => {
    const errors = validateStep('coach', 'info', emptyDraft('coach'));
    expect(errors.firstName).toBe('این فیلد الزامی است.');
    expect(errors.provinceId).toBe('یک گزینه را انتخاب کنید.');
    expect(errors.disciplines).toBe('حداقل یک رشته را انتخاب کنید.');
    expect(errors.photoFileId).toBeUndefined();
  });

  it('uses the shared validators (national id checksum, max 3 disciplines, min length)', () => {
    const errors = validateStep('coach', 'info', coachDraft({ nationalId: '1234567890', disciplines: ['a', 'b', 'c', 'd'], lastName: 'ر' }));
    expect(errors.nationalId).toBe('کد ملی معتبر نیست.');
    expect(errors.disciplines).toBe('حداکثر ۳ رشته را انتخاب کنید.');
    expect(errors.lastName).toBe('حداقل ۲ حرف وارد کنید.');
  });

  it('passes a valid coach info step', () => {
    expect(validateStep('coach', 'info', coachDraft())).toEqual({});
  });

  it('requires mandatory documents only', () => {
    const errors = validateStep('coach', 'docs', coachDraft({ certificateFileId: '' }));
    expect(errors).toEqual({ certificateFileId: 'بارگذاری این مدرک الزامی است.' });
  });

  it('requires a 4-digit coach code for the student coach step', () => {
    const d = { ...emptyDraft('student'), coachCode: '' };
    expect(validateStep('student', 'coach', d).coachCode).toBe('مربی خود را انتخاب کنید یا کد او را وارد کنید.');
    expect(validateStep('student', 'coach', { ...d, coachCode: '۴۲' }).coachCode).toBe('باید ۴ رقم باشد.');
    expect(validateStep('student', 'coach', { ...d, coachCode: '۴۲۱۸' })).toEqual({});
  });

  it('requires accepting the terms on review', () => {
    expect(validateStep('coach', 'review', coachDraft({ termsAccepted: false })).termsAccepted).toBe('پذیرش قوانین الزامی است.');
  });
});

describe('buildPayload', () => {
  it('builds a payload accepted by the shared RoleApplicationInput schema, without other-role fields', () => {
    const payload = buildPayload(coachDraft({ relation: 'father', coachCode: '1234' }));
    expect(payload).not.toHaveProperty('relation');
    expect(payload).not.toHaveProperty('coachCode');
    expect(payload).not.toHaveProperty('nationalCardFileId');
    expect(RoleApplicationInput.safeParse(payload).success).toBe(true);
  });
});

describe('draft storage', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('saves, loads and clears a per-user draft (national id is never stored)', () => {
    saveDraft('u1', coachDraft(), 2);
    expect(loadDraft('u1')).toEqual({ draft: { ...coachDraft(), nationalId: '' }, step: 2 });
    expect(loadDraft('u2')).toBeNull();
    clearDraft('u1');
    expect(loadDraft('u1')).toBeNull();
  });

  it('keeps drafts only for this browser session, never in localStorage', () => {
    saveDraft('u1', coachDraft(), 1);
    expect(localStorage.length).toBe(0);
    expect(JSON.stringify(sessionStorage.getItem('seko.registerDraft.u1'))).not.toContain(coachDraft().nationalId);
  });

  it('clearAllDrafts removes every user draft, including legacy localStorage ones', () => {
    saveDraft('u1', coachDraft(), 1);
    saveDraft('u2', coachDraft(), 1);
    localStorage.setItem('seko.registerDraft.old', '{}');
    localStorage.setItem('seko.other', 'keep');
    clearAllDrafts();
    expect(loadDraft('u1')).toBeNull();
    expect(loadDraft('u2')).toBeNull();
    expect(localStorage.getItem('seko.registerDraft.old')).toBeNull();
    expect(localStorage.getItem('seko.other')).toBe('keep');
  });
});
