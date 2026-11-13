import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { AppProviders } from '@/app/providers';
import { json, loggedOut, stubApi, userOf } from '@/test-utils';
import { setSessionExpiredHandler } from '@/api/client';
import { useAuth } from './useAuth';

afterEach(cleanup);

function Show() {
  const { user, status } = useAuth();
  return <p data-testid="s">{status}:{user ? user.firstName : '-'}</p>;
}
const mount = () =>
  render(
    <MemoryRouter>
      <AppProviders>
        <Show />
      </AppProviders>
    </MemoryRouter>,
  );

describe('AuthProvider (cookie mode)', () => {
  it('restores a session from a BARE user answer of GET /api/auth/me', async () => {
    const api = stubApi({ 'GET /api/auth/me': () => json(200, userOf('student')) });
    mount();
    await waitFor(() => expect(screen.getByTestId('s')).toHaveTextContent('ready:علی'));
    expect(api.calls[0].headers.get('x-sakko-client')).toBe('web');
  });

  it('rejects a wrapped { user } answer on /me (no cross-tolerance)', async () => {
    stubApi({ 'GET /api/auth/me': () => json(200, { user: userOf('student') }) });
    mount();
    await waitFor(() => expect(screen.getByTestId('s')).toHaveTextContent('error:-'));
  });

  it('treats 401 as logged out, not as an error', async () => {
    stubApi(loggedOut);
    mount();
    await waitFor(() => expect(screen.getByTestId('s')).toHaveTextContent('ready:-'));
  });

  it('onSessionExpired clears the user', async () => {
    stubApi({ 'GET /api/auth/me': () => json(200, userOf('coach')) });
    mount();
    await waitFor(() => expect(screen.getByTestId('s')).toHaveTextContent('ready:علی'));
    const { apiClient } = await import('@/api/client');
    stubApi({
      'GET /api/panel/x': () => json(401, { code: 'TOKEN_EXPIRED', message: 'x' }),
      'POST /api/auth/refresh': () => json(401, { code: 'UNAUTHENTICATED', message: 'x' }),
    });
    await act(async () => {
      await apiClient.request('GET', '/api/panel/x').catch(() => {});
    });
    await waitFor(() => expect(screen.getByTestId('s')).toHaveTextContent('ready:-'));
  });
});
