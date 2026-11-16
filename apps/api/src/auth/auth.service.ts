import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';
import { Redis } from 'ioredis';
import { REDIS } from '../common/redis.module.js';
import { UsersService } from '../users/users.service.js';
import { UserDocument, toMe, MeDto } from '../users/user.schema.js';
import { AppException } from '../common/errors.js';
import { env } from '../config/env.js';

export const ACCESS_TTL_SECONDS = 15 * 60;
export const REFRESH_TTL_SECONDS = 60 * 60 * 24 * 30;
export const LOGIN_MAX_FAILURES = 10;
export const LOGIN_LOCK_SECONDS = 15 * 60;

export interface Tokens {
  accessToken: string;
  refreshToken: string;
  user: MeDto;
}

export const accountSuspended = () =>
  new AppException('ACCOUNT_SUSPENDED', 'حساب کاربری شما مسدود شده است. برای پیگیری با پشتیبانی سکو تماس بگیرید.', 403);

const invalidRefresh = () => new AppException('INVALID_REFRESH', 'نشست شما منقضی شده است. دوباره وارد شوید.', 401);

@Injectable()
export class AuthService {
  constructor(
    private readonly jwt: JwtService,
    private readonly users: UsersService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async loginWithPassword(mobile: string, password: string): Promise<Tokens> {
    const failKey = `login:fail:${mobile}`;
    // Reserve an attempt atomically before verifying; refunded on success.
    const [[, attempts]] = (await this.redis.multi().incr(failKey).expire(failKey, LOGIN_LOCK_SECONDS, 'NX').exec()) as [[null, number], unknown];
    if (attempts > LOGIN_MAX_FAILURES) {
      throw new AppException('LOGIN_LOCKED', 'به دلیل تلاش‌های ناموفق، ورود با رمز تا ۱۵ دقیقه بسته است. با رمز یکبار مصرف وارد شوید.', 429);
    }
    const user = await this.users.findByMobile(mobile);
    // Unknown mobiles still pay for one hash verification so timing does not reveal account existence.
    const ok = user ? await this.users.verifyPassword(user, password) : await this.users.dummyVerify(password);
    if (!user || !ok) {
      throw new AppException('INVALID_CREDENTIALS', 'شماره موبایل یا رمز عبور اشتباه است.', 401);
    }
    await this.redis.del(failKey);
    return this.issue(user);
  }

  async issue(user: UserDocument): Promise<Tokens> {
    // Every sign-in path (password, OTP, refresh) goes through here.
    if (user.suspended) {
      await this.revokeAll(user.id);
      throw accountSuspended();
    }
    await this.users.touchLogin(user._id);
    const jti = randomUUID();
    const accessToken = await this.jwt.signAsync(
      { sub: user.id },
      { secret: env().JWT_ACCESS_SECRET, expiresIn: ACCESS_TTL_SECONDS },
    );
    const refreshToken = await this.jwt.signAsync(
      { sub: user.id, jti },
      { secret: env().JWT_REFRESH_SECRET, expiresIn: REFRESH_TTL_SECONDS },
    );
    await this.redis.set(`rt:${user.id}:${jti}`, '1', 'EX', REFRESH_TTL_SECONDS);
    return { accessToken, refreshToken, user: toMe(user) };
  }

  private async decode(token: string | undefined): Promise<{ sub: string; jti: string }> {
    if (!token) throw invalidRefresh();
    try {
      return await this.jwt.verifyAsync(token, { secret: env().JWT_REFRESH_SECRET });
    } catch {
      throw invalidRefresh();
    }
  }

  async refresh(token: string | undefined): Promise<Tokens> {
    const { sub, jti } = await this.decode(token);
    const deleted = await this.redis.del(`rt:${sub}:${jti}`);
    if (!deleted) {
      // A rotated (already used) token came back: treat as theft, revoke every session.
      await this.revokeAll(sub);
      throw invalidRefresh();
    }
    const user = await this.users.findById(sub);
    if (!user) throw invalidRefresh();
    return this.issue(user);
  }

  async logout(token: string | undefined): Promise<void> {
    if (!token) return;
    const p = await this.decode(token).catch(() => null);
    if (p) await this.redis.del(`rt:${p.sub}:${p.jti}`);
  }

  async revokeAll(userId: string): Promise<void> {
    const keys = await this.redis.keys(`rt:${userId}:*`);
    if (keys.length) await this.redis.del(...keys);
  }
}
