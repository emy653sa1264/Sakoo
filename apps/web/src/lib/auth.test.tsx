import { act, render, screen, waitFor } from '@testing-library/react';
import { AuthProvider, useAuth } from './auth';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { api, setAccessToken } from './api';
import { saveDraft, loadDraft, emptyDraft } from './registration';

const ME = {
  id: 'u1',
  mobile: '09121234567',
  firstName: 'سارا',
  lastName: 'احمدی',
  roles: [{ role: 'coach', status: 'approved' }],
  activeRole: 'coach',
};

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function Probe() {
  const { status, user } = useAuth();
  return (
    <div>
      <span data-testid="status">{status}</span>
      <span data-testid="name">{user?.firstName ?? ''}</span>
    </div>
  );
}

beforeEach(() => setAccessToken(null));
afterEach(() => vi.unstubAllGlobals());

describe('AuthProvider', () => {
  it('boots to authenticated with a valid refresh cookie', async () => {
    const fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/v1/auth/refresh') return json(200, { accessToken: 'tok', user: ME });
      if (url === '/api/v1/auth/me') return json(200, ME);
      return json(404, {});
    });
    vi.stubGlobal('fetch', fetch);
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    expect(screen.getByTestId('status')).toHaveTextContent('loading');
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'));
    expect(screen.getByTestId('name')).toHaveTextContent('سارا');
    expect(fetch.mock.calls.map((c) => String(c[0]))).toEqual(['/api/v1/auth/refresh', '/api/v1/auth/me']);
  });

  it('boots to anonymous when refresh fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(401, { code: 'INVALID_REFRESH', message: 'x' })));
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('anonymous'));
  });

  it('clears the user when the session expires mid-use', async () => {
    let refreshOk = true;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === '/api/v1/auth/refresh') return refreshOk ? json(200, { accessToken: 'tok', user: ME }) : json(401, {});
        if (url === '/api/v1/auth/me') return json(200, ME);
        return json(401, {});
      }),
    );
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'));
    refreshOk = false;
    await act(async () => {
      await api('/classes').catch(() => {});
    });
    expect(screen.getByTestId('status')).toHaveTextContent('anonymous');
    expect(screen.getByTestId('name')).toHaveTextContent('');
  });

  it('login stores the token and user', async () => {
    const fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/v1/auth/login') return json(200, { accessToken: 'tok2', user: ME });
      return json(401, {});
    });
    vi.stubGlobal('fetch', fetch);
    let auth!: ReturnType<typeof useAuth>;
    function Grab() {
      auth = useAuth();
      return null;
    }
    render(
      <AuthProvider>
        <Grab />
        <Probe />
      </AuthProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('anonymous'));
    await act(() => auth.login('09121234567', 'secret123'));
    expect(screen.getByTestId('status')).toHaveTextContent('authenticated');
    const loginCall = fetch.mock.calls.find((c) => String(c[0]) === '/api/v1/auth/login') as unknown as [string, RequestInit];
    expect(JSON.parse(String(loginCall[1].body))).toEqual({ mobile: '09121234567', password: 'secret123' });
  });

  describe('signing out leaves nothing for the next person on this device', () => {
    const signedInFetch = (refresh: { ok: boolean }) =>
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === '/api/v1/auth/refresh') return refresh.ok ? json(200, { accessToken: 'tok', user: ME }) : json(401, {});
        if (url === '/api/v1/auth/me') return json(200, ME);
        if (url === '/api/v1/auth/logout') return json(204);
        return json(401, {});
      });

    function setup() {
      const qc = new QueryClient();
      qc.setQueryData(['registrations', 'mine'], [{ id: 'app-of-u1' }]);
      saveDraft('u1', emptyDraft('student'), 1);
      let auth!: ReturnType<typeof useAuth>;
      function Grab() {
        auth = useAuth();
        return null;
      }
      render(
        <QueryClientProvider client={qc}>
          <AuthProvider>
            <Grab />
            <Probe />
          </AuthProvider>
        </QueryClientProvider>,
      );
      return { qc, auth: () => auth };
    }

    it('logout clears cached server data and registration drafts', async () => {
      vi.stubGlobal('fetch', signedInFetch({ ok: true }));
      const { qc, auth } = setup();
      await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'));
      await act(() => auth().logout());
      expect(qc.getQueryData(['registrations', 'mine'])).toBeUndefined();
      expect(loadDraft('u1')).toBeNull();
    });

    it('session expiry clears cached server data too', async () => {
      const refresh = { ok: true };
      vi.stubGlobal('fetch', signedInFetch(refresh));
      const { qc } = setup();
      await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'));
      qc.setQueryData(['registrations', 'mine'], [{ id: 'app-of-u1' }]);
      refresh.ok = false;
      await act(async () => {
        await api('/classes').catch(() => {});
      });
      expect(qc.getQueryData(['registrations', 'mine'])).toBeUndefined();
    });
  });
});
