import { randomInt } from 'node:crypto';
import { Types } from 'mongoose';
import { TestApp } from './test-app.js';
import { login, auth, nationalIdFor } from './helpers.js';
import { UsersService } from '../src/users/users.service.js';

export { auth };

const PASSWORD = 'Pass@1234';

async function insertApplication(t: TestApp, userId: Types.ObjectId, role: string, data: Record<string, unknown>) {
  const now = new Date();
  await t.mongo.collection('applications').insertOne({
    userId,
    role,
    status: 'approved',
    open: false,
    trackingCode: String(randomInt(10000, 100000)) + String(randomInt(0, 1e6)),
    data,
    searchName: `${data.firstName} ${data.lastName}`,
    items: [],
    history: [{ status: 'approved', at: now }],
    submittedAt: now,
    decidedAt: now,
    createdAt: now,
    updatedAt: now,
  });
}

/** Approved coach without going through uploads/admin (fast). */
export async function makeCoach(t: TestApp, mobile: string, coachCode: string, firstName = 'علی', lastName = 'رضایی') {
  const users = t.app.get(UsersService);
  const user = await users.create({ mobile, password: PASSWORD });
  await insertApplication(t, user._id, 'coach', {
    firstName, lastName, disciplines: ['taekwondo'], provinceId: 'fars', cityId: 'fars-shiraz',
  });
  await users.addOrUpdateRole(user._id, { role: 'coach', status: 'approved', coachCode }, { firstName, lastName });
  return { id: user.id as string, token: (await login(t, mobile)).token };
}

/** Approved student registered under `coachId`. */
export async function makeStudent(t: TestApp, mobile: string, coachId: string, firstName = 'سارا', lastName = 'محمدی', birthDate = '1996-04-12') {
  const users = t.app.get(UsersService);
  const user = await users.create({ mobile, password: PASSWORD, birthDate });
  await insertApplication(t, user._id, 'student', {
    firstName, lastName, nationalId: nationalIdFor(mobile), coachCode: '0000', coachUserId: new Types.ObjectId(coachId),
  });
  await users.addOrUpdateRole(user._id, { role: 'student', status: 'approved' }, { firstName, lastName });
  // What an admin approval does through its event (the direct insert above skips it).
  await t.mongo.collection('coach_links').insertOne({
    studentId: user._id, coachId: new Types.ObjectId(coachId), status: 'active', source: 'registration', createdAt: new Date(),
  });
  return { id: user.id as string, token: (await login(t, mobile)).token };
}

export async function makeParent(t: TestApp, mobile: string, firstName = 'رضا', lastName = 'محمدی') {
  const users = t.app.get(UsersService);
  const user = await users.create({ mobile, password: PASSWORD });
  await insertApplication(t, user._id, 'parent', { firstName, lastName, relation: 'father' });
  await users.addOrUpdateRole(user._id, { role: 'parent', status: 'approved' }, { firstName, lastName });
  return { id: user.id as string, token: (await login(t, mobile)).token };
}

/** Polls until `fn` stops throwing (for async event listeners). */
export async function eventually<T>(fn: () => Promise<T>, timeoutMs = 3000): Promise<T> {
  const until = Date.now() + timeoutMs;
  for (;;) {
    try {
      return await fn();
    } catch (e) {
      if (Date.now() > until) throw e;
      await new Promise((r) => setTimeout(r, 50));
    }
  }
}

export const classBody = (over: Record<string, unknown> = {}) => ({
  title: 'تکواندو نونهالان · گروه آ',
  disciplineId: 'taekwondo',
  level: 'نونهالان',
  location: 'سالن شمارهٔ ۲',
  schedule: [{ weekday: 1, start: '16:00', end: '17:30' }],
  capacity: 20,
  feeToman: 1_800_000,
  ...over,
});

/** Tehran calendar date (YYYY-MM-DD) `days` from now. */
export function tehranDate(days = 0): string {
  return new Date(Date.now() + days * 86_400_000 + 3.5 * 3_600_000).toISOString().slice(0, 10);
}
