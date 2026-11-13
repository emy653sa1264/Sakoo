import { Inject, Injectable } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ipBucket } from '../common/ip';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import type { AccountStatus, Role } from '../users/account-status';
import { ACCESS_COOKIE, REFRESH_COOKIE, isWebClient } from './auth.types';
import { SessionStore } from './session.store';
import { REFRESH_TTL_SECONDS, TokenService } from './token.service';

export interface SessionUser {
  id: string;
  role: Role;
  status: AccountStatus;
  firstName?: string;
  lastName?: string;
}

export interface AuthResponse {
  /** Omitted for web clients: the tokens travel only in HttpOnly cookies. */
  accessToken?: string;
  refreshToken?: string;
  expiresIn: number;
  user: { id: string; role: Role; status: AccountStatus; firstName?: string; lastName?: string };
}

const ACCESS_COOKIE_PATH = '/api';
const REFRESH_COOKIE_PATH = '/api/auth';

/**
 * Both cookies live as long as the refresh token. The 15 min JWT `exp` alone governs access-token validity: an
 * expired-but-present cookie must reach the server so it answers TOKEN_EXPIRED and the client refreshes (a cookie
 * that vanishes at 15 min would give an indistinguishable UNAUTHORIZED).
 */
/** Decides how tokens reach the client: cookies for `x-sakko-client: web`, JSON body for everyone else. */
@Injectable()
export class AuthTransport {
  private readonly secure: boolean;

  constructor(
    private readonly tokens: TokenService,
    private readonly sessions: SessionStore,
    @Inject(ENV) env: Pick<Env, 'NODE_ENV'>,
  ) {
    this.secure = env.NODE_ENV === 'production';
  }

  /** Creates a brand-new session (login, OTP login) and delivers its tokens. */
  async issueSession(res: Response, req: Request, user: SessionUser): Promise<AuthResponse> {
    const ua = req.headers['user-agent'];
    const { sid, jti } = await this.sessions.create(user.id, { ua: typeof ua === 'string' ? ua : undefined, ip: ipBucket(req.ip) });
    return this.deliver(res, req, user, sid, jti);
  }

  /** Signs and delivers tokens for an existing session (refresh rotation). */
  deliver(res: Response, req: Request, user: SessionUser, sid: string, jti: string): AuthResponse {
    const accessToken = this.tokens.signAccess(user, sid);
    const refreshToken = this.tokens.signRefresh(user, sid, jti);
    res.setHeader('Cache-Control', 'no-store');
    const body: AuthResponse = {
      expiresIn: TokenService.ACCESS_TTL_SECONDS,
      user: { id: user.id, role: user.role, status: user.status, firstName: user.firstName, lastName: user.lastName },
    };
    if (isWebClient(req)) {
      res.cookie(ACCESS_COOKIE, accessToken, this.cookieOptions(ACCESS_COOKIE_PATH, REFRESH_TTL_SECONDS));
      res.cookie(REFRESH_COOKIE, refreshToken, this.cookieOptions(REFRESH_COOKIE_PATH, REFRESH_TTL_SECONDS));
    } else {
      body.accessToken = accessToken;
      body.refreshToken = refreshToken;
    }
    return body;
  }

  /** Always clears both cookies (harmless for non-web clients). */
  clearSession(res: Response): void {
    res.setHeader('Cache-Control', 'no-store');
    res.clearCookie(ACCESS_COOKIE, this.cookieOptions(ACCESS_COOKIE_PATH));
    res.clearCookie(REFRESH_COOKIE, this.cookieOptions(REFRESH_COOKIE_PATH));
  }

  private cookieOptions(path: string, maxAgeSeconds?: number) {
    return {
      httpOnly: true,
      sameSite: 'strict' as const,
      secure: this.secure,
      path,
      ...(maxAgeSeconds ? { maxAge: maxAgeSeconds * 1000 } : {}),
    };
  }
}
