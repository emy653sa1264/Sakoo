import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { AUTH_PATHS, ApiError, normalizeDigits } from '@sakko/web-common';
import { apiClient, setSessionExpiredHandler } from '@/api/client';
import { AuthContext, type AuthContextValue, type AuthStatus, type AuthUser } from './useAuth';

/** Tokens live in HttpOnly cookies only. Unknown roles/statuses parse fine and are treated as non-staff by the guards. */
const AuthUserSchema = z.object({
  id: z.string().min(1),
  role: z.string().min(1),
  status: z.string().min(1),
  firstName: z.string(),
  lastName: z.string(),
});
/** GET /api/auth/me answers a BARE user; POST /api/auth/login answers { user }. No cross-tolerance. */
const MeSchema = AuthUserSchema;
const LoginSchema = z.object({ user: AuthUserSchema });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [attempt, setAttempt] = useState(0);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const gen = useRef(0); // bumped by login/logout/expiry: a late /me answer must not overwrite newer state

  // Session restore. 401 means "logged out", not an error screen.
  useEffect(() => {
    const ac = new AbortController();
    setStatus('loading');
    const startGen = gen.current;
    apiClient
      .request('GET', AUTH_PATHS.me, undefined, { signal: ac.signal })
      .then((res) => {
        if (gen.current !== startGen) return;
        const parsed = MeSchema.safeParse(res);
        if (parsed.success) {
          setUser(parsed.data);
          setStatus('ready');
        } else {
          setUser(null);
          setStatus('error');
        }
      })
      .catch((e: unknown) => {
        if (ac.signal.aborted || gen.current !== startGen) return;
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
          setUser(null);
          setStatus('ready');
        } else setStatus('error');
      });
    return () => ac.abort();
  }, [attempt]);

  // Refresh answered 401/403: drop the user (and cached data); RequireAuth then sends them to /login?next=...
  useEffect(() => {
    setSessionExpiredHandler(() => {
      gen.current++;
      setUser(null);
      qc.clear();
    });
    return () => setSessionExpiredHandler(null);
  }, [qc]);

  const login = useCallback(async (nationalId: string, password: string) => {
    const res = await apiClient.request('POST', AUTH_PATHS.login, {
      nationalId: normalizeDigits(nationalId),
      password,
    });
    const parsed = LoginSchema.safeParse(res);
    if (!parsed.success) throw new Error('unexpected login response');
    gen.current++;
    setUser(parsed.data.user);
    setStatus('ready');
    return parsed.data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiClient.request('POST', AUTH_PATHS.logout, {});
    } catch {
      // the local session is dropped regardless; the cookie expires server-side
    }
    gen.current++;
    setUser(null);
    qc.clear();
    navigate('/login', { replace: true });
  }, [navigate, qc]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  const value = useMemo<AuthContextValue>(() => ({ user, status, login, logout, retry }), [user, status, login, logout, retry]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
