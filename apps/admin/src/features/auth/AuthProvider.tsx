import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { AUTH_PATHS, ApiError, normalizeDigits } from '@sakko/web-common';
import { apiClient, setSessionExpiredHandler } from '@/api/client';
import { AuthContext, type AuthContextValue, type AuthStatus, type AuthUser } from './useAuth';

/** Login answers `{ user }`; /me may answer `{ user }` or the bare user. Tokens live in HttpOnly cookies only. */
function pickUser(res: unknown): AuthUser {
  const r = res as { user?: AuthUser } & Partial<AuthUser>;
  const u = (r.user ?? r) as AuthUser;
  return { id: u.id, role: u.role, status: u.status, firstName: u.firstName, lastName: u.lastName };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [attempt, setAttempt] = useState(0);
  const navigate = useNavigate();
  const qc = useQueryClient();

  // Session restore. 401 means "logged out", not an error screen.
  useEffect(() => {
    const ac = new AbortController();
    setStatus('loading');
    apiClient
      .request('GET', AUTH_PATHS.me, undefined, { signal: ac.signal })
      .then((res) => {
        setUser(pickUser(res));
        setStatus('ready');
      })
      .catch((e: unknown) => {
        if (ac.signal.aborted) return;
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
    const u = pickUser(res);
    setUser(u);
    setStatus('ready');
    return u;
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiClient.request('POST', AUTH_PATHS.logout, {});
    } catch {
      // the local session is dropped regardless; the cookie expires server-side
    }
    setUser(null);
    qc.clear();
    navigate('/login', { replace: true });
  }, [navigate, qc]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  const value = useMemo<AuthContextValue>(() => ({ user, status, login, logout, retry }), [user, status, login, logout, retry]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
