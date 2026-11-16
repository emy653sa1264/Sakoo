import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { vi } from 'vitest';
import type { Me } from '@/lib/api';
import { AuthContext, type AuthContextValue } from '@/lib/auth';

export function fakeAuth(over: Partial<AuthContextValue> = {}): AuthContextValue {
  const user = over.user ?? null;
  return {
    status: user ? 'authenticated' : 'anonymous',
    user,
    login: vi.fn(() => Promise.reject(new Error('not mocked'))),
    loginWithOtp: vi.fn(() => Promise.reject(new Error('not mocked'))),
    acceptSession: vi.fn((r) => r.user),
    logout: vi.fn(() => Promise.resolve()),
    refreshMe: vi.fn(() => Promise.resolve(user)),
    setActiveRole: vi.fn(() => Promise.reject(new Error('not mocked'))),
    ...over,
  };
}

export const me = (over: Partial<Me> = {}): Me => ({ id: 'u1', mobile: '09121234567', roles: [], ...over });

/** Shows the current location, for asserting navigation. */
export function Where() {
  const l = useLocation();
  return <div data-testid="where">{l.pathname + l.search}</div>;
}

/**
 * Renders `element` at `path` (route pattern `pattern`, default = path) with auth, query client and router.
 * Any other location renders <Where/>.
 */
export function renderPage(
  element: ReactNode,
  { path = '/', pattern, auth = fakeAuth() }: { path?: string; pattern?: string; auth?: AuthContextValue } = {},
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const utils = render(
    <QueryClientProvider client={client}>
      <AuthContext.Provider value={auth}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path={pattern ?? path.split('?')[0]} element={element} />
            <Route path="*" element={<Where />} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  );
  return { ...utils, client, auth };
}

/** Builds a fetch mock from a `"METHOD /path"` → handler map. Unknown routes return 404. */
export function mockFetch(routes: Record<string, (body: unknown, url: URL) => unknown | Response>) {
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    const method = (init?.method ?? 'GET').toUpperCase();
    const key = `${method} ${url.pathname.replace(/^\/api\/v1/, '')}`;
    const handler = routes[key];
    if (!handler) return new Response(JSON.stringify({ statusCode: 404, code: 'NOT_FOUND', message: 'یافت نشد' }), { status: 404 });
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    const out = await handler(body, url);
    if (out instanceof Response) return out;
    if (out === undefined) return new Response(null, { status: 204 });
    return new Response(JSON.stringify(out), { status: 200, headers: { 'Content-Type': 'application/json' } });
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

export const apiError = (status: number, code: string, message: string) =>
  new Response(JSON.stringify({ statusCode: status, code, message }), { status, headers: { 'Content-Type': 'application/json' } });
