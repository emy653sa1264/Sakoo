import { createContext, useContext } from 'react';

export interface AuthUser {
  id: string;
  role: string;
  status: string;
  firstName: string;
  lastName: string;
}

export type AuthStatus = 'loading' | 'ready' | 'error';

export interface AuthContextValue {
  user: AuthUser | null;
  status: AuthStatus;
  login(nationalId: string, password: string): Promise<AuthUser>;
  logout(): Promise<void>;
  /** Re-runs session restore (GET /api/auth/me). */
  refresh(): void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
