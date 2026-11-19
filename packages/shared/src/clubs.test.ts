import { describe, expect, it } from 'vitest';
import {
  normalizeCertificateCode,
  formatCertificateCode,
  buildCertificateCode,
  checkIndicatorValue,
  CertificateTemplateInput,
  CertificateTemplatePatch,
  ClubReviewInput,
  ProClubInput,
  ProClubPatch,
} from './clubs';

describe('certificate codes', () => {
  it('normalizes case, spaces, Persian digits and dash variants', () => {
    expect(normalizeCertificateCode(' sk-180-0427 ')).toBe('SK-180-0427');
    expect(normalizeCertificateCode('SK‐۱۸۰–۰۴۲۷')).toBe('SK-180-0427');
  });
  it('rejects malformed codes', () => {
    expect(normalizeCertificateCode('hello')).toBeNull();
    expect(normalizeCertificateCode('SK-180-')).toBeNull();
    expect(normalizeCertificateCode('SK-180-0427; drop')).toBeNull();
  });
  it('formats with a 4-digit minimum sequence', () => {
    expect(formatCertificateCode('SK-180', 7)).toBe('SK-180-0007');
    expect(formatCertificateCode('SK-180', 12345)).toBe('SK-180-12345');
  });
});

describe('club inputs', () => {
  it('review feedback required for reject/correction', () => {
    expect(ClubReviewInput.safeParse({ decision: 'approve' }).success).toBe(true);
    expect(ClubReviewInput.safeParse({ decision: 'reject', feedback: 'کوتاه' }).success).toBe(false);
    expect(ClubReviewInput.safeParse({ decision: 'correction', feedback: 'زاویه دوربین از پهلو نیست، دوباره ضبط کنید.' }).success).toBe(true);
    expect(ClubReviewInput.safeParse({ decision: 'approve', scores: { angle: 11 } }).success).toBe(false);
  });
  it('pro club slug and fee', () => {
    const base = { slug: '180', title: 'کلوب ۱۸۰ درجه‌ای‌ها', description: 'اسپلیت کامل ۱۸۰ درجه', fee: 490000, certificatePrefix: 'SK-180', level: 'اسپلیت کامل ۱۸۰ درجه' };
    expect(ProClubInput.safeParse(base).success).toBe(true);
    expect(ProClubInput.safeParse({ ...base, fee: -1 }).success).toBe(false);
    expect(ProClubInput.safeParse({ ...base, slug: 'Bad Slug' }).success).toBe(false);
    expect(ProClubInput.safeParse({ ...base, certificatePrefix: 'sk 180' }).success).toBe(false);
  });
});

describe('ProClubPatch', () => {
  it('keeps only the fields sent (no defaults that would unpublish the club or wipe its lists)', () => {
    expect(ProClubPatch.parse({ fee: 5 })).toEqual({ fee: 5 });
    expect(ProClubPatch.parse({ published: true })).toEqual({ published: true });
    expect(ProClubPatch.safeParse({}).success).toBe(false);
  });
  it('create still applies the defaults', () => {
    const r = ProClubInput.parse({ slug: 'x', title: 'کلوب', description: 'توضیح کلوب برای تست', fee: 0, certificatePrefix: 'SK-1', level: 'سطح' });
    expect(r).toMatchObject({ requirements: [], videoStandards: [], reviewDays: 7, published: false });
  });
});

describe('certificate templates', () => {
  const ind = { key: 'juggles', label: 'تعداد روپایی موفق', type: 'number' as const, unit: 'بار', order: 0 };
  it('create applies theme defaults and accepts indicators', () => {
    const r = CertificateTemplateInput.parse({ clubId: 'c', disciplineId: 'd', indicators: [ind] });
    expect(r).toMatchObject({ preset: 'classic', logoFileId: null, bodyText: '', indicators: [ind] });
  });
  it('rejects bad colours, duplicate keys, bad keys and too many indicators', () => {
    const base = { clubId: 'c', disciplineId: 'd' };
    expect(CertificateTemplateInput.safeParse({ ...base, primaryColor: 'blue' }).success).toBe(false);
    expect(CertificateTemplateInput.safeParse({ ...base, indicators: [ind, ind] }).success).toBe(false);
    expect(CertificateTemplateInput.safeParse({ ...base, indicators: [{ ...ind, key: 'Bad-Key' }] }).success).toBe(false);
    expect(CertificateTemplateInput.safeParse({ ...base, indicators: Array.from({ length: 13 }, (_, i) => ({ ...ind, key: `k${i}` })) }).success).toBe(false);
  });
  it('patch needs at least one field and does not apply defaults', () => {
    expect(CertificateTemplatePatch.safeParse({}).success).toBe(false);
    expect(CertificateTemplatePatch.parse({ heading: 'عنوان' })).toEqual({ heading: 'عنوان' });
  });
  it('checks indicator values per type, accepting Persian digits', () => {
    expect(checkIndicatorValue({ type: 'number', label: 'ت' }, '۱۲۰')).toEqual({ value: 120 });
    expect(checkIndicatorValue({ type: 'number', label: 'ت' }, -1)).toHaveProperty('error');
    expect(checkIndicatorValue({ type: 'number', label: 'ت' }, 'abc')).toHaveProperty('error');
    expect(checkIndicatorValue({ type: 'angle', label: 'ز' }, 360)).toEqual({ value: 360 });
    expect(checkIndicatorValue({ type: 'angle', label: 'ز' }, 361)).toHaveProperty('error');
    expect(checkIndicatorValue({ type: 'text', label: 'م' }, '  خوب  ')).toEqual({ value: 'خوب' });
    expect(checkIndicatorValue({ type: 'text', label: 'م' }, 5)).toHaveProperty('error');
  });
});

describe("standard certificate number", () => {
  it("builds SITE-CLUB-NATIONALID-YEAR", () => {
    expect(buildCertificateCode("SK-k180", "2280455322", 1405)).toBe("SK-k180-2280455322-1405");
    expect(buildCertificateCode("SK-k180", "۲۲۸۰۴۵۵۳۲۲", 1405, 2)).toBe("SK-k180-2280455322-1405-2");
  });
  it("is accepted by the verifier in any letter case", () => {
    expect(normalizeCertificateCode("sk-k180-۲۲۸۰۴۵۵۳۲۲-۱۴۰۵")).toBe("SK-K180-2280455322-1405");
    expect(normalizeCertificateCode("SK-K180-228045532-1405")).toBeNull();
  });
});
