import type { AttendanceDto } from './types';
import { AttendanceList, AttendanceSummaryTiles, Panel } from './ui';

/** Attendance summary tiles + the last 30 marks. */
export function AttendanceView({ data }: { data: AttendanceDto }) {
  return (
    <div className="space-y-4">
      <Panel title="خلاصهٔ حضور" subtitle="«تأخیر» هم حضور حساب می‌شود">
        <AttendanceSummaryTiles {...data.summary} />
      </Panel>
      <Panel title="جلسه‌های اخیر">
        <AttendanceList rows={data.recent} />
      </Panel>
    </div>
  );
}
