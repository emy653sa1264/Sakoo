import { describe, expect, it } from 'vitest';
import { AuthUserSchema, LoginSchema, MeSchema, safeNext } from '../src/auth';

const BS = String.fromCharCode(92);

describe('safeNext', () => {
  it.each([
    '//evil.com',
    `/${BS}evil.com`,
    '/%2f%2fevil.com',
    '/%2F',
    '/%5Cevil.com',
    '/%5cevil',
    `/a${BS}b`,
    `${BS}${BS}evil.com`,
    'https://evil.com',
    'javascript:alert(1)',
    'javascript:x',
    '/\t/evil.com',
    '/\n//evil',
    '\t//evil.com',
    '/\r\n/evil.com',
    '/.//evil.com',
    '/users?next=//evil.com',
    '/%252f%252fevil.com',
    `/${BS}/evil.com`,
    '///evil.com',
    `/${BS}evil`,
    '',
    'users',
    null,
    undefined,
  ])('rejects %j', (bad) => {
    expect(safeNext(bad)).toBe('/');
  });

  it.each(['/users?page=2', '/users#x', '/users/42', '/panel', '/'])('keeps %s', (ok) => {
    expect(safeNext(ok)).toBe(ok);
  });

  it('uses the given fallback', () => {
    expect(safeNext('//x', '/home')).toBe('/home');
  });
});

describe('auth schemas', () => {
  const user = { id: 'u1', role: 'student', status: 'approved', firstName: 'علی', lastName: 'رضایی' };
  it('me is a bare user, login is { user }, no cross-tolerance', () => {
    expect(MeSchema.safeParse(user).success).toBe(true);
    expect(MeSchema.safeParse({ user }).success).toBe(false);
    expect(LoginSchema.safeParse({ user }).success).toBe(true);
    expect(LoginSchema.safeParse(user).success).toBe(false);
  });
  it('rejects empty identity fields and accepts unknown roles', () => {
    expect(AuthUserSchema.safeParse({ ...user, id: '' }).success).toBe(false);
    expect(AuthUserSchema.safeParse({ ...user, role: 'future_role' }).success).toBe(true);
  });
});
