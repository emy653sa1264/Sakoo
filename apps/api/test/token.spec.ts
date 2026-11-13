import { JwtService } from '@nestjs/jwt';
import { AppError } from '../src/common/errors';
import { TokenService } from '../src/auth/token.service';

const ACCESS = 'unit-access-secret-not-real-0123456789';
const REFRESH = 'unit-refresh-secret-not-real-9876543210';
const env = { JWT_ACCESS_SECRET: ACCESS, JWT_REFRESH_SECRET: REFRESH } as never;
const raw = new JwtService();
const svc = new TokenService(new JwtService(), env);
const user = { id: '64b7f0f0f0f0f0f0f0f0f0f0', role: 'student' as const };
const SID = 'sid_abcdefghijklmnop';
const JTI = 'jti_abcdefghijklmnop';
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const now = () => Math.floor(Date.now() / 1000);
const base = { iss: 'sakko-api', aud: 'sakko' };

function sync(fn: () => unknown): AppError {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(AppError);
    return e as AppError;
  }
  throw new Error('expected a throw');
}

function expectRejected(fn: () => unknown, code: 'UNAUTHORIZED' | 'TOKEN_EXPIRED' = 'UNAUTHORIZED') {
  const e = sync(fn);
  expect(e).toMatchObject({ code, status: 401 });
  // never leaks jsonwebtoken internals
  expect(JSON.stringify([e.message, e.details])).not.toMatch(/jwt|signature|malformed|invalid|expired at|algorithm/i);
}

describe('TokenService', () => {
  it('signs HS256 access tokens with iss/aud, 15 min ttl and the documented claims', () => {
    const t = svc.signAccess(user, SID);
    const header = JSON.parse(Buffer.from(t.split('.')[0], 'base64url').toString());
    expect(header).toEqual({ alg: 'HS256', typ: 'JWT' });
    const p = raw.decode(t) as Record<string, unknown>;
    expect(p).toMatchObject({ sub: user.id, sid: SID, role: 'student', typ: 'access', iss: 'sakko-api', aud: 'sakko' });
    expect((p.exp as number) - (p.iat as number)).toBe(900);
    expect(p).not.toHaveProperty('jti');
    expect(svc.verifyAccess(t)).toEqual({ sub: user.id, sid: SID, role: 'student' });
  });

  it('signs HS256 refresh tokens with a 30 day ttl and jti', () => {
    const t = svc.signRefresh(user, SID, JTI);
    const p = raw.decode(t) as Record<string, unknown>;
    expect(p).toMatchObject({ sub: user.id, sid: SID, jti: JTI, typ: 'refresh', iss: 'sakko-api', aud: 'sakko' });
    expect((p.exp as number) - (p.iat as number)).toBe(30 * 86400);
    expect(p).not.toHaveProperty('role');
    expect(svc.verifyRefresh(t)).toEqual({ sub: user.id, sid: SID, jti: JTI });
  });

  it('exposes the access ttl for responses', () => {
    expect(TokenService.ACCESS_TTL_SECONDS).toBe(900);
  });

  it('access and refresh use separate secrets: swapped use is rejected both ways', () => {
    const access = svc.signAccess(user, SID);
    const refresh = svc.signRefresh(user, SID, JTI);
    expectRejected(() => svc.verifyRefresh(access));
    expectRejected(() => svc.verifyAccess(refresh));
  });

  it('a token with the right typ but signed with the other secret is rejected', () => {
    const forgedAccess = raw.sign({ sub: user.id, sid: SID, role: 'student', typ: 'access' }, { secret: REFRESH, expiresIn: 60, issuer: 'sakko-api', audience: 'sakko' });
    expectRejected(() => svc.verifyAccess(forgedAccess));
  });

  it('wrong typ is rejected even with the correct secret (refresh-typ under access secret and vice versa, plus a future registration typ)', () => {
    for (const typ of ['refresh', 'registration', 'ACCESS', '', undefined, 1]) {
      const t = raw.sign({ sub: user.id, sid: SID, role: 'student', typ }, { secret: ACCESS, expiresIn: 60, issuer: 'sakko-api', audience: 'sakko' });
      expectRejected(() => svc.verifyAccess(t));
    }
    for (const typ of ['access', 'registration', undefined]) {
      const t = raw.sign({ sub: user.id, sid: SID, jti: JTI, typ }, { secret: REFRESH, expiresIn: 60, issuer: 'sakko-api', audience: 'sakko' });
      expectRejected(() => svc.verifyRefresh(t));
    }
  });

  it('rejects alg:none (with and without a signature part)', () => {
    const payload = { ...base, sub: user.id, sid: SID, role: 'student', typ: 'access', exp: now() + 600 };
    const none = `${b64({ alg: 'none', typ: 'JWT' })}.${b64(payload)}.`;
    expectRejected(() => svc.verifyAccess(none));
    expectRejected(() => svc.verifyAccess(none.slice(0, -1)));
    expectRejected(() => svc.verifyAccess(`${b64({ alg: 'None', typ: 'JWT' })}.${b64(payload)}.`));
  });

  it('rejects HS512 and HS384 tokens signed with the right secret (algorithm is pinned)', () => {
    for (const algorithm of ['HS512', 'HS384'] as const) {
      const t = raw.sign({ sub: user.id, sid: SID, role: 'student', typ: 'access' }, { secret: ACCESS, algorithm, expiresIn: 60, issuer: 'sakko-api', audience: 'sakko' });
      expectRejected(() => svc.verifyAccess(t));
    }
    const r = raw.sign({ sub: user.id, sid: SID, jti: JTI, typ: 'refresh' }, { secret: REFRESH, algorithm: 'HS512', expiresIn: 60, issuer: 'sakko-api', audience: 'sakko' });
    expectRejected(() => svc.verifyRefresh(r));
  });

  it('rejects a wrong secret, wrong issuer and wrong audience', () => {
    const claims = { sub: user.id, sid: SID, role: 'student', typ: 'access' };
    expectRejected(() => svc.verifyAccess(raw.sign(claims, { secret: 'some-other-secret', expiresIn: 60, issuer: 'sakko-api', audience: 'sakko' })));
    expectRejected(() => svc.verifyAccess(raw.sign(claims, { secret: ACCESS, expiresIn: 60, issuer: 'evil', audience: 'sakko' })));
    expectRejected(() => svc.verifyAccess(raw.sign(claims, { secret: ACCESS, expiresIn: 60, issuer: 'sakko-api', audience: 'other' })));
    expectRejected(() => svc.verifyAccess(raw.sign(claims, { secret: ACCESS, expiresIn: 60 })));
  });

  it('an expired token is TOKEN_EXPIRED (401); a 3 s old expiry is inside the 5 s tolerance', () => {
    const claims = { sub: user.id, sid: SID, role: 'student', typ: 'access' };
    const old = raw.sign({ ...claims, iat: now() - 1000, exp: now() - 100 }, { secret: ACCESS, issuer: 'sakko-api', audience: 'sakko' });
    expectRejected(() => svc.verifyAccess(old), 'TOKEN_EXPIRED');
    const recent = raw.sign({ ...claims, exp: now() - 3 }, { secret: ACCESS, issuer: 'sakko-api', audience: 'sakko' });
    expect(svc.verifyAccess(recent).sub).toBe(user.id);
    const justOver = raw.sign({ ...claims, exp: now() - 8 }, { secret: ACCESS, issuer: 'sakko-api', audience: 'sakko' });
    expectRejected(() => svc.verifyAccess(justOver), 'TOKEN_EXPIRED');
    const oldRefresh = raw.sign({ sub: user.id, sid: SID, jti: JTI, typ: 'refresh', exp: now() - 100 }, { secret: REFRESH, issuer: 'sakko-api', audience: 'sakko' });
    expectRejected(() => svc.verifyRefresh(oldRefresh), 'TOKEN_EXPIRED');
  });

  it('an expired token of the wrong typ is a plain UNAUTHORIZED, not TOKEN_EXPIRED', () => {
    const t = raw.sign({ sub: user.id, sid: SID, role: 'student', typ: 'registration', exp: now() - 100 }, { secret: ACCESS, issuer: 'sakko-api', audience: 'sakko' });
    expectRejected(() => svc.verifyAccess(t));
  });

  it('rejects a token without exp', () => {
    const t = raw.sign({ sub: user.id, sid: SID, role: 'student', typ: 'access' }, { secret: ACCESS, issuer: 'sakko-api', audience: 'sakko' });
    expectRejected(() => svc.verifyAccess(t));
  });

  it('rejects a tampered payload or signature', () => {
    const t = svc.signAccess(user, SID);
    const [h, p, s] = t.split('.');
    const payload = JSON.parse(Buffer.from(p, 'base64url').toString());
    const forged = `${h}.${b64({ ...payload, role: 'super_admin' })}.${s}`;
    expectRejected(() => svc.verifyAccess(forged));
    expectRejected(() => svc.verifyAccess(`${h}.${p}.${s.slice(0, -2)}AA`));
    expectRejected(() => svc.verifyAccess(`${h}.${p}`));
  });

  it('rejects tokens with missing or malformed claims', () => {
    const opts = { secret: ACCESS, expiresIn: 60, issuer: 'sakko-api', audience: 'sakko' };
    const full = { sub: user.id, sid: SID, role: 'student', typ: 'access' };
    for (const drop of ['sub', 'sid', 'role', 'typ']) {
      const c = { ...full } as Record<string, unknown>;
      delete c[drop];
      expectRejected(() => svc.verifyAccess(raw.sign(c, opts)));
    }
    expectRejected(() => svc.verifyAccess(raw.sign({ ...full, sub: 5 }, opts)));
    expectRejected(() => svc.verifyAccess(raw.sign({ ...full, sid: { $ne: 1 } }, opts)));
    expectRejected(() => svc.verifyAccess(raw.sign({ ...full, role: 'overlord' }, opts)));
    const r = { sub: user.id, sid: SID, jti: JTI, typ: 'refresh' };
    const ropts = { ...opts, secret: REFRESH };
    for (const drop of ['sub', 'sid', 'jti', 'typ']) {
      const c = { ...r } as Record<string, unknown>;
      delete c[drop];
      expectRejected(() => svc.verifyRefresh(raw.sign(c, ropts)));
    }
  });

  it.each([undefined, null, '', 'garbage', 'a.b.c', 'a.b', '....', 5, {}, 'x'.repeat(10_000)])('garbage input %p is UNAUTHORIZED without leaking', (g) => {
    expectRejected(() => svc.verifyAccess(g as never));
    expectRejected(() => svc.verifyRefresh(g as never));
  });

  it('refuses to be constructed with identical access and refresh secrets', () => {
    expect(() => new TokenService(new JwtService(), { JWT_ACCESS_SECRET: 'same', JWT_REFRESH_SECRET: 'same' } as never)).toThrow();
  });
});
