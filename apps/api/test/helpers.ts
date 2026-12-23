import { Types } from 'mongoose';
import { TestApp } from './test-app.js';
import { UsersService } from '../src/users/users.service.js';
import { jpeg, pdf } from './fixtures.js';

export function refreshCookie(res: { headers: Record<string, unknown> }): string {
  const raw = res.headers['set-cookie'] as string[] | string | undefined;
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const c = list.find((x) => x.startsWith('seko_rt='));
  if (!c) throw new Error('no refresh cookie');
  return c.split(';')[0];
}

/** An adult, unless told otherwise. */
export async function createUser(t: TestApp, mobile: string, password = 'Pass@1234', birthDate = '1990-04-12') {
  return t.app.get(UsersService).create({ mobile, password, birthDate });
}

export async function login(t: TestApp, mobile: string, password = 'Pass@1234') {
  const res = await t.http().post('/api/v1/auth/login').send({ mobile, password }).expect(200);
  return { token: res.body.accessToken as string, cookie: refreshCookie(res), body: res.body };
}

export const adminLogin = (t: TestApp) => login(t, '09120000000', 'Admin@1234');

export const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

/** Creates a user, logs in, returns the access token. */
export async function newUser(t: TestApp, mobile: string) {
  await createUser(t, mobile);
  return (await login(t, mobile)).token;
}

export async function uploadFile(t: TestApp, token: string, kind: 'photo' | 'document' = 'photo'): Promise<string> {
  const buf = kind === 'photo' ? jpeg() : pdf();
  const res = await t
    .http()
    .post(`/api/v1/files?kind=${kind}`)
    .set(auth(token))
    .attach('file', buf, kind === 'photo' ? 'photo.jpg' : 'doc.pdf')
    .expect(201);
  return res.body.id;
}

/** Checksum-valid national ids for test applicants. */
export const NID = ['0499370899', '0012345679', '1234567891', '0067749828', '0084575948'];

export async function coachInput(t: TestApp, token: string, over: Record<string, unknown> = {}) {
  return {
    role: 'coach',
    firstName: 'علی',
    lastName: 'رضایی',
    nationalId: NID[0],
    termsAccepted: true,
    photoFileId: await uploadFile(t, token, 'photo'),
    certificateFileId: await uploadFile(t, token, 'document'),
    disciplines: ['taekwondo', 'wushu'],
    provinceId: 'fars',
    cityId: 'fars-shiraz',
    ...over,
  };
}

export async function studentInput(t: TestApp, token: string, coachCode: string, over: Record<string, unknown> = {}) {
  return {
    role: 'student',
    firstName: 'سارا',
    lastName: 'محمدی',
    nationalId: NID[1],
    birthDate: '1996-04-12',
    termsAccepted: true,
    photoFileId: await uploadFile(t, token, 'photo'),
    coachCode,
    ...over,
  };
}

/** Direct DB approval of a coach application (for tests that don't exercise the admin API). */
export async function forceApproveCoach(t: TestApp, applicationId: string, coachCode: string) {
  const app = await t.mongo
    .collection('applications')
    .findOneAndUpdate({ _id: new Types.ObjectId(applicationId) }, { $set: { status: 'approved' } }, { returnDocument: 'after' });
  await t.mongo
    .collection('users')
    .updateOne({ _id: app!.userId, 'roles.role': 'coach' }, { $set: { 'roles.$.status': 'approved', 'roles.$.coachCode': coachCode } });
}

/**
 * A checksum-valid national id unique to `mobile` (its last nine digits plus the check digit). A national id belongs
 * to one account once approved, so tests that approve several people need one id per person.
 */
export function nationalIdFor(mobile: string): string {
  const d = mobile.slice(-9).split('').map(Number);
  const s = d.reduce((acc, n, i) => acc + n * (10 - i), 0) % 11;
  return d.join('') + String(s < 2 ? s : 11 - s);
}
