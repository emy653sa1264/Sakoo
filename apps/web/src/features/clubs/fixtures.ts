import type { Certificate, CertificateTemplate, Membership, MembershipDetail, ProClub, VerifyResult } from './types';

/** Board-07 sample data for tests (not imported by app code). */
export const club = (over: Partial<ProClub> = {}): ProClub => ({
  id: 'c180',
  slug: '180',
  title: 'کلوب ۱۸۰ درجه‌ای‌ها',
  englishTitle: '180 Degree Club',
  description: 'اسپلیت کامل ۱۸۰ درجه را با ویدیوی استاندارد ثبت کنید. داوران سکو زاویه، پایداری و اجرای بدون کمک را بررسی می‌کنند.',
  fee: 490000,
  certificatePrefix: 'SK-180',
  level: 'اسپلیت کامل ۱۸۰ درجه',
  requirements: ['اجرای اسپلیت جلو یا پهلو با زاویهٔ کامل ۱۸۰ درجه', 'حفظ حالت حداقل ۵ ثانیه بدون کمک دست'],
  videoStandards: ['دوربین ثابت، در ارتفاع لگن و از روبه‌رو', 'MP4 یا MOV، حداقل ۷۲۰p، بین ۱۵ تا ۶۰ ثانیه'],
  reviewDays: 7,
  published: true,
  ...over,
});

export const membership = (over: Partial<Membership> = {}): Membership => ({
  id: 'm1',
  clubId: 'c180',
  clubSlug: '180',
  clubTitle: 'کلوب ۱۸۰ درجه‌ای‌ها',
  status: 'under_review',
  disciplineId: 'taekwondo',
  disciplineName: 'تکواندو',
  holderName: 'سارا محمدی',
  payment: { amount: 490000, trackId: 'mock-1', status: 'paid', paidAt: '2026-11-11T08:00:00.000Z' },
  video: { fileId: 'v1', submittedAt: '2026-11-14T08:00:00.000Z' },
  submissionCount: 1,
  reviewDueAt: '2026-11-21T08:00:00.000Z',
  history: [
    { status: 'registered', at: '2026-11-11T07:00:00.000Z' },
    { status: 'payment_pending', at: '2026-11-11T07:30:00.000Z' },
    { status: 'payment_completed', at: '2026-11-11T08:00:00.000Z' },
    { status: 'video_pending', at: '2026-11-11T08:00:00.000Z' },
    { status: 'under_review', at: '2026-11-14T08:00:00.000Z' },
  ],
  updatedAt: '2026-11-14T08:00:00.000Z',
  ...over,
});

export const membershipDetail = (over: Partial<MembershipDetail> = {}): MembershipDetail => ({
  ...membership(),
  mobile: '09120000013',
  videoFile: { id: 'v1', kind: 'video', mime: 'video/mp4', size: 34_000_000, originalName: 'split.mp4' },
  ...over,
});

export const certificate = (over: Partial<Certificate> = {}): Certificate => ({
  code: 'SK-180-0427',
  status: 'active',
  holderName: 'سارا محمدی',
  clubTitle: 'کلوب ۱۸۰ درجه‌ای‌ها',
  clubSlug: '180',
  disciplineId: 'taekwondo',
  discipline: 'تکواندو',
  level: 'اسپلیت کامل ۱۸۰ درجه',
  issuedAt: '2026-11-23T08:00:00.000Z',
  qrPayload: 'http://localhost/verify-certificate/SK-180-0427',
  ...over,
});

export const verifyResult = (over: Partial<VerifyResult> = {}): VerifyResult => ({
  valid: true,
  code: 'SK-180-0427',
  status: 'active',
  holderName: 'سارا محمدی',
  clubTitle: 'کلوب ۱۸۰ درجه‌ای‌ها',
  discipline: 'تکواندو',
  level: 'اسپلیت کامل ۱۸۰ درجه',
  issuedAt: '2026-11-23T08:00:00.000Z',
  ...over,
});

export const rupayiTemplate = (over: Partial<CertificateTemplate> = {}): CertificateTemplate => ({
  id: 't1',
  clubId: 'c180',
  disciplineId: 'taekwondo',
  disciplineName: 'تکواندو',
  preset: 'modern',
  primaryColor: '#0F5132',
  accentColor: '#F59E0B',
  logoFileId: null,
  heading: 'گواهی رسمی روپایی',
  bodyText: '',
  indicators: [
    { key: 'juggles', label: 'تعداد روپایی موفق', type: 'number', unit: 'بار', order: 0 },
    { key: 'camera_angle', label: 'زاویهٔ دوربین', type: 'angle', order: 1 },
  ],
  ...over,
});
