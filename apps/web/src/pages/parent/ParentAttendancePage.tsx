import { useChildAttendance } from '@/features/family/api';
import { AttendanceView } from '@/features/family/AttendanceView';
import { ParentChildPage } from '@/features/family/children';
import type { ChildSummary } from '@/features/family/types';
import { QueryGate } from '@/features/family/ui';

function ChildAttendance({ child }: { child: ChildSummary }) {
  const q = useChildAttendance(child.id);
  return (
    <QueryGate isLoading={q.isLoading} error={q.error} retry={() => q.refetch()}>
      {q.data && <AttendanceView data={q.data} />}
    </QueryGate>
  );
}

/** /parent/attendance — selected child's attendance history. */
export default function ParentAttendancePage() {
  return <ParentChildPage title="حضور و غیاب فرزند">{(child) => <ChildAttendance key={child.id} child={child} />}</ParentChildPage>;
}
