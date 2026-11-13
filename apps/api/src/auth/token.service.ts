import { createHmac } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AppError } from '../common/errors';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { ROLES, type Role } from '../users/account-status';

const ISSUER = 'sakko-api';
const AUDIENCE = 'sakko';
const ACCESS_TTL_SECONDS = 15 * 60;
export const REFRESH_TTL_SECONDS = 30 * 24 * 60 * 60;
const CLOCK_TOLERANCE_SECONDS = 5;
const ALGORITHM = 'HS256' as const;
const MAX_TOKEN_LENGTH = 4096;
const MAX_REGISTRATION_TTL_SECONDS = 3600;

export interface AccessClaims {
  sub: string;
  sid: string;
  role: Role;
}
export interface RegistrationClaims {
  sub: string;
}
export interface RefreshClaims {
  sub: string;
  sid: string;
  jti: string;
}

const isId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 128;

/**
 * HS256 only, separate secrets per token kind, `typ` claim pins the kind so one token can never be
 * replayed as another (access vs refresh vs a future registration token). Callers only ever see
 * AppError UNAUTHORIZED / TOKEN_EXPIRED: jsonwebtoken messages never leave this class.
 */
@Injectable()
export class TokenService {
  static readonly ACCESS_TTL_SECONDS = ACCESS_TTL_SECONDS;

  private readonly accessSecret: string;
  private readonly refreshSecret: string;
  /** Derived (HMAC of the access secret with a fixed label): a third, distinct key without a new env var. */
  private readonly registrationSecret: string;

  constructor(
    private readonly jwt: JwtService,
    @Inject(ENV) env: Pick<Env, 'JWT_ACCESS_SECRET' | 'JWT_REFRESH_SECRET'>,
  ) {
    if (!env.JWT_ACCESS_SECRET || !env.JWT_REFRESH_SECRET || env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) {
      throw new Error('TokenService: access and refresh secrets must be set and different');
    }
    this.accessSecret = env.JWT_ACCESS_SECRET;
    this.refreshSecret = env.JWT_REFRESH_SECRET;
    this.registrationSecret = createHmac('sha256', env.JWT_ACCESS_SECRET).update('sakko:registration-token:v1').digest('hex');
  }

  signAccess(user: { id: string; role: Role }, sessionId: string): string {
    return this.jwt.sign(
      { sub: user.id, sid: sessionId, role: user.role, typ: 'access' },
      { secret: this.accessSecret, algorithm: ALGORITHM, expiresIn: ACCESS_TTL_SECONDS, issuer: ISSUER, audience: AUDIENCE },
    );
  }

  signRefresh(user: { id: string }, sessionId: string, jti: string): string {
    return this.jwt.sign(
      { sub: user.id, sid: sessionId, jti, typ: 'refresh' },
      { secret: this.refreshSecret, algorithm: ALGORITHM, expiresIn: REFRESH_TTL_SECONDS, issuer: ISSUER, audience: AUDIENCE },
    );
  }

  /** Short-lived token for the not-yet-approved registration flow (documents, OTP). Carries no role and no session. */
  issueRegistration(userId: string, expiresInSeconds: number): string {
    if (!isId(userId)) throw new Error('invalid user id for registration token');
    if (!Number.isInteger(expiresInSeconds) || expiresInSeconds < 1 || expiresInSeconds > MAX_REGISTRATION_TTL_SECONDS) {
      throw new Error('registration token ttl must be an integer between 1 and 3600 seconds');
    }
    return this.jwt.sign(
      { sub: userId, scope: 'registration', typ: 'registration' },
      { secret: this.registrationSecret, algorithm: ALGORITHM, expiresIn: expiresInSeconds, issuer: ISSUER, audience: AUDIENCE },
    );
  }

  verifyRegistration(token: unknown): RegistrationClaims {
    const p = this.verify(token, this.registrationSecret, 'registration');
    if (!isId(p.sub) || p.scope !== 'registration') throw unauthorized();
    return { sub: p.sub };
  }

  /**
   * The UNVERIFIED `typ` claim, used only to route a request to the right guard. It grants nothing: whoever
   * routes on it must still verify the token with the matching verify method.
   */
  peekType(token: unknown): string | undefined {
    if (typeof token !== 'string' || token.length === 0 || token.length > MAX_TOKEN_LENGTH) return undefined;
    const d = this.jwt.decode<Record<string, unknown> | null>(token);
    return typeof d?.typ === 'string' ? d.typ : undefined;
  }

  verifyAccess(token: unknown): AccessClaims {
    const p = this.verify(token, this.accessSecret, 'access');
    if (!isId(p.sub) || !isId(p.sid) || typeof p.role !== 'string' || !ROLES.includes(p.role as Role)) throw unauthorized();
    return { sub: p.sub, sid: p.sid, role: p.role as Role };
  }

  verifyRefresh(token: unknown): RefreshClaims {
    const p = this.verify(token, this.refreshSecret, 'refresh');
    if (!isId(p.sub) || !isId(p.sid) || !isId(p.jti)) throw unauthorized();
    return { sub: p.sub, sid: p.sid, jti: p.jti };
  }

  private verify(token: unknown, secret: string, typ: 'access' | 'refresh' | 'registration'): Record<string, unknown> {
    if (typeof token !== 'string' || token.length === 0 || token.length > MAX_TOKEN_LENGTH) throw unauthorized();
    let payload: Record<string, unknown>;
    try {
      payload = this.jwt.verify<Record<string, unknown>>(token, {
        secret,
        algorithms: [ALGORITHM],
        issuer: ISSUER,
        audience: AUDIENCE,
        clockTolerance: CLOCK_TOLERANCE_SECONDS,
      });
    } catch (err) {
      // Expiry is only reported for a token whose signature checked out and whose kind matches.
      if ((err as { name?: string })?.name === 'TokenExpiredError') {
        const decoded = this.jwt.decode<Record<string, unknown> | null>(token);
        if (decoded?.typ === typ) throw new AppError('TOKEN_EXPIRED', 401);
      }
      throw unauthorized();
    }
    if (payload?.typ !== typ || typeof payload.exp !== 'number') throw unauthorized();
    return payload;
  }
}

function unauthorized(): AppError {
  return new AppError('UNAUTHORIZED', 401);
}
