import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { AUTH_PATHS, ApiError, LoginSchema, MSG_OFFLINE, MeSchema, normalizeDigits } from '@sakko/web-common';
import { apiClient, setSessionExpiredHandler } from '@/api/client';
import { AuthContext, type AuthContextValue, type AuthStatus, type AuthUser } from './useAuth';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [attempt, setAttempt] = useState(0);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const navigate = useNavigate();
  const { pathname } = useLocation();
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

  // Refresh answered 401/403: the session is over; drop the user and all cached data.
  useEffect(() => {
    setSessionExpiredHandler(() => {
      gen.current++;
      setUser(null);
      qc.clear();
    });
    return () => setSessionExpiredHandler(null);
  }, [qc]);

  // A logout error is about the previous screen: dismiss it when the user navigates.
  useEffect(() => {
    setLogoutError(null);
  }, [pathname]);

  /** Both login routes answer { user } (tokens travel in HttpOnly cookies only). Strict parse, then adopt the user. */
  const adoptLogin = useCallback(
    (res: unknown) => {
      const parsed = LoginSchema.safeParse(res);
      if (!parsed.success) throw new Error('unexpected login response');
      gen.current++;
      qc.clear(); // nothing from a previous identity may survive
      setUser(parsed.data.user);
      setStatus('ready');
      return parsed.data.user;
    },
    [qc],
  );

  const login = useCallback(
    async (nationalId: string, password: string) =>
      adoptLogin(await apiClient.request('POST', AUTH_PATHS.login, { nationalId: normalizeDigits(nationalId), password })),
    [adoptLogin],
  );

  const loginWithOtp = useCallback(
    async (mobile: string, code: string) =>
      adoptLogin(await apiClient.request('POST', AUTH_PATHS.otpVerify, { mobile: normalizeDigits(mobile), purpose: 'login', code: normalizeDigits(code) })),
    [adoptLogin],
  );

  const logout = useCallback(async () => {
    setLogoutError(null);
    try {
      await apiClient.request('POST', AUTH_PATHS.logout, {});
    } catch (e) {
      // 401/403: the session is already gone server-side, drop it locally. Anything else (offline, 5xx): the
      // cookie may still be valid, so keep the session and say so instead of pretending to log out.
      if (!(e instanceof ApiError && (e.status === 401 || e.status === 403))) {
        setLogoutError(e instanceof ApiError ? e.message : MSG_OFFLINE);
        return;
      }
    }
    gen.current++;
    setUser(null);
    qc.clear();
    navigate('/', { replace: true });
  }, [navigate, qc]);

  /** Escape hatch when the server cannot be reached: drops ONLY local state (the server session lives until it expires). */
  const logoutLocally = useCallback(() => {
    setLogoutError(null);
    gen.current++;
    setUser(null);
    qc.clear();
    navigate('/', { replace: true });
  }, [navigate, qc]);

  const refresh = useCallback(() => setAttempt((n) => n + 1), []);

  const value = useMemo<AuthContextValue>(() => ({ user, status, login, loginWithOtp, logout, logoutLocally, logoutError, refresh }), [user, status, login, loginWithOtp, logout, logoutLocally, logoutError, refresh]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
