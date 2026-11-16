import { TestApp } from './test-app.js';
import { UsersService } from '../src/users/users.service.js';

export function refreshCookie(res: { headers: Record<string, unknown> }): string {
  const raw = res.headers['set-cookie'] as string[] | string | undefined;
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const c = list.find((x) => x.startsWith('seko_rt='));
  if (!c) throw new Error('no refresh cookie');
  return c.split(';')[0];
}

export async function createUser(t: TestApp, mobile: string, password = 'Pass@1234') {
  return t.app.get(UsersService).create({ mobile, password });
}

export async function login(t: TestApp, mobile: string, password = 'Pass@1234') {
  const res = await t.http().post('/api/v1/auth/login').send({ mobile, password }).expect(200);
  return { token: res.body.accessToken as string, cookie: refreshCookie(res), body: res.body };
}

export const adminLogin = (t: TestApp) => login(t, '09120000000', 'Admin@1234');
