import { useRef, useState, type KeyboardEvent } from 'react';
import { Navigate, useSearchParams } from 'react-router';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { FOCUS_RING } from '@/lib/ui';
import { cn } from '@/lib/utils';
import { OtpForm } from './OtpForm';
import { PasswordForm } from './PasswordForm';
import { useAuth } from './useAuth';
import { destinationFor } from './useLogin';

const TABS = [
  { id: 'password', label: 'کد ملی و رمز عبور' },
  { id: 'otp', label: 'شمارهٔ موبایل و کد پیامکی' },
] as const;
type TabId = (typeof TABS)[number]['id'];

/** Visual direction of the tab strip: the app is RTL, so without an explicit dir attribute we assume it. */
function isRtl(el: HTMLElement): boolean {
  return (el.closest('[dir]')?.getAttribute('dir') ?? document.documentElement.dir ?? 'rtl') !== 'ltr';
}

export default function LoginPage() {
  const { user, status } = useAuth();
  const [params] = useSearchParams();
  const [tab, setTab] = useState<TabId>('password');
  const refs = useRef<Record<TabId, HTMLButtonElement | null>>({ password: null, otp: null });

  if (status === 'loading') return <p role="status" className="p-6 text-sm text-foreground-secondary">در حال بارگذاری…</p>;
  if (user) return <Navigate to={destinationFor(user, params.get('next'))} replace />;

  const move = (to: number) => {
    const target = TABS[(to + TABS.length) % TABS.length].id;
    setTab(target);
    refs.current[target]?.focus();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const index = TABS.findIndex((t) => t.id === tab);
    // Arrows follow the VISUAL direction: in RTL the first tab is on the right, so ArrowLeft goes to the next one.
    const forward = isRtl(e.currentTarget) ? 'ArrowLeft' : 'ArrowRight';
    const back = isRtl(e.currentTarget) ? 'ArrowRight' : 'ArrowLeft';
    if (e.key === forward) move(index + 1);
    else if (e.key === back) move(index - 1);
    else if (e.key === 'Home') move(0);
    else if (e.key === 'End') move(TABS.length - 1);
    else return;
    e.preventDefault();
  };

  return (
    <section className="mx-auto w-full max-w-md">
      <Card>
        <CardHeader>
          <h1 className="text-2xl font-bold">ورود به سکو</h1>
        </CardHeader>
        <CardContent className="flex flex-col gap-6">
          <div role="tablist" aria-label="روش ورود" onKeyDown={onKeyDown} className="grid grid-cols-2 gap-1 rounded-md bg-muted p-1">
            {TABS.map((t) => (
              <button
                key={t.id}
                ref={(el) => {
                  refs.current[t.id] = el;
                }}
                type="button"
                role="tab"
                id={`tab-${t.id}`}
                aria-selected={tab === t.id}
                aria-controls={`panel-${t.id}`}
                tabIndex={tab === t.id ? 0 : -1}
                onClick={() => setTab(t.id)}
                className={cn(
                  'min-h-11 rounded-sm px-2 text-sm font-medium',
                  tab === t.id ? 'bg-surface text-foreground shadow-sm' : 'text-foreground-secondary',
                  FOCUS_RING,
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
          {/* Both panels stay mounted so the OTP step and its countdown survive a tab switch. */}
          <div role="tabpanel" id="panel-password" aria-labelledby="tab-password" hidden={tab !== 'password'}>
            <PasswordForm />
          </div>
          <div role="tabpanel" id="panel-otp" aria-labelledby="tab-otp" hidden={tab !== 'otp'}>
            <OtpForm />
          </div>
        </CardContent>
      </Card>
    </section>
  );
}
