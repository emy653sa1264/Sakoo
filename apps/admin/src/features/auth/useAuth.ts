import { createContext, useContext } from 'react';
import type { AuthUser } from '@sakko/web-common';

export type { AuthUser };

export type AuthStatus = 'loading' | 'ready' | 'error';

export interface AuthContextValue {
  user: AuthUser | null;
  status: AuthStatus;
  login(nationalId: string, password: string): Promise<AuthUser>;
  logout(): Promise<void>;
  /** Drops the local session without calling the server (used when logout failed). */
  logoutLocally(): void;
  /** Set when logout could not reach the server (the session is then kept). */
  logoutError: string | null;
  retry(): void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
