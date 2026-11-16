import { TestApp } from './test-app.js';
import { auth } from './helpers.js';
import { mp4 } from './fixtures.js';

export const CLUB_180 = {
  slug: '180',
  title: 'کلوب ۱۸۰ درجه‌ای‌ها',
  englishTitle: '180 Degree Club',
  description: 'اسپلیت کامل ۱۸۰ درجه را با ویدیوی استاندارد ثبت کنید.',
  fee: 490000,
  certificatePrefix: 'SK-180',
  level: 'اسپلیت کامل ۱۸۰ درجه',
  requirements: ['اجرای اسپلیت جلو یا پهلو با زاویهٔ کامل ۱۸۰ درجه'],
  videoStandards: ['MP4 یا MOV، حداقل ۷۲۰p، بین ۱۵ تا ۶۰ ثانیه'],
  reviewDays: 7,
  published: true,
};

export async function createProClub(t: TestApp, adminToken: string, over: Record<string, unknown> = {}) {
  const res = await t.http().post('/api/v1/admin/professional-clubs').set(auth(adminToken)).send({ ...CLUB_180, ...over }).expect(201);
  return res.body as { id: string; slug: string };
}

export async function uploadVideo(t: TestApp, token: string): Promise<string> {
  const res = await t.http().post('/api/v1/files?kind=video').set(auth(token)).attach('file', mp4(), 'split.mp4').expect(201);
  return res.body.id;
}

/** Simulates the payer on the mock Zibal page; returns the callback path the gateway redirects the browser to. */
export async function payOnMockGateway(t: TestApp, trackId: string, success = true): Promise<string> {
  const res = await t.http().post(`/api/v1/payments/mock-gateway/${trackId}`).send({ success }).expect(303);
  const u = new URL(res.headers.location, 'http://x');
  return u.pathname + u.search;
}

const M = (slug: string) => `/api/v1/professional-clubs/${slug}/membership`;

/** Join, pay (mock gateway) and submit a video → membership `under_review`. Returns the membership body. */
export async function memberUnderReview(t: TestApp, token: string, slug = '180') {
  await t.http().post(M(slug)).set(auth(token)).send({ disciplineId: 'taekwondo', firstName: 'سارا', lastName: 'محمدی' }).expect(201);
  const pay = await t.http().post(`${M(slug)}/payment`).set(auth(token)).expect(201);
  await payOnMockGateway(t, pay.body.trackId);
  await t.http().post(`${M(slug)}/payment/verify`).set(auth(token)).send({ trackId: pay.body.trackId }).expect(200);
  const fileId = await uploadVideo(t, token);
  const res = await t.http().post(`${M(slug)}/video`).set(auth(token)).send({ fileId }).expect(200);
  return res.body as { id: string; status: string };
}
