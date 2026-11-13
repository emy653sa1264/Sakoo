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

export interface AccessClaims {
  sub: string;
  sid: string;
  role: Role;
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

  constructor(
    private readonly jwt: JwtService,
    @Inject(ENV) env: Pick<Env, 'JWT_ACCESS_SECRET' | 'JWT_REFRESH_SECRET'>,
  ) {
    if (!env.JWT_ACCESS_SECRET || !env.JWT_REFRESH_SECRET || env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) {
      throw new Error('TokenService: access and refresh secrets must be set and different');
    }
    this.accessSecret = env.JWT_ACCESS_SECRET;
    this.refreshSecret = env.JWT_REFRESH_SECRET;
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

  private verify(token: unknown, secret: string, typ: 'access' | 'refresh'): Record<string, unknown> {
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
