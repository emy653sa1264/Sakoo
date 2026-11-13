import { useCallback, useEffect, useReducer, useState } from 'react';
import { ApiError, clampCountdownSeconds, safeNext, toPersianDigits } from '@sakko/web-common';
import { messageOf } from '@/api/errors';
import { isStaffRole } from '@/app/nav';
import type { AuthUser } from './useAuth';

/** Persian mm:ss for a countdown. */
export function formatRemaining(totalSeconds: number): string {
  const s = Math.max(0, Math.ceil(totalSeconds));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return toPersianDigits(`${mm}:${ss}`);
}

/**
 * Seconds-remaining countdown driven by a deadline (so a throttled or sleeping tab catches up), re-rendering once a second.
 * Reads time through `now` (default Date.now) so tests can inject a clock or use fake timers.
 */
export function useCountdown(now: () => number = Date.now) {
  const [deadline, setDeadline] = useState<number | null>(null);
  const [, tick] = useReducer((n: number) => n + 1, 0);

  useEffect(() => {
    if (deadline === null) return;
    const id = setInterval(() => {
      if (now() >= deadline) setDeadline(null);
      else tick();
    }, 1000);
    return () => clearInterval(id);
  }, [deadline, now]);

  const start = useCallback((seconds: number) => setDeadline(clampCountdownSeconds(seconds) > 0 ? now() + clampCountdownSeconds(seconds) * 1000 : null), [now]);
  const clear = useCallback(() => setDeadline(null), []);
  const remaining = deadline === null ? 0 : Math.max(0, Math.ceil((deadline - now()) / 1000));
  return { remaining, start, clear };
}

export interface ShownError {
  message: string;
  code?: string;
}

/** Server message (Persian) for API failures, the neutral offline/unavailable texts otherwise. Never leaks raw errors. */
export function toShownError(e: unknown): ShownError {
  return e instanceof ApiError ? { message: messageOf(e), code: e.code } : { message: messageOf(e) };
}

/** Seconds to wait when the server throttled us (429 + Retry-After), else 0. */
export function throttleSeconds(e: unknown): number {
  return e instanceof ApiError && e.status === 429 ? clampCountdownSeconds(e.retryAfterSeconds) : 0;
}

/**
 * Where a signed-in user belongs. `next` is honoured only for approved end users and only through the shared
 * safeNext; a target inside /login would bounce straight back here, so it falls back to the panel.
 */
export function destinationFor(user: AuthUser, next: string | null): string {
  if (isStaffRole(user.role)) return '/staff-notice';
  if (user.status === 'unverified') return '/register';
  if (user.status === 'approved') {
    const target = safeNext(next, '/panel');
    return target === '/login' || target.startsWith('/login?') || target.startsWith('/login/') || target.startsWith('/login#') ? '/panel' : target;
  }
  return '/status'; // pending_review, rejected, suspended, blocked and any future status
}
