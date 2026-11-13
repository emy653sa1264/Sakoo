import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { ApiError, ErrorState, Forbidden, toPersianDigits } from '@sakko/web-common';
import { apiClient } from '@/api/client';
import { FOCUS_RING } from '@/lib/ui';
import { cn } from '@/lib/utils';
import { PanelHomeSchema, ROLE_ROUTES } from './panel-model';
import { ProfileSummaryCard } from './ProfileSummaryCard';

/** One home for all five roles: GET /api/panel/<role>/home, profile summary + one tile per `sections` entry. */
export function RoleHome({ role }: { role: string }) {
  const route = ROLE_ROUTES[role];
  const q = useQuery({
    queryKey: ['panel', 'home', role],
    retry: false,
    queryFn: async ({ signal }) => PanelHomeSchema.parse(await apiClient.request('GET', route.api, undefined, { signal })),
  });
  if (q.isPending) return <p role="status" className="p-6 text-sm text-foreground-secondary">در حال بارگذاری…</p>;
  if (q.isError) {
    if (q.error instanceof ApiError && q.error.status === 403) return <Forbidden />;
    return <ErrorState onRetry={() => void q.refetch()} />;
  }
  const { profileSummary, sections } = q.data;
  return (
    <div className="flex flex-col gap-4">
      <ProfileSummaryCard role={role} summary={profileSummary} />
      <p className="text-sm text-foreground-secondary">{toPersianDigits(String(sections.length))} بخش</p>
      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {sections.map((s) => (
          <li key={s.key}>
            <Link
              to={`/panel/${route.segment}/${encodeURIComponent(s.key)}`}
              state={{ label: s.label }}
              className={cn(FOCUS_RING, 'flex min-h-[44px] items-center justify-center rounded-lg border border-border bg-surface p-4 text-center text-sm font-medium')}
            >
              {s.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
