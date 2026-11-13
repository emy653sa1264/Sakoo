import type { QueryClient } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { vi } from 'vitest';
import { AppProviders } from '@/app/providers';
import { AppRoutes } from '@/app/router';

export const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

export interface Call {
  method: string;
  path: string;
  headers: Headers;
  body: string | null;
}
export type Handler = (call: Call, n: number) => Response | Promise<Response>;

/** Stubs global fetch. Key is "METHOD /path"; unknown routes answer 404 so tests notice. */
export function stubApi(routes: Record<string, Handler>) {
  const calls: Call[] = [];
  const counts = new Map<string, number>();
  const impl = async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = input instanceof Request ? input : null;
    const url = new URL(req ? req.url : String(input));
    const method = (req ? req.method : (init?.method ?? 'GET')).toUpperCase();
    const call: Call = {
      method,
      path: url.pathname,
      headers: new Headers(req ? req.headers : init?.headers),
      body: req ? await req.clone().text() : typeof init?.body === 'string' ? init.body : null,
    };
    calls.push(call);
    const key = `${method} ${url.pathname}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
    const h = routes[key];
    return h ? h(call, counts.get(key)!) : json(404, { code: 'NOT_FOUND', message: 'یافت نشد' });
  };
  const fetchMock = vi.fn(impl);
  vi.stubGlobal('fetch', fetchMock);
  return { calls, fetchMock, count: (key: string) => counts.get(key) ?? 0 };
}

export const USER = { id: 'u1', role: 'student', status: 'approved', firstName: 'علی', lastName: 'رضایی' };
export const userOf = (role: string) => ({ ...USER, role });

function Probe() {
  const l = useLocation();
  return <output data-testid="loc">{l.pathname + l.search}</output>;
}

export function renderApp(path: string, client?: QueryClient) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppProviders client={client}>
        <AppRoutes />
        <Probe />
      </AppProviders>
    </MemoryRouter>,
  );
}

export const meAs = (user: object) => ({ 'GET /api/auth/me': () => json(200, user) });
export const loggedOut = { 'GET /api/auth/me': () => json(401, { code: 'UNAUTHENTICATED', message: 'وارد نشده‌اید' }) };
export const settingsWith = (contact: Record<string, string>) => ({
  'GET /api/settings/public': () => json(200, { 'contact.info': contact }),
});
