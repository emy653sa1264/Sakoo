import type { AttendanceDto } from './types';
import { AttendanceList, AttendanceSummaryTiles, Panel } from './ui';

/** Attendance summary tiles + the last 30 marks (summary beside the list from 1024px). */
export function AttendanceView({ data }: { data: AttendanceDto }) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-3">
      <Panel title="خلاصهٔ حضور" subtitle="«تأخیر» هم حضور حساب می‌شود" className="lg:sticky lg:top-6">
        <AttendanceSummaryTiles {...data.summary} />
      </Panel>
      <Panel title="جلسه‌های اخیر" className="lg:col-span-2">
        <AttendanceList rows={data.recent} />
      </Panel>
    </div>
  );
}
