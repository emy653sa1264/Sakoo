import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { AuthContext } from '@/lib/auth';
import { NAV, PUBLIC_NAV } from '@/lib/nav';
import { routes } from '@/routes/router';
import { fakeAuth, mockFetch, renderPage } from '@/test/render';
import CompetitionsComingSoonPage from './CompetitionsComingSoonPage';

afterEach(() => vi.unstubAllGlobals());

const SENTENCE = 'ثبت‌نام، جدول مسابقات و کارت دیجیتال ورزشکاران به‌زودی در سِکو فعال می‌شود.';

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AuthContext.Provider value={fakeAuth()}>
        <RouterProvider router={router} />
      </AuthContext.Provider>
    </QueryClientProvider>,
  );
}

describe('CompetitionsComingSoonPage', () => {
  it('shows the coming-soon card and calls no API', () => {
    const fetch = mockFetch({});
    renderPage(<CompetitionsComingSoonPage />, { path: '/competitions' });
    expect(screen.getByRole('heading', { name: 'به‌زودی' })).toBeInTheDocument();
    expect(screen.getByText(SENTENCE)).toBeInTheDocument();
    expect(screen.getByText('در حال آماده‌سازی')).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('is routed at /competitions for visitors and /competitions/x is not found', async () => {
    mockFetch({});
    renderAt('/competitions');
    expect(await screen.findByText(SENTENCE)).toBeInTheDocument();
  });

  it('unknown sub-path falls back to the not-found page', async () => {
    mockFetch({});
    renderAt('/competitions/x');
    expect(await screen.findByText('صفحه پیدا نشد')).toBeInTheDocument();
    expect(screen.queryByText(SENTENCE)).not.toBeInTheDocument();
  });
});

describe('competitions navigation', () => {
  it('every role menu and the public header link to /competitions', () => {
    for (const [role, items] of Object.entries(NAV)) {
      expect(items.some((i) => i.to === '/competitions' && i.label === 'مسابقات'), role).toBe(true);
    }
    expect(PUBLIC_NAV.some((i) => i.to === '/competitions' && i.label === 'مسابقات')).toBe(true);
  });
});
