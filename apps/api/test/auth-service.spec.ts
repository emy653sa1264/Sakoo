import type { Request, Response } from 'express';
import { AuthService } from '../src/auth/auth.service';
import { AppError } from '../src/common/errors';
import type { AccountStatus } from '../src/users/account-status';

const NID = '0499370899'; // valid checksum
const MOBILE = '09123456789';

function setup(opts: { status?: AccountStatus | null; passwordOk?: boolean; blocked?: boolean; count?: { ip: number; nid: number } } = {}) {
  const calls: string[] = [];
  const user =
    opts.status === null
      ? null
      : { id: '64b7f0f0f0f0f0f0f0f0f0f0', role: 'student' as const, status: opts.status ?? 'approved', passwordHash: 'H', firstName: 'A', lastName: 'B', mobile: MOBILE };
  const users = {
    findAuthByNationalId: jest.fn(async () => (calls.push('find'), user)),
    findByMobile: jest.fn(async () => user),
    touchLastLogin: jest.fn(async () => true),
    replacePasswordHash: jest.fn(async () => true),
  };
  const passwords = {
    verify: jest.fn(async () => (calls.push('verify'), opts.passwordOk ?? false)),
    verifyAgainstDummy: jest.fn(async () => (calls.push('dummy'), false)),
    needsRehash: jest.fn(() => false),
    hash: jest.fn(async () => 'NEW'),
  };
  const otp = { request: jest.fn(async () => ({ expiresInSeconds: 120, resendAfterSeconds: 60 })), verify: jest.fn(async () => true) };
  const counts = opts.count ?? { ip: 1, nid: 1 };
  const limiter = {
    peek: jest.fn(async () => (calls.push('peek'), { blocked: !!opts.blocked, retryAfterSeconds: opts.blocked ? 77 : 0 })),
    hit: jest.fn(async (key: string, limit: number) => {
      calls.push('hit');
      const n = key.startsWith('login:nid:') ? counts.nid : counts.ip;
      return { allowed: n <= limit, remaining: Math.max(0, limit - n), retryAfterSeconds: 5 };
    }),
  };
  const transport = { issueSession: jest.fn(async (_r: unknown, _q: unknown, u: { id: string }) => ({ expiresIn: 900, user: u })) };
  const audit = { record: jest.fn(async (_e: Record<string, unknown>) => undefined) };
  const svc = new AuthService(users as never, passwords as never, otp as never, limiter as never, transport as never, audit as never);
  return { svc, users, passwords, otp, limiter, transport, audit, calls };
}
const req = (ip = '203.0.113.5') => ({ ip, headers: {} }) as unknown as Request;
const res = {} as Response;
const err = async (p: Promise<unknown>) => p.then(() => null, (e: unknown) => e as AppError);

describe('AuthService.login', () => {
  it('unknown user and wrong password run exactly one argon2 verification each and give the same error', async () => {
    const unknown = setup({ status: null });
    const wrong = setup({ status: 'approved', passwordOk: false });
    const e1 = await err(unknown.svc.login(req(), res, { nationalId: NID, password: 'x' }));
    const e2 = await err(wrong.svc.login(req(), res, { nationalId: NID, password: 'x' }));
    expect(e1).toMatchObject({ code: 'AUTH_INVALID_CREDENTIALS', status: 401 });
    expect(e2).toMatchObject({ code: 'AUTH_INVALID_CREDENTIALS', status: 401 });
    expect(unknown.passwords.verifyAgainstDummy).toHaveBeenCalledTimes(1);
    expect(unknown.passwords.verify).not.toHaveBeenCalled();
    expect(wrong.passwords.verify).toHaveBeenCalledTimes(1);
    expect(wrong.passwords.verifyAgainstDummy).not.toHaveBeenCalled();
  });

  it('invalid shape (bad checksum, empty, too long) never reaches the database but still does one dummy verification and 401', async () => {
    for (const body of [
      { nationalId: '1234567890', password: 'x' },
      { nationalId: NID, password: '' },
      { nationalId: NID, password: 'p'.repeat(129) },
    ]) {
      const t = setup({ status: 'approved', passwordOk: true });
      expect(await err(t.svc.login(req(), res, body))).toMatchObject({ code: 'AUTH_INVALID_CREDENTIALS', status: 401 });
      expect(t.users.findAuthByNationalId).not.toHaveBeenCalled();
      expect(t.passwords.verifyAgainstDummy).toHaveBeenCalledTimes(1);
      expect(t.passwords.verify).not.toHaveBeenCalled();
    }
  });

  it('the lockout peek happens before ANY credential or database work, and a locked identity is refused with the retry time', async () => {
    const t = setup({ status: 'approved', passwordOk: true, blocked: true });
    const e = await err(t.svc.login(req(), res, { nationalId: NID, password: 'right' }));
    expect(e).toMatchObject({ code: 'LOGIN_LOCKED', status: 429, details: { retryAfterSeconds: 77 } });
    expect(t.calls).toEqual(['peek', 'peek']);
    expect(t.users.findAuthByNationalId).not.toHaveBeenCalled();
    expect(t.passwords.verify).not.toHaveBeenCalled();
    expect(t.limiter.hit).not.toHaveBeenCalled();
  });

  it('uses the failure keys login:{ip}:{nid} (10/15 min) and login:nid:{nid} (20/1 h) with a normalised ip', async () => {
    const t = setup({ status: null });
    await err(t.svc.login(req('::ffff:198.51.100.9'), res, { nationalId: '۰۴۹۹۳۷۰۸۹۹', password: 'x' }));
    expect(t.limiter.peek.mock.calls).toEqual([[`login:198.51.100.9:${NID}`, 10], [`login:nid:${NID}`, 20]]);
    expect(t.limiter.hit.mock.calls).toEqual([
      [`login:198.51.100.9:${NID}`, 10, 900],
      [`login:nid:${NID}`, 20, 3600],
    ]);
  });

  it('correct password does not touch the failure counters (success is never counted)', async () => {
    const t = setup({ status: 'approved', passwordOk: true });
    await t.svc.login(req(), res, { nationalId: NID, password: 'right' });
    expect(t.limiter.hit).not.toHaveBeenCalled();
  });

  it('status is only revealed after the password: suspended + wrong password is the generic 401 and writes no audit row', async () => {
    const t = setup({ status: 'suspended', passwordOk: false });
    expect(await err(t.svc.login(req(), res, { nationalId: NID, password: 'x' }))).toMatchObject({ code: 'AUTH_INVALID_CREDENTIALS' });
    expect(t.audit.record).not.toHaveBeenCalled();
    expect(t.transport.issueSession).not.toHaveBeenCalled();
  });

  it.each([
    ['suspended', 'ACCOUNT_SUSPENDED'],
    ['blocked', 'ACCOUNT_BLOCKED'],
    ['unverified', 'ACCOUNT_UNVERIFIED'],
  ] as const)('%s with the right password: 403 %s, no session, no lastLoginAt', async (status, code) => {
    const t = setup({ status, passwordOk: true });
    expect(await err(t.svc.login(req(), res, { nationalId: NID, password: 'right' }))).toMatchObject({ code, status: 403 });
    expect(t.transport.issueSession).not.toHaveBeenCalled();
    expect(t.users.touchLastLogin).not.toHaveBeenCalled();
    expect(t.calls.indexOf('verify')).toBeGreaterThanOrEqual(0);
  });

  it('audits the lock exactly when a counter reaches its limit, with meta {scope} and nothing else', async () => {
    const t = setup({ status: null, count: { ip: 10, nid: 5 } });
    await err(t.svc.login(req(), res, { nationalId: NID, password: 'x' }));
    expect(t.audit.record.mock.calls).toEqual([[{ actorId: null, actorRole: null, action: 'auth.login_locked', targetType: 'auth', targetId: null, meta: { scope: 'ip_nid' } }]]);
    const below = setup({ status: null, count: { ip: 9, nid: 19 } });
    await err(below.svc.login(req(), res, { nationalId: NID, password: 'x' }));
    expect(below.audit.record).not.toHaveBeenCalled();
    const past = setup({ status: null, count: { ip: 11, nid: 21 } });
    await err(past.svc.login(req(), res, { nationalId: NID, password: 'x' }));
    expect(past.audit.record).not.toHaveBeenCalled(); // already locked earlier: not re-audited
  });

  it('success audits auth.login with meta {method:"password"} only', async () => {
    const t = setup({ status: 'approved', passwordOk: true });
    await t.svc.login(req(), res, { nationalId: NID, password: 'right' });
    expect(t.audit.record.mock.calls[0][0]).toMatchObject({ action: 'auth.login', meta: { method: 'password' }, actorId: '64b7f0f0f0f0f0f0f0f0f0f0' });
  });

  it('rehashes an outdated hash with the verified password', async () => {
    const t = setup({ status: 'approved', passwordOk: true });
    t.passwords.needsRehash.mockReturnValue(true);
    await t.svc.login(req(), res, { nationalId: NID, password: 'right' });
    expect(t.users.replacePasswordHash).toHaveBeenCalledWith('64b7f0f0f0f0f0f0f0f0f0f0', 'H', 'NEW');
  });
});

describe('AuthService.otpRequest', () => {
  it.each([
    ['approved', true],
    ['pending_review', true],
    ['rejected', true],
    ['unverified', false],
    ['suspended', false],
    ['blocked', false],
    [null, false],
  ] as const)('status %s -> deliver=%s, same limiter path and normalised ip handed to OtpService', async (status, deliver) => {
    const t = setup({ status });
    const out = await t.svc.otpRequest(req('::ffff:198.51.100.9'), MOBILE);
    expect(out).toEqual({ expiresInSeconds: 120, resendAfterSeconds: 60 });
    expect(t.otp.request).toHaveBeenCalledWith(MOBILE, 'login', { ip: '::ffff:198.51.100.9', deliver });
  });

  it('a malformed mobile is VALIDATION_FAILED before any lookup', async () => {
    const t = setup();
    expect(await err(t.svc.otpRequest(req(), '0912'))).toMatchObject({ code: 'VALIDATION_FAILED', status: 400 });
    expect(t.users.findByMobile).not.toHaveBeenCalled();
  });
});

describe('AuthService.otpVerify', () => {
  it('a false verify is the generic AUTH_INVALID_OTP and never looks the user up', async () => {
    const t = setup();
    t.otp.verify.mockResolvedValue(false);
    expect(await err(t.svc.otpVerify(req(), res, { mobile: MOBILE, code: '1' }))).toMatchObject({ code: 'AUTH_INVALID_OTP', status: 401 });
    expect(t.users.findByMobile).not.toHaveBeenCalled();
  });

  it('a valid code for a vanished user is the same generic 401', async () => {
    const t = setup({ status: null });
    expect(await err(t.svc.otpVerify(req(), res, { mobile: MOBILE, code: '1' }))).toMatchObject({ code: 'AUTH_INVALID_OTP', status: 401 });
  });

  it('passes the purpose "login" and the ip to OtpService.verify', async () => {
    const t = setup({ status: 'approved' });
    await t.svc.otpVerify(req('203.0.113.5'), res, { mobile: MOBILE, code: '123456' });
    expect(t.otp.verify).toHaveBeenCalledWith(MOBILE, 'login', '123456', { ip: '203.0.113.5' });
    expect(t.audit.record.mock.calls[0][0]).toMatchObject({ action: 'auth.login', meta: { method: 'otp' } });
  });
});
