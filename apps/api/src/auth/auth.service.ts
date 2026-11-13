import { Injectable, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuditService } from '../audit/audit.service';
import { AppError } from '../common/errors';
import { ipBucket } from '../common/ip';
import { isValidIranMobile, isValidIranianNationalId, normalizeDigits } from '../common/input-rules';
import { RateLimiter } from '../redis/rate-limiter';
import type { AccountStatus, Role } from '../users/account-status';
import { UsersService } from '../users/users.service';
import { AuthTransport, type AuthResponse } from './auth-transport';
import { OtpService } from './otp.service';
import { PasswordService } from './password.service';

/** Failures (never successes) per IP+national ID and per national ID. A locked identity is refused even with the right password. */
export const LOGIN_IP_NID_LIMIT = { limit: 10, windowSeconds: 15 * 60 } as const;
export const LOGIN_NID_LIMIT = { limit: 20, windowSeconds: 60 * 60 } as const;
const MAX_PASSWORD_LENGTH = 128;
/** Fed to the dummy verify when the submitted password cannot be verified at all (empty/too long), so timing matches. */
const PLACEHOLDER_PASSWORD = 'x-placeholder-password';

/** Statuses that may receive a login code. unverified, suspended and blocked get an undeliverable one. */
const LOGIN_ELIGIBLE: ReadonlySet<AccountStatus> = new Set<AccountStatus>(['pending_review', 'approved', 'rejected']);

interface LoginSubject {
  id: string;
  role: Role;
  status: AccountStatus;
  firstName?: string;
  lastName?: string;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly users: UsersService,
    private readonly passwords: PasswordService,
    private readonly otp: OtpService,
    private readonly limiter: RateLimiter,
    private readonly transport: AuthTransport,
    private readonly audit: AuditService,
  ) {}

  async login(req: Request, res: Response, body: { nationalId: string; password: string }): Promise<AuthResponse> {
    const ip = ipBucket(req.ip);
    const nid = normalizeDigits(String(body.nationalId));
    const password = String(body.password);
    const nidValid = isValidIranianNationalId(nid);
    const passwordValid = password.length > 0 && password.length <= MAX_PASSWORD_LENGTH;
    // A malformed national ID must not mint unbounded Redis keys or poison a shared bucket: it counts against the IP only.
    const ipKey = `login:${ip}:${nidValid ? nid : 'invalid'}`;
    const nidKey = nidValid ? `login:nid:${nid}` : null;

    // 1. Lockout BEFORE any credential work (and before any DB read).
    const [ipLock, nidLock] = await Promise.all([
      this.limiter.peek(ipKey, LOGIN_IP_NID_LIMIT.limit),
      nidKey ? this.limiter.peek(nidKey, LOGIN_NID_LIMIT.limit) : Promise.resolve({ blocked: false, retryAfterSeconds: 0 }),
    ]);
    if (ipLock.blocked || nidLock.blocked) {
      throw new AppError('LOGIN_LOCKED', 429, { retryAfterSeconds: Math.max(ipLock.retryAfterSeconds, nidLock.retryAfterSeconds) });
    }

    // 2. Exactly one argon2 verification on every path (real hash or dummy), so timing does not reveal the account.
    const user = nidValid && passwordValid ? await this.users.findAuthByNationalId(nid) : null;
    let ok = false;
    if (user) {
      ok = await this.passwords.verify(user.passwordHash, password);
    } else {
      await this.passwords.verifyAgainstDummy(passwordValid ? password : PLACEHOLDER_PASSWORD);
    }
    if (!user || !ok) {
      await this.recordLoginFailure(ipKey, nidKey);
      throw new AppError('AUTH_INVALID_CREDENTIALS', 401);
    }

    // 3. Only now (password proven) may the account state be revealed.
    await this.assertMayLogin(req, user, 'password');

    // Success does not reset the failure counters: they expire on their own.
    if (this.passwords.needsRehash(user.passwordHash)) await this.rehash(user.id, user.passwordHash, password);
    return this.completeLogin(req, res, user, 'password');
  }

  async otpRequest(req: Request, mobile: string): Promise<{ expiresInSeconds: number; resendAfterSeconds: number }> {
    if (!isValidIranMobile(mobile)) throw new AppError('VALIDATION_FAILED', 400, { fields: ['mobile'] });
    const user = await this.users.findByMobile(mobile);
    // Unknown and ineligible mobiles run the identical limiter/cooldown/storage path; only the SMS is skipped.
    const deliver = !!user && LOGIN_ELIGIBLE.has(user.status);
    return this.otp.request(mobile, 'login', { ip: req.ip, deliver });
  }

  async otpVerify(req: Request, res: Response, body: { mobile: string; code: string }): Promise<AuthResponse> {
    const valid = await this.otp.verify(body.mobile, 'login', body.code, { ip: req.ip });
    if (!valid) throw new AppError('AUTH_INVALID_OTP', 401);
    const user = await this.users.findByMobile(body.mobile);
    if (!user) throw new AppError('AUTH_INVALID_OTP', 401);
    await this.assertMayLogin(req, user, 'otp');
    return this.completeLogin(req, res, user, 'otp');
  }

  private async assertMayLogin(req: Request, user: LoginSubject, method: 'password' | 'otp'): Promise<void> {
    if (user.status === 'suspended' || user.status === 'blocked') {
      await this.audit.record({
        actorId: user.id,
        actorRole: user.role,
        action: 'auth.login_blocked_account',
        targetType: 'user',
        targetId: user.id,
        meta: { method, status: user.status },
        ip: req.ip,
      });
      throw new AppError(user.status === 'suspended' ? 'ACCOUNT_SUSPENDED' : 'ACCOUNT_BLOCKED', 403);
    }
    if (user.status === 'unverified') throw new AppError('ACCOUNT_UNVERIFIED', 403);
  }

  private async completeLogin(req: Request, res: Response, user: LoginSubject, method: 'password' | 'otp'): Promise<AuthResponse> {
    await this.users.touchLastLogin(user.id);
    const session = await this.transport.issueSession(res, req, {
      id: user.id,
      role: user.role,
      status: user.status,
      firstName: user.firstName,
      lastName: user.lastName,
    });
    await this.audit.record({
      actorId: user.id,
      actorRole: user.role,
      action: 'auth.login',
      targetType: 'user',
      targetId: user.id,
      meta: { method },
      ip: req.ip,
    });
    return session;
  }

  /** Counts a failed attempt on both counters and audits (once) the moment a counter reaches its limit. */
  private async recordLoginFailure(ipKey: string, nidKey: string | null): Promise<void> {
    const a = await this.limiter.hit(ipKey, LOGIN_IP_NID_LIMIT.limit, LOGIN_IP_NID_LIMIT.windowSeconds);
    const b = nidKey ? await this.limiter.hit(nidKey, LOGIN_NID_LIMIT.limit, LOGIN_NID_LIMIT.windowSeconds) : null;
    const fresh: string[] = [];
    if (a.allowed && a.remaining === 0) fresh.push('ip_nid'); // the hit that made the count reach the limit
    if (b && b.allowed && b.remaining === 0) fresh.push('nid');
    for (const scope of fresh) {
      // meta carries the scope only: never the national ID, the ip or their combination
      await this.audit.record({ actorId: null, actorRole: null, action: 'auth.login_locked', targetType: 'auth', targetId: null, meta: { scope } });
    }
  }

  /** Best effort: the login already succeeded, an outdated hash is upgraded on the next chance. */
  private async rehash(id: string, oldHash: string, password: string): Promise<void> {
    try {
      await this.users.replacePasswordHash(id, oldHash, await this.passwords.hash(password));
    } catch (err) {
      this.logger.warn(`password rehash skipped: ${err instanceof Error ? err.constructor.name : typeof err}`);
    }
  }
}
