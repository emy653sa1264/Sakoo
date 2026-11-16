import { useStudentProgress } from '@/features/family/api';
import { SkillHistory } from '@/features/family/SkillHistory';
import { PageTitle, QueryGate } from '@/features/family/ui';

/** /student/progress — «پیشرفت من». */
export default function StudentProgressPage() {
  const q = useStudentProgress();
  return (
    <div className="space-y-4 lg:space-y-5">
      <PageTitle title="پیشرفت من" subtitle="هر ثبت مربی با تاریخ و یادداشت" />
      <QueryGate isLoading={q.isLoading} error={q.error} retry={() => q.refetch()}>
        <SkillHistory skills={q.data ?? []} emptyText="مربی هنوز مهارتی ثبت نکرده است" />
      </QueryGate>
    </div>
  );
}
