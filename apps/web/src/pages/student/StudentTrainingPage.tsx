import { ClipboardList } from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { useStudentPrograms } from '@/features/family/api';
import { ProgramCard } from '@/features/family/ProgramCard';
import { PageTitle, QueryGate } from '@/features/family/ui';

/** /student/training — «برنامهٔ تمرینی من». */
export default function StudentTrainingPage() {
  const q = useStudentPrograms();
  return (
    <div className="space-y-4 lg:space-y-5">
      <PageTitle title="برنامهٔ تمرینی من" subtitle="هفته‌به‌هفته، تمرین‌به‌تمرین" />
      <QueryGate isLoading={q.isLoading} error={q.error} retry={() => q.refetch()}>
        {q.data?.length ? (
          <div className="grid gap-4 lg:grid-cols-2">
            {q.data.map((p) => (
              <ProgramCard key={p.id} program={p} />
            ))}
          </div>
        ) : (
          <EmptyState className="bg-white" icon={ClipboardList} title="هنوز برنامهٔ تمرینی برای شما ثبت نشده است." description="وقتی مربی برنامه را اختصاص دهد، اینجا نمایش داده می‌شود." />
        )}
      </QueryGate>
    </div>
  );
}
