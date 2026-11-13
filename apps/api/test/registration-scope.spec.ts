import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { AppError } from '../src/common/errors';
import { AcceptsRegistrationOrAccess, RegistrationScope } from '../src/auth/decorators/registration-scope.decorator';
import { JwtAuthGuard } from '../src/auth/guards/jwt-auth.guard';
import { RegistrationScopeGuard } from '../src/auth/guards/registration-scope.guard';
import { StatusGuard } from '../src/auth/guards/status.guard';
import type { SessionStore } from '../src/auth/session.store';
import { TokenService } from '../src/auth/token.service';
import type { UsersService } from '../src/users/users.service';

const env = { JWT_ACCESS_SECRET: 'unit-access-secret-aaaaaaaaaaaaaaaa', JWT_REFRESH_SECRET: 'unit-refresh-secret-bbbbbbbbbbbbbbbb' } as never;
const jwt = new JwtService();
const tokens = new TokenService(jwt, env);
const SID = 'S'.repeat(32);
const UID = 'a'.repeat(24);

class Routes {
  plain() {}
  @RegistrationScope() only() {}
  @AcceptsRegistrationOrAccess() either() {}
}
const ctx = (handler: keyof Routes, req: Record<string, unknown>): ExecutionContext =>
  ({
    getHandler: () => Routes.prototype[handler],
    getClass: () => Routes,
    switchToHttp: () => ({ getRequest: () => req }),
  }) as unknown as ExecutionContext;
const req = (over: Record<string, unknown> = {}) => ({ method: 'POST', headers: {}, cookies: {}, ...over });
const bearer = (t: string) => ({ authorization: `Bearer ${t}` });

async function verdict(p: unknown): Promise<string> {
  try {
    await p;
    return 'allow';
  } catch (e) {
    return e instanceof AppError ? `${e.code}:${e.status}` : 'other';
  }
}

describe('TokenService registration tokens', () => {
  it('round-trips sub and a short TTL; typ is pinned', () => {
    const t = tokens.issueRegistration(UID, 900);
    expect(tokens.verifyRegistration(t)).toEqual({ sub: UID });
    const decoded = jwt.decode<{ typ: string; scope: string; exp: number; iat: number }>(t);
    expect(decoded.typ).toBe('registration');
    expect(decoded.scope).toBe('registration');
    expect(decoded.exp - decoded.iat).toBe(900);
    expect(tokens.peekType(t)).toBe('registration');
  });
  it('is not accepted as access or refresh, and access/refresh are not accepted as registration', () => {
    const reg = tokens.issueRegistration(UID, 900);
    expect(() => tokens.verifyAccess(reg)).toThrow(AppError);
    expect(() => tokens.verifyRefresh(reg)).toThrow(AppError);
    expect(() => tokens.verifyRegistration(tokens.signAccess({ id: UID, role: 'student' }, SID))).toThrow(AppError);
    expect(() => tokens.verifyRegistration(tokens.signRefresh({ id: UID }, SID, 'j'))).toThrow(AppError);
  });
  it('rejects a registration-typed token signed with the access secret and garbage input', () => {
    const forged = jwt.sign(
      { sub: UID, scope: 'registration', typ: 'registration' },
      { secret: 'unit-access-secret-aaaaaaaaaaaaaaaa', algorithm: 'HS256', expiresIn: 60, issuer: 'sakko-api', audience: 'sakko' },
    );
    expect(() => tokens.verifyRegistration(forged)).toThrow(AppError);
    for (const bad of ['', 'x.y.z', undefined, 42, 'a'.repeat(5000)]) expect(() => tokens.verifyRegistration(bad)).toThrow(AppError);
  });
  it('rejects a bad TTL when issuing', () => {
    for (const bad of [0, -1, 1.5, 7200, Number.NaN]) expect(() => tokens.issueRegistration(UID, bad)).toThrow();
  });
  it('expired registration token is TOKEN_EXPIRED only when the signature and typ are right', () => {
    const expired = jwt.sign(
      { sub: UID, scope: 'registration', typ: 'registration' },
      { secret: (tokens as unknown as { registrationSecret: string }).registrationSecret, algorithm: 'HS256', expiresIn: -60, issuer: 'sakko-api', audience: 'sakko' },
    );
    expect(() => tokens.verifyRegistration(expired)).toThrow(expect.objectContaining({ code: 'TOKEN_EXPIRED' }));
  });
});

describe('RegistrationScopeGuard + JwtAuthGuard + StatusGuard on scope routes', () => {
  const reflector = new Reflector();
  const calls: string[] = [];
  const sessions = { isActive: async () => (calls.push('session'), true) } as unknown as SessionStore;
  let state: { role: string; status: string } | null = { role: 'student', status: 'unverified' };
  const users = { getAuthState: async () => (calls.push('user'), state) } as unknown as UsersService;
  const jwtGuard = new JwtAuthGuard(reflector, tokens, sessions, users);
  const regGuard = new RegistrationScopeGuard(reflector, tokens, users);
  const statusGuard = new StatusGuard(reflector);
  const reg = tokens.issueRegistration(UID, 900);
  const access = tokens.signAccess({ id: UID, role: 'student' }, SID);

  /** Runs the three global guards in their real order and returns the verdict + the request. */
  async function run(handler: keyof Routes, headers: Record<string, string>) {
    const r = req({ headers }) as Record<string, unknown>;
    const c = ctx(handler, r);
    const v = await verdict((async () => {
      await jwtGuard.canActivate(c);
      await regGuard.canActivate(c);
      statusGuard.canActivate(c);
    })());
    return { v, r };
  }
  beforeEach(() => {
    calls.length = 0;
    state = { role: 'student', status: 'unverified' };
  });

  it('registration token on a normal route is rejected by JwtAuthGuard (typ and secret differ)', async () => {
    expect((await run('plain', bearer(reg))).v).toBe('UNAUTHORIZED:401');
  });
  it('registration token on a scope route sets req.registration and never req.user; no session lookup', async () => {
    for (const h of ['only', 'either'] as const) {
      calls.length = 0;
      const { v, r } = await run(h, bearer(reg));
      expect(v).toBe('allow');
      expect(r.registration).toEqual({ userId: UID });
      expect(r.user).toBeUndefined();
      expect(calls).toEqual(['user']);
    }
  });
  it('registration-only route refuses an access token and anonymous requests; either-route accepts access (no req.registration)', async () => {
    expect((await run('only', bearer(access))).v).toBe('UNAUTHORIZED:401');
    expect((await run('only', {})).v).toBe('UNAUTHORIZED:401');
    expect((await run('either', {})).v).toBe('UNAUTHORIZED:401');
    state = { role: 'student', status: 'pending_review' };
    const { v, r } = await run('either', bearer(access));
    expect(v).toBe('allow');
    expect(r.registration).toBeUndefined();
    expect((r.user as { id: string }).id).toBe(UID);
  });
  it('either-route: suspended or blocked owners are refused for both token kinds', async () => {
    for (const status of ['suspended', 'blocked']) {
      state = { role: 'student', status };
      expect((await run('either', bearer(access))).v).toBe('SESSION_REVOKED:401');
      expect((await run('either', bearer(reg))).v).toBe('UNAUTHORIZED:401');
    }
  });
  it('registration token is refused for a missing user and for an account that is no longer unverified', async () => {
    state = null;
    expect((await run('either', bearer(reg))).v).toBe('UNAUTHORIZED:401');
    for (const status of ['pending_review', 'approved', 'rejected']) {
      state = { role: 'student', status };
      expect((await run('only', bearer(reg))).v).toBe('UNAUTHORIZED:401');
    }
  });
  it('a forged token that merely claims typ registration passes the router but fails verification', async () => {
    const forged = jwt.sign({ sub: UID, typ: 'registration', scope: 'registration' }, { secret: 'x'.repeat(40), algorithm: 'HS256', expiresIn: 60, issuer: 'sakko-api', audience: 'sakko' });
    expect((await run('either', bearer(forged))).v).toBe('UNAUTHORIZED:401');
  });
  it('malformed Authorization header and a registration token in a cookie are refused', async () => {
    expect((await run('either', { authorization: `Token ${reg}` })).v).toBe('UNAUTHORIZED:401');
    const r = req({ cookies: { sakko_at: reg } }) as Record<string, unknown>;
    const c = ctx('either', r);
    expect(await verdict(jwtGuard.canActivate(c))).toBe('UNAUTHORIZED:401');
  });
  it('plain routes are untouched by RegistrationScopeGuard', async () => {
    const r = req() as Record<string, unknown>;
    expect(await verdict(regGuard.canActivate(ctx('plain', r)))).toBe('allow');
    expect(r.registration).toBeUndefined();
  });
});
