import { useStudentAttendance } from '@/features/family/api';
import { AttendanceView } from '@/features/family/AttendanceView';
import { PageTitle, QueryGate } from '@/features/family/ui';

/** /student/attendance — «حضور و غیاب من». */
export default function StudentAttendancePage() {
  const q = useStudentAttendance();
  return (
    <div className="space-y-4 lg:space-y-5">
      <PageTitle title="حضور و غیاب من" />
      <QueryGate isLoading={q.isLoading} error={q.error} retry={() => q.refetch()}>
        {q.data && <AttendanceView data={q.data} />}
      </QueryGate>
    </div>
  );
}
