import { useStudentBadges } from '@/features/family/api';
import { BadgesView } from '@/features/family/BadgesView';
import { PageTitle, QueryGate } from '@/features/family/ui';

/** /student/badges — «نشان‌ها و گواهی‌ها». */
export default function StudentBadgesPage() {
  const q = useStudentBadges();
  return (
    <div className="space-y-4 lg:space-y-5">
      <PageTitle title="نشان‌ها و گواهی‌ها" />
      <QueryGate isLoading={q.isLoading} error={q.error} retry={() => q.refetch()}>
        {q.data && <BadgesView badges={q.data} />}
      </QueryGate>
    </div>
  );
}
