import { AlertCircle, ChevronRight, Loader2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { cn } from '@/lib/utils';

const AVATAR_TONES = [
  'from-[#A5ACF7] to-[#7B85F0]',
  'from-[#7FD8C0] to-[#2FB291]',
  'from-[#F7D27A] to-[#E8A317]',
  'from-[#F4A3A6] to-[#E5484D]',
  'from-[#C9CEE0] to-[#9AA2BD]',
];

function hash(s: string) {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0;
  return Math.abs(h);
}

/** Coloured initial circle (board 04/05). Photos need an authenticated blob fetch, so lists use initials. */
export function PersonAvatar({ id, name, size = 40, className }: { id: string; name: string; size?: number; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'grid shrink-0 place-items-center rounded-full bg-gradient-to-br font-bold text-white',
        AVATAR_TONES[hash(id) % AVATAR_TONES.length],
        className,
      )}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }}
    >
      {name.trim().slice(0, 1)}
    </span>
  );
}

/** Page title row: optional back link, h1, subtitle and actions. */
export function PageHeader({
  title,
  subtitle,
  back,
  actions,
  className,
}: {
  title: string;
  subtitle?: ReactNode;
  back?: { to: string; label: string };
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('mb-5 flex flex-wrap items-start justify-between gap-3 lg:mb-7', className)}>
      <div className="flex min-w-0 items-start gap-2">
        {back && (
          <Link
            to={back.to}
            aria-label={back.label}
            className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-control border border-line bg-white text-ink hover:bg-surface"
          >
            <ChevronRight className="size-5" aria-hidden="true" />
          </Link>
        )}
        <div className="min-w-0">
          <h1 className="text-[24px] leading-tight font-extrabold text-ink sm:text-[30px]">{title}</h1>
          {subtitle && <div className="mt-1 text-sm text-ink-2">{subtitle}</div>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** White rounded card section with an optional heading row. */
export function Panel({
  title,
  subtitle,
  action,
  children,
  className,
  id,
}: {
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  const headingId = id ?? (title ? `p-${hash(title)}` : undefined);
  return (
    <section
      aria-labelledby={title ? headingId : undefined}
      className={cn('rounded-card border border-line/70 bg-white p-5 shadow-card sm:p-6', className)}
    >
      {(title || action) && (
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            {title && (
              <h2 id={headingId} className="text-[17px] font-extrabold text-ink">
                {title}
              </h2>
            )}
            {subtitle && <p className="mt-0.5 text-caption font-normal text-ink-2">{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Loading({ className }: { className?: string }) {
  return (
    <div className={cn('grid min-h-[40vh] place-items-center text-primary', className)} role="status" aria-label="در حال بارگذاری">
      <Loader2 className="size-7 animate-spin" aria-hidden="true" />
    </div>
  );
}

export function LoadError({ error }: { error: unknown }) {
  return (
    <EmptyState
      icon={AlertCircle}
      className="bg-white"
      title="دریافت اطلاعات ممکن نشد"
      description={error instanceof Error ? error.message : undefined}
    />
  );
}

/** Small rounded chip / pill. */
export function Chip({ children, tone = 'neutral', className }: { children: ReactNode; tone?: 'neutral' | 'primary' | 'success' | 'warning' | 'danger' | 'saffron'; className?: string }) {
  const tones = {
    neutral: 'bg-surface text-ink-2',
    primary: 'bg-primary-50 text-primary',
    success: 'bg-success-50 text-success',
    warning: 'bg-warning-50 text-warning',
    danger: 'bg-danger-50 text-danger',
    saffron: 'bg-saffron-50 text-[#9A6400]',
  };
  return (
    <span className={cn('inline-flex h-7 shrink-0 items-center gap-1 rounded-pill px-3 text-[12.5px] font-semibold whitespace-nowrap', tones[tone], className)}>
      {children}
    </span>
  );
}
