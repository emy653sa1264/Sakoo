import { useEffect, useState, type ReactNode } from 'react';
import { z } from 'zod';
import { apiClient } from '@/api/client';
import { Button } from '@/components/ui/button';

const PolicySchema = z.object({ minSupportedBuild: z.number().int().nonnegative() });

/**
 * Blocks the app when this build is older than the server's minimum. Fails OPEN on any error
 * (offline, 5xx, malformed answer): a broken policy endpoint must never lock people out.
 */
export function UpdateRequiredGate({ children }: { children: ReactNode }) {
  const [blocked, setBlocked] = useState(false);

  useEffect(() => {
    const ac = new AbortController();
    apiClient
      .request('GET', '/api/app/version-policy', undefined, { signal: ac.signal })
      .then((res) => {
        const parsed = PolicySchema.safeParse(res);
        if (parsed.success && parsed.data.minSupportedBuild > __APP_BUILD__) setBlocked(true);
      })
      .catch(() => {
        // fail open
      });
    return () => ac.abort();
  }, []);

  if (!blocked) return <>{children}</>;
  return (
    <div role="alertdialog" aria-modal="true" aria-labelledby="update-required-title" className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="flex max-w-sm flex-col items-center gap-4 rounded-lg border border-border bg-surface p-8 text-center">
        <h1 id="update-required-title" className="text-xl font-bold">
          به‌روزرسانی لازم است
        </h1>
        <p className="text-sm text-foreground-secondary">این نسخه از برنامه دیگر پشتیبانی نمی‌شود. لطفاً صفحه را دوباره بارگذاری کنید تا نسخهٔ جدید دریافت شود.</p>
        <Button onClick={() => window.location.reload()}>بارگذاری دوباره</Button>
      </div>
    </div>
  );
}
