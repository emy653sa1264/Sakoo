import { Types } from 'mongoose';
import { TestApp } from './test-app.js';
import { auth, createUser, login } from './helpers.js';
import { approvedUser, clubManagerInput, coachRegistration, makeClub } from './space-helpers.js';
import { WalletService } from '../src/wallet/wallet.service.js';
import { addDays, tehranDate } from '../src/training/tehran.js';

export const API = '/api/v1';
export const eventDate = () => addDays(tehranDate(), 30);
export const deadline = (days = 10) => new Date(Date.now() + days * 86_400_000).toISOString();
/** A birth date that makes the athlete 16 on the event day (a "cadet" in the default age groups). */
export const birthCadet = () => `${Number(eventDate().slice(0, 4)) - 16}-01-01`;

/** Fixed weight classes for every gender and age group: up to 50, 60, 70 kg. Heavier athletes fit none. */
export const FIXED_CLASSES = [
  { key: 'u50', name: 'زیر ۵۰', gender: 'any', ageGroup: 'any', maxWeight: 50 },
  { key: 'u60', name: 'زیر ۶۰', gender: 'any', ageGroup: 'any', maxWeight: 60 },
  { key: 'u70', name: 'زیر ۷۰', gender: 'any', ageGroup: 'any', maxWeight: 70 },
];

export function compBody(over: Record<string, unknown> = {}) {
  return {
    title: 'جام تکواندو فارس',
    sportId: 'taekwondo',
    description: 'مسابقهٔ آزمایشی',
    provinceId: 'fars',
    cityId: 'fars-shiraz',
    venue: 'سالن شهید دستغیب',
    eventDate: eventDate(),
    registrationDeadline: deadline(),
    capacity: 10,
    fee: 100_000,
    weightClasses: FIXED_CLASSES,
    ...over,
  };
}

export interface World {
  t: TestApp;
  admin: string;
  manager: string;
  managerId: string;
}

export async function world(t: TestApp, adminToken: string): Promise<World> {
  const m = await approvedUser(t, adminToken, '09121000001', clubManagerInput(t));
  await makeClub(t, m.token);
  const me = await t.http().get(`${API}/auth/me`).set(auth(m.token));
  return { t, admin: adminToken, manager: m.token, managerId: me.body.id };
}

export async function otherCoach(w: World, mobile = '09121000002') {
  return (await approvedUser(w.t, w.admin, mobile, coachRegistration(w.t))).token;
}

export const fund = (t: TestApp, id: string, amount: number) =>
  t.app.get(WalletService).credit(id, amount, { kind: 'adjustment', description: 'شارژ', idempotencyKey: `fund:${id}:${amount}:${Math.random()}` });
export const balance = (t: TestApp, id: string) => t.app.get(WalletService).balance(id);

/** A user with an approved role set directly in the database (the registration workflow is not under test here). */
export async function userWithRole(t: TestApp, mobile: string, role: 'student' | 'parent', funds = 1_000_000) {
  const u = await createUser(t, mobile);
  await t.mongo.collection('users').updateOne({ _id: new Types.ObjectId(u.id) }, { $set: { firstName: `ورزشکار${mobile.slice(-3)}`, lastName: 'تست', roles: [{ role, status: 'approved' }], activeRole: role } });
  const token = (await login(t, mobile)).token;
  if (funds) await fund(t, u.id, funds);
  return { token, id: u.id as string, mobile };
}

export async function linkChild(t: TestApp, parentId: string, childId: string) {
  await t.mongo.collection('parent_links').insertOne({ parentId: new Types.ObjectId(parentId), studentId: new Types.ObjectId(childId), createdAt: new Date() });
}

/** Creates, submits and approves a competition; returns its id. */
export async function publish(w: World, over: Record<string, unknown> = {}, owner = w.manager): Promise<string> {
  const c = await w.t.http().post(`${API}/competitions/manage`).set(auth(owner)).send(compBody(over)).expect(201);
  await w.t.http().post(`${API}/competitions/manage/${c.body.id}/submit`).set(auth(owner)).expect(200);
  await w.t.http().post(`${API}/admin/competitions/${c.body.id}/approve`).set(auth(w.admin)).expect(200);
  return c.body.id as string;
}

export const regBody = (over: Record<string, unknown> = {}) => ({ birthDate: birthCadet(), gender: 'female', declaredWeight: 48, payWith: 'wallet', ...over });
export const register = (t: TestApp, token: string, competitionId: string, over: Record<string, unknown> = {}) =>
  t.http().post(`${API}/competitions/${competitionId}/register`).set(auth(token)).send(regBody(over));

export const oid = (id: string) => new Types.ObjectId(id);
