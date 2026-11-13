import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import express from 'express';
import request from 'supertest';
import { AppError } from '../src/common/errors';
import { AuthTransport } from '../src/auth/auth-transport';
import { Public } from '../src/auth/decorators/public.decorator';
import { JwtAuthGuard } from '../src/auth/guards/jwt-auth.guard';
import type { SessionStore } from '../src/auth/session.store';
import { TokenService } from '../src/auth/token.service';
import type { UsersService } from '../src/users/users.service';

const env = { JWT_ACCESS_SECRET: 'unit-access-secret-aaaaaaaaaaaaaaaa', JWT_REFRESH_SECRET: 'unit-refresh-secret-bbbbbbbbbbbbbbbb' } as never;
const tokens = new TokenService(new JwtService(), env);
const SID = 'S'.repeat(32);

function build(opts: { sessionActive?: boolean; state?: { role: string; status: string } | null } = {}) {
  const calls: string[] = [];
  const sessions = {
    isActive: async () => (calls.push('session'), opts.sessionActive ?? true),
  } as unknown as SessionStore;
  const users = {
    getAuthState: async () => (calls.push('user'), opts.state === undefined ? { role: 'student', status: 'approved' } : opts.state),
  } as unknown as UsersService;
  const guard = new JwtAuthGuard(new Reflector(), tokens, sessions, users);
  return { guard, calls };
}

function ctx(req: Record<string, unknown>, pub = false): ExecutionContext {
  class C {
    @(pub ? Public() : () => undefined)
    handler() {}
  }
  return {
    getHandler: () => C.prototype.handler,
    getClass: () => C,
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
}

const access = tokens.signAccess({ id: 'u1', role: 'student' }, SID);
const req = (over: Record<string, unknown> = {}) => ({ method: 'GET', headers: {}, cookies: {}, ...over });

async function codeOf(p: Promise<unknown>): Promise<string> {
  const e = await p.then(() => null, (x: unknown) => x);
  expect(e).toBeInstanceOf(AppError);
  return `${(e as AppError).code}:${(e as AppError).status}`;
}

describe('JwtAuthGuard (fakes)', () => {
  it('@Public skips everything', async () => {
    const { guard, calls } = build();
    await expect(guard.canActivate(ctx(req(), true))).resolves.toBe(true);
    expect(calls).toEqual([]);
  });

  it('attaches req.user with role and status from the DB, not the token', async () => {
    const { guard } = build({ state: { role: 'users_admin', status: 'pending_review' } });
    const r = req({ headers: { authorization: `Bearer ${access}` } });
    await guard.canActivate(ctx(r));
    expect(r).toMatchObject({ user: { id: 'u1', role: 'users_admin', sid: SID, status: 'pending_review' } });
  });

  it('suspended or blocked or missing user is SESSION_REVOKED; revoked session is SESSION_REVOKED', async () => {
    for (const status of ['suspended', 'blocked']) {
      const { guard } = build({ state: { role: 'student', status } });
      expect(await codeOf(guard.canActivate(ctx(req({ headers: { authorization: `Bearer ${access}` } }))))).toBe('SESSION_REVOKED:401');
    }
    expect(await codeOf(build({ state: null }).guard.canActivate(ctx(req({ headers: { authorization: `Bearer ${access}` } }))))).toBe('SESSION_REVOKED:401');
    expect(await codeOf(build({ sessionActive: false }).guard.canActivate(ctx(req({ headers: { authorization: `Bearer ${access}` } }))))).toBe('SESSION_REVOKED:401');
  });

  it('both the session and the user are re-checked on every request', async () => {
    const { guard, calls } = build();
    for (let i = 0; i < 3; i++) await guard.canActivate(ctx(req({ headers: { authorization: `Bearer ${access}` } })));
    expect(calls).toEqual(['session', 'user', 'session', 'user', 'session', 'user']);
  });

  it('cookie-authenticated unsafe methods need x-requested-with: sakko-web (checked before any store lookup)', async () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const { guard, calls } = build();
      expect(await codeOf(guard.canActivate(ctx(req({ method, cookies: { sakko_at: access } }))))).toBe('CSRF_HEADER_REQUIRED:403');
      expect(calls).toEqual([]);
      const ok = req({ method, cookies: { sakko_at: access }, headers: { 'x-requested-with': 'sakko-web' } });
      await expect(guard.canActivate(ctx(ok))).resolves.toBe(true);
    }
  });

  it('safe methods with a cookie and any method with a bearer need no header', async () => {
    const { guard } = build();
    for (const method of ['GET', 'HEAD', 'OPTIONS']) await guard.canActivate(ctx(req({ method, cookies: { sakko_at: access } })));
    await guard.canActivate(ctx(req({ method: 'POST', headers: { authorization: `Bearer ${access}` } })));
  });

  it('the bearer header takes precedence: a bad header is never rescued by a valid cookie', async () => {
    const { guard } = build();
    expect(await codeOf(guard.canActivate(ctx(req({ headers: { authorization: 'Bearer nope' }, cookies: { sakko_at: access } }))))).toBe('UNAUTHORIZED:401');
    expect(await codeOf(guard.canActivate(ctx(req({ headers: { authorization: 'Basic abc' }, cookies: { sakko_at: access } }))))).toBe('UNAUTHORIZED:401');
  });

  it('no token is UNAUTHORIZED; non-string cookie values are ignored', async () => {
    const { guard } = build();
    expect(await codeOf(guard.canActivate(ctx(req())))).toBe('UNAUTHORIZED:401');
    expect(await codeOf(guard.canActivate(ctx(req({ cookies: { sakko_at: { a: 1 } } }))))).toBe('UNAUTHORIZED:401');
  });
});

describe('AuthTransport cookies (fakes)', () => {
  const sessions = {} as SessionStore;
  const user = { id: 'u1', role: 'student' as const, status: 'approved' as const };
  const appFor = (nodeEnv: string) => {
    const t = new AuthTransport(tokens, sessions, { NODE_ENV: nodeEnv } as never);
    const app = express();
    app.post('/deliver', (rq, rs) => void rs.json(t.deliver(rs, rq, user, SID, 'j'.repeat(24))));
    app.post('/clear', (_rq, rs) => (t.clearSession(rs), void rs.json({})));
    return app;
  };
  const attrs = (c: string) => c.split(';').map((x) => x.trim());
  const cookies = (r: request.Response) => r.headers['set-cookie'] as unknown as string[];

  it('web: HttpOnly SameSite=Strict cookies with exact Path/Max-Age, tokens absent from the body', async () => {
    const r = await request(appFor('test')).post('/deliver').set('x-sakko-client', 'web').expect(200);
    const [at, rt] = [cookies(r).find((c) => c.startsWith('sakko_at='))!, cookies(r).find((c) => c.startsWith('sakko_rt='))!];
    expect(attrs(at)).toEqual(expect.arrayContaining(['Path=/api', 'Max-Age=2592000', 'HttpOnly', 'SameSite=Strict']));
    expect(attrs(rt)).toEqual(expect.arrayContaining(['Path=/api/auth', 'Max-Age=2592000', 'HttpOnly', 'SameSite=Strict']));
    expect(attrs(at)).not.toContain('Secure');
    expect(r.body).not.toHaveProperty('accessToken');
    expect(r.body).not.toHaveProperty('refreshToken');
    expect(r.body.expiresIn).toBe(900);
  });

  it('production adds Secure', async () => {
    const r = await request(appFor('production')).post('/deliver').set('x-sakko-client', 'web').expect(200);
    for (const c of cookies(r)) expect(attrs(c)).toContain('Secure');
  });

  it('non-web: tokens in the body, no cookies', async () => {
    const r = await request(appFor('test')).post('/deliver').expect(200);
    expect(r.headers['set-cookie']).toBeUndefined();
    expect(tokens.verifyAccess(r.body.accessToken).sid).toBe(SID);
    expect(tokens.verifyRefresh(r.body.refreshToken).jti).toBe('j'.repeat(24));
  });

  it('clearSession expires both cookies on their original paths', async () => {
    const r = await request(appFor('production')).post('/clear').expect(200);
    const [at, rt] = [cookies(r).find((c) => c.startsWith('sakko_at='))!, cookies(r).find((c) => c.startsWith('sakko_rt='))!];
    expect(attrs(at)).toEqual(expect.arrayContaining(['Path=/api', 'HttpOnly', 'Secure', 'SameSite=Strict']));
    expect(attrs(rt)).toEqual(expect.arrayContaining(['Path=/api/auth', 'HttpOnly', 'Secure', 'SameSite=Strict']));
    expect(at).toMatch(/1970/);
    expect(rt).toMatch(/1970/);
  });
});
