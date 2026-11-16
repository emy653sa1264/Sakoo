import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import type { ReactNode } from 'react';
import { AuthContext, type AuthContextValue } from '@/lib/auth';
import type { Me } from '@/lib/api';
import { RequireAuth, RequireRole } from './guards';

function auth(status: AuthContextValue['status'], user: Me | null): AuthContextValue {
  const no = () => Promise.reject(new Error('not in test'));
  return {
    status,
    user,
    login: no,
    loginWithOtp: no,
    acceptSession: () => user!,
    logout: () => Promise.resolve(),
    refreshMe: () => Promise.resolve(user),
    setActiveRole: no,
  };
}

function Where() {
  const l = useLocation();
  return <div data-testid="where">{l.pathname + l.search}</div>;
}

function renderAt(path: string, value: AuthContextValue, tree: ReactNode) {
  return render(
    <AuthContext.Provider value={value}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          {tree}
          <Route path="/login" element={<Where />} />
          <Route path="/register/status" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

const coach = (status: 'pending' | 'approved'): Me => ({
  id: 'u1',
  mobile: '09120000000',
  roles: [{ role: 'coach', status }],
  activeRole: 'coach',
});

const protectedTree = (
  <Route element={<RequireAuth />}>
    <Route element={<RequireRole role="coach" />}>
      <Route path="/coach/classes" element={<div>کلاس‌ها</div>} />
    </Route>
  </Route>
);

describe('guards', () => {
  it('anonymous → /login?next=<path>', () => {
    renderAt('/coach/classes?tab=today', auth('anonymous', null), protectedTree);
    expect(screen.getByTestId('where')).toHaveTextContent('/login?next=%2Fcoach%2Fclasses%3Ftab%3Dtoday');
  });

  it('shows a loader (no redirect) while auth is loading', () => {
    renderAt('/coach/classes', auth('loading', null), protectedTree);
    expect(screen.queryByTestId('where')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('pending coach on a coach route → /register/status', () => {
    renderAt('/coach/classes', auth('authenticated', coach('pending')), protectedTree);
    expect(screen.getByTestId('where')).toHaveTextContent('/register/status');
  });

  it('approved coach sees the page', () => {
    renderAt('/coach/classes', auth('authenticated', coach('approved')), protectedTree);
    expect(screen.getByText('کلاس‌ها')).toBeInTheDocument();
  });
});
