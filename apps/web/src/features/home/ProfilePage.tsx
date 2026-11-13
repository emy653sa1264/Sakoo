import { useQuery } from '@tanstack/react-query';
import { ApiError, ErrorState, Forbidden } from '@sakko/web-common';
import { apiClient } from '@/api/client';
import { DashboardSchema } from './panel-model';
import { ProfileSummaryCard } from './ProfileSummaryCard';

/** Read-only in Phase 1. GET /api/profile is allowed while pending_review/rejected (then `limited`). */
export default function ProfilePage() {
  const q = useQuery({
    queryKey: ['profile'],
    retry: false,
    queryFn: async ({ signal }) => DashboardSchema.parse(await apiClient.request('GET', '/api/profile', undefined, { signal })),
  });
  if (q.isPending) return <p role="status" className="p-6 text-sm text-foreground-secondary">در حال بارگذاری…</p>;
  if (q.isError) {
    if (q.error instanceof ApiError && q.error.status === 403) return <Forbidden />;
    return <ErrorState onRetry={() => void q.refetch()} />;
  }
  return (
    <div className="flex flex-col gap-4">
      <ProfileSummaryCard role={q.data.role} summary={q.data.profileSummary} />
      {q.data.limited ? <p className="text-sm text-foreground-secondary">حساب شما هنوز تأیید نشده و دسترسی شما محدود است.</p> : null}
    </div>
  );
}
