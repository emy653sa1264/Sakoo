import { useEffect, useState } from 'react';
import { createClient } from '@sakko/contract';
import { toJalali } from '@sakko/web-common';
import { Badge } from '@/components/ui/badge';

type HealthState = 'loading' | 'ok' | 'degraded' | 'error';

const api = createClient({ baseUrl: import.meta.env.VITE_API_URL ?? '' });

const LABEL: Record<HealthState, string> = {
  loading: 'در حال بررسی…',
  ok: 'سالم',
  degraded: 'ناقص',
  error: 'خطا در ارتباط با سرور',
};
const VARIANT = {
  loading: 'muted',
  ok: 'success',
  degraded: 'warning',
  error: 'danger',
} as const;

function HealthBadge() {
  const [state, setState] = useState<HealthState>('loading');

  useEffect(() => {
    let live = true;
    api.health
      .getHealth()
      .then((h) => live && setState(h.status))
      .catch(() => live && setState('error'));
    return () => {
      live = false;
    };
  }, []);

  return (
    <Badge role="status" data-state={state} variant={VARIANT[state]}>
      {LABEL[state]}
    </Badge>
  );
}

export default function App() {
  return (
    <div className="flex min-h-screen">
      <aside className="w-56 shrink-0 border-e border-border bg-muted p-4">
        <div className="mb-4 font-bold">سکو</div>
        <p className="text-sm text-foreground-secondary">منو (به‌زودی)</p>
      </aside>
      <div className="flex flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-border px-6 py-3">
          <h1 className="text-lg font-bold">پنل مدیریت</h1>
          <div className="flex items-center gap-2 text-sm">
            <span>{toJalali(new Date())}</span>
            <span>وضعیت سرور:</span>
            <HealthBadge />
          </div>
        </header>
        <main className="p-6" />
      </div>
    </div>
  );
}
