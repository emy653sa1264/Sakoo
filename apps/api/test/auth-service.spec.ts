import type { Request, Response } from 'express';
import { AuthService } from '../src/auth/auth.service';
import { AppError } from '../src/common/errors';
import type { AccountStatus } from '../src/users/account-status';

const NID = '0499370899'; // valid checksum
const MOBILE = '09123456789';

function setup(opts: { status?: AccountStatus | null; passwordOk?: boolean; blocked?: boolean; reached?: boolean[] } = {}) {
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
  const limiter = {
    reserve: jest.fn(async (entries: { key: string }[]) => (calls.push('reserve'), {
      blocked: !!opts.blocked,
      retryAfterSeconds: opts.blocked ? 77 : 0,
      reachedLimit: opts.reached ?? entries.map(() => false),
    })),
    refund: jest.fn(async (_keys: string[]) => void calls.push('refund')),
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

  it('the atomic reservation happens before ANY credential or database work, and a locked identity is refused with the retry time', async () => {
    const t = setup({ status: 'approved', passwordOk: true, blocked: true });
    const e = await err(t.svc.login(req(), res, { nationalId: NID, password: 'right' }));
    expect(e).toMatchObject({ code: 'LOGIN_LOCKED', status: 429, details: { retryAfterSeconds: 77 } });
    expect(t.calls).toEqual(['reserve']);
    expect(t.users.findAuthByNationalId).not.toHaveBeenCalled();
    expect(t.passwords.verify).not.toHaveBeenCalled();
    expect(t.limiter.refund).not.toHaveBeenCalled(); // a refused attempt holds no reservation
  });

  it('reserves login:{ip}:{nid} (10/15 min) and login:nid:{nid} (20/1 h) with a normalised ip, in ONE call', async () => {
    const t = setup({ status: null });
    await err(t.svc.login(req('::ffff:198.51.100.9'), res, { nationalId: '۰۴۹۹۳۷۰۸۹۹', password: 'x' }));
    expect(t.limiter.reserve.mock.calls).toEqual([
      [[{ key: `login:198.51.100.9:${NID}`, limit: 10, windowSeconds: 900 }, { key: `login:nid:${NID}`, limit: 20, windowSeconds: 3600 }]],
    ]);
  });

  it('a malformed national ID reserves the ip-only key', async () => {
    const t = setup({ status: null });
    await err(t.svc.login(req('203.0.113.5'), res, { nationalId: 'garbage', password: 'x' }));
    expect(t.limiter.reserve.mock.calls[0][0]).toEqual([{ key: 'login:203.0.113.5:invalid', limit: 10, windowSeconds: 900 }]);
  });

  it('a failed credential keeps its reservation (no refund); a correct password refunds both keys', async () => {
    const bad = setup({ status: 'approved', passwordOk: false });
    await err(bad.svc.login(req(), res, { nationalId: NID, password: 'x' }));
    expect(bad.limiter.refund).not.toHaveBeenCalled();
    const good = setup({ status: 'approved', passwordOk: true });
    await good.svc.login(req('203.0.113.5'), res, { nationalId: NID, password: 'right' });
    expect(good.limiter.refund).toHaveBeenCalledWith([`login:203.0.113.5:${NID}`, `login:nid:${NID}`]);
  });

  it('correct password but suspended account still refunds (only wrong credentials count)', async () => {
    const t = setup({ status: 'suspended', passwordOk: true });
    await err(t.svc.login(req(), res, { nationalId: NID, password: 'right' }));
    expect(t.limiter.refund).toHaveBeenCalledTimes(1);
  });

  it('an infrastructure failure after the reservation refunds it and rethrows', async () => {
    const t = setup({ status: 'approved' });
    t.users.findAuthByNationalId.mockRejectedValue(new AppError('SERVICE_UNAVAILABLE', 503));
    expect(await err(t.svc.login(req(), res, { nationalId: NID, password: 'x' }))).toMatchObject({ status: 503 });
    expect(t.limiter.refund).toHaveBeenCalledTimes(1);
  });

  it('a failing refund never fails an otherwise good login', async () => {
    const t = setup({ status: 'approved', passwordOk: true });
    t.limiter.refund.mockRejectedValue(new AppError('SERVICE_UNAVAILABLE', 503));
    await expect(t.svc.login(req(), res, { nationalId: NID, password: 'right' })).resolves.toBeDefined();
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
    expect(t.audit.record.mock.calls).toEqual([[expect.objectContaining({ action: 'auth.login_blocked_account', meta: { method: 'password', status }, ip: '203.0.113.5' })]]);
    expect(t.calls.indexOf('verify')).toBeGreaterThanOrEqual(0);
  });

  it('audits the lock only for the failure whose reservation reached a limit, meta {scope} and nothing else', async () => {
    const ipOnly = setup({ status: null, reached: [true, false] });
    await err(ipOnly.svc.login(req(), res, { nationalId: NID, password: 'x' }));
    expect(ipOnly.audit.record.mock.calls).toEqual([[{ actorId: null, actorRole: null, action: 'auth.login_locked', targetType: 'auth', targetId: null, meta: { scope: 'ip_nid' } }]]);
    const nidOnly = setup({ status: null, reached: [false, true] });
    await err(nidOnly.svc.login(req(), res, { nationalId: NID, password: 'x' }));
    expect(nidOnly.audit.record.mock.calls[0][0]).toMatchObject({ meta: { scope: 'nid' } });
    const none = setup({ status: null });
    await err(none.svc.login(req(), res, { nationalId: NID, password: 'x' }));
    expect(none.audit.record).not.toHaveBeenCalled();
    // reaching the limit with a CORRECT password is not a failure: no lock audit (and the reservation is refunded)
    const ok = setup({ status: 'approved', passwordOk: true, reached: [true, true] });
    await ok.svc.login(req(), res, { nationalId: NID, password: 'right' });
    expect(ok.audit.record.mock.calls.map((c) => c[0].action)).toEqual(['auth.login']);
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
    expect(t.otp.request).toHaveBeenCalledWith(MOBILE, 'login', { ip: '::ffff:198.51.100.9', deliver, onSendError: expect.any(Function) });
  });

  it('a malformed mobile is VALIDATION_FAILED before any lookup', async () => {
    const t = setup();
    expect(await err(t.svc.otpRequest(req(), '0912'))).toMatchObject({ code: 'VALIDATION_FAILED', status: 400 });
    expect(t.users.findByMobile).not.toHaveBeenCalled();
  });
});

describe('AuthService.otpRequest delivery failures', () => {
  it('passes an onSendError hook so OtpService answers the same 202 and keeps the cooldown', async () => {
    const t = setup({ status: 'approved' });
    await t.svc.otpRequest(req(), MOBILE);
    const ctx = (t.otp.request.mock.calls[0] as unknown as [string, string, { onSendError: (e: unknown) => void }])[2];
    expect(typeof ctx.onSendError).toBe('function');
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
