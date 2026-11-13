import { useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/features/auth/AuthProvider';

/** Must be rendered inside a Router (AuthProvider navigates). The api client already retries after refresh; no query retries on 4xx. */
export function AppProviders({ children, client: injected }: { children: ReactNode; client?: QueryClient }) {
  const [client] = useState(
    () =>
      injected ??
      new QueryClient({
        defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
      }),
  );
  return (
    <QueryClientProvider client={client}>
      <AuthProvider>{children}</AuthProvider>
    </QueryClientProvider>
  );
}
