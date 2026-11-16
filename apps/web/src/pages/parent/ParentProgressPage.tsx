import { useChildProgress } from '@/features/family/api';
import { ParentChildPage } from '@/features/family/children';
import { SkillHistory } from '@/features/family/SkillHistory';
import type { ChildSummary } from '@/features/family/types';
import { QueryGate } from '@/features/family/ui';

function ChildProgress({ child }: { child: ChildSummary }) {
  const q = useChildProgress(child.id);
  return (
    <QueryGate isLoading={q.isLoading} error={q.error} retry={() => q.refetch()}>
      <SkillHistory skills={q.data ?? []} emptyText="مربی هنوز برای این فرزند مهارتی ثبت نکرده است" />
    </QueryGate>
  );
}

/** /parent/progress — selected child's skill history. */
export default function ParentProgressPage() {
  return <ParentChildPage title="پیشرفت فرزند">{(child) => <ChildProgress key={child.id} child={child} />}</ParentChildPage>;
}
