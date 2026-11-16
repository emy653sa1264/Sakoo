import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Logo } from '@/components/brand/Logo';
import { cn } from '@/lib/utils';

export interface AuthShellProps {
  /** Centered app-bar title (board 03 «ثبت‌نام مربی»). Omit for no app bar. */
  title?: string;
  /** Back action in the app bar. */
  onBack?: () => void;
  backLabel?: string;
  /** Sticky bottom action bar (primary CTA). */
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}

/**
 * Standalone shell for login / registration (board 03): full-screen white on phones,
 * a centered card on wider screens, sticky bottom actions.
 */
export function AuthShell({ title, onBack, backLabel = 'بازگشت', actions, children, className }: AuthShellProps) {
  return (
    <div className="min-h-dvh bg-white sm:bg-page sm:py-10">
      <div className="mx-auto hidden w-full max-w-[480px] justify-center pb-6 sm:flex">
        <Link to="/" aria-label="سِکو، صفحهٔ اصلی">
          <Logo size="md" />
        </Link>
      </div>
      <div className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col bg-white sm:min-h-0 sm:rounded-card sm:shadow-card">
        {title !== undefined && (
          <header className="sticky top-0 z-20 grid h-16 grid-cols-[44px_1fr_44px] items-center gap-2 bg-white/95 px-4 backdrop-blur sm:static sm:rounded-t-card sm:px-6">
            <span />
            <h1 className="truncate text-center text-base font-bold text-ink">{title}</h1>
            {onBack ? (
              <button
                type="button"
                onClick={onBack}
                aria-label={backLabel}
                className="grid size-11 place-items-center rounded-control border border-line text-ink hover:bg-surface"
              >
                <ChevronRight className="size-5" aria-hidden="true" />
              </button>
            ) : (
              <span />
            )}
          </header>
        )}
        <main className={cn('flex-1 px-4 pb-6 sm:px-6', title === undefined && 'pt-4 sm:pt-6', className)}>{children}</main>
        {actions && (
          <div className="sticky bottom-0 z-20 border-t border-line bg-white/95 px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] backdrop-blur sm:rounded-b-card sm:px-6 sm:pb-6">
            {actions}
          </div>
        )}
      </div>
    </div>
  );
}
