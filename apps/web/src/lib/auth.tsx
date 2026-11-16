import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import type { Role } from '@seko/shared';
import { api, onSessionExpired, refreshSession, setAccessToken, type AuthResponse, type Me } from './api';
import { clearAllDrafts } from './registration';

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous';

export interface AuthContextValue {
  user: Me | null;
  status: AuthStatus;
  login(mobile: string, password: string): Promise<Me>;
  loginWithOtp(mobile: string, code: string): Promise<Me>;
  /** Accepts tokens obtained elsewhere (e.g. registration completing with a session). */
  acceptSession(res: AuthResponse): Me;
  logout(): Promise<void>;
  refreshMe(): Promise<Me | null>;
  setActiveRole(role: Role): Promise<Me>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Me | null>(null);
  const [status, setStatus] = useState<AuthStatus>('loading');

  // Optional so the provider also works without react-query (e.g. isolated tests).
  const queryClient = useContext(QueryClientContext);
  const userId = useRef<string | null>(null);

  /** Drops every per-user trace on this device: cached server data and registration drafts. */
  const forgetUserData = useCallback(() => {
    queryClient?.clear();
    clearAllDrafts();
  }, [queryClient]);

  const signedIn = useCallback((me: Me) => {
    if (userId.current && userId.current !== me.id) queryClient?.clear();
    userId.current = me.id;
    setUser(me);
    setStatus('authenticated');
    return me;
  }, [queryClient]);

  const signedOut = useCallback(() => {
    setAccessToken(null);
    if (userId.current) forgetUserData();
    userId.current = null;
    setUser(null);
    setStatus('anonymous');
  }, [forgetUserData]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (!(await refreshSession())) throw new Error('no session');
        const me = await api<Me>('/auth/me');
        if (!cancelled) signedIn(me);
      } catch {
        if (!cancelled) signedOut();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [signedIn, signedOut]);

  useEffect(() => onSessionExpired(signedOut), [signedOut]);

  const acceptSession = useCallback(
    (res: AuthResponse) => {
      setAccessToken(res.accessToken);
      return signedIn(res.user);
    },
    [signedIn],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      status,
      acceptSession,
      login: async (mobile, password) =>
        acceptSession(await api<AuthResponse>('/auth/login', { method: 'POST', body: { mobile, password } })),
      loginWithOtp: async (mobile, code) =>
        acceptSession(
          await api<AuthResponse>('/auth/otp/verify', { method: 'POST', body: { mobile, purpose: 'login', code } }),
        ),
      logout: async () => {
        try {
          await api('/auth/logout', { method: 'POST' });
        } finally {
          signedOut();
        }
      },
      refreshMe: async () => {
        try {
          return signedIn(await api<Me>('/auth/me'));
        } catch {
          return null;
        }
      },
      setActiveRole: async (role) => signedIn(await api<Me>('/auth/active-role', { method: 'POST', body: { role } })),
    }),
    [user, status, acceptSession, signedIn, signedOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/** Display name: «سارا احمدی» or the mobile number. */
export function displayName(me: Pick<Me, 'firstName' | 'lastName' | 'mobile'>): string {
  const n = [me.firstName, me.lastName].filter(Boolean).join(' ');
  return n || me.mobile;
}
