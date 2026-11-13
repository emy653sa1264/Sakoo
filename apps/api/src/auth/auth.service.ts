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

    // 1. ATOMIC reservation on both lock counters BEFORE any DB or argon2 work: a parallel burst can never get more
    //    than `limit` attempts through. A locked identity is refused even with the correct password.
    const entries = [{ key: ipKey, ...LOGIN_IP_NID_LIMIT }, ...(nidKey ? [{ key: nidKey, ...LOGIN_NID_LIMIT }] : [])];
    const reservation = await this.limiter.reserve(entries);
    if (reservation.blocked) throw new AppError('LOGIN_LOCKED', 429, { retryAfterSeconds: reservation.retryAfterSeconds });

    // Failures-only: the reservation is given back unless the credentials turned out to be wrong.
    let credentialFailure = false;
    try {
      // 2. Exactly one argon2 verification on every path (real hash or dummy), so timing does not reveal the account.
      const user = nidValid && passwordValid ? await this.users.findAuthByNationalId(nid) : null;
      let ok = false;
      if (user) {
        ok = await this.passwords.verify(user.passwordHash, password);
      } else {
        await this.passwords.verifyAgainstDummy(passwordValid ? password : PLACEHOLDER_PASSWORD);
      }
      if (!user || !ok) {
        credentialFailure = true;
        await this.auditLocks(entries.map((e) => e.key), reservation.reachedLimit);
        throw new AppError('AUTH_INVALID_CREDENTIALS', 401);
      }

      // 3. Only now (password proven) may the account state be revealed.
      await this.assertMayLogin(req, user, 'password');

      if (this.passwords.needsRehash(user.passwordHash)) await this.rehash(user.id, user.passwordHash, password);
      return await this.completeLogin(req, res, user, 'password');
    } finally {
      // Success never resets other attempts; it only returns its own reservation (also after a DB outage).
      if (!credentialFailure) await this.refundQuietly(entries.map((e) => e.key));
    }
  }

  async otpRequest(req: Request, mobile: string): Promise<{ expiresInSeconds: number; resendAfterSeconds: number }> {
    if (!isValidIranMobile(mobile)) throw new AppError('VALIDATION_FAILED', 400, { fields: ['mobile'] });
    const user = await this.users.findByMobile(mobile);
    // Unknown and ineligible mobiles run the identical limiter/cooldown/storage path; only the SMS is skipped.
    const deliver = !!user && LOGIN_ELIGIBLE.has(user.status);
    // A failing SMS provider must not make known and unknown mobiles distinguishable: log the class only, keep the
    // record and cooldown (exactly like an unknown mobile), answer the same 202. The send call itself is awaited
    // (Task 16 will queue it so latency is identical too).
    return this.otp.request(mobile, 'login', {
      ip: req.ip,
      deliver,
      onSendError: (err) => this.logger.error(`otp delivery failed: ${err instanceof Error ? err.constructor.name : typeof err}`),
    });
  }

  async otpVerify(req: Request, res: Response, body: { mobile: string; code: string }): Promise<AuthResponse> {
    const valid = await this.otp.verify(body.mobile, 'login', body.code, { ip: req.ip });
    if (!valid) throw new AppError('AUTH_INVALID_OTP', 401);
    const user = await this.users.findByMobile(body.mobile);
    if (!user) throw new AppError('AUTH_INVALID_OTP', 401);
    // A VALID code that reaches an account which became ineligible after the code was sent (suspended/blocked/unverified)
    // is answered with the specific 403: the caller just proved ownership of the mobile, so nothing is enumerated.
    await this.assertMayLogin(req, user, 'otp');
    return this.completeLogin(req, res, user, 'otp');
  }

  private async assertMayLogin(req: Request, user: LoginSubject, method: 'password' | 'otp'): Promise<void> {
    if (user.status === 'suspended' || user.status === 'blocked' || user.status === 'unverified') {
      await this.audit.record({
        actorId: user.id,
        actorRole: user.role,
        action: 'auth.login_blocked_account',
        targetType: 'user',
        targetId: user.id,
        meta: { method, status: user.status },
        ip: ipBucket(req.ip),
      });
      throw new AppError(user.status === 'suspended' ? 'ACCOUNT_SUSPENDED' : user.status === 'blocked' ? 'ACCOUNT_BLOCKED' : 'ACCOUNT_UNVERIFIED', 403);
    }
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
      ip: ipBucket(req.ip),
    });
    return session;
  }

  /** Audits (once) the failure whose reservation brought a counter up to its limit. meta = scope only. */
  private async auditLocks(keys: string[], reached: boolean[]): Promise<void> {
    for (let i = 0; i < keys.length; i++) {
      if (!reached[i]) continue;
      const scope = keys[i].startsWith('login:nid:') ? 'nid' : 'ip_nid';
      // never the national ID, the ip or their combination; no ip field either
      await this.audit.record({ actorId: null, actorRole: null, action: 'auth.login_locked', targetType: 'auth', targetId: null, meta: { scope } });
    }
  }

  /** A failed refund only leaves the counter higher (safe direction), so it must not fail a good login. */
  private async refundQuietly(keys: string[]): Promise<void> {
    try {
      await this.limiter.refund(keys);
    } catch {
      // RateLimiter already logged the class name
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
