import { Progress } from '@/components/ui/progress';
import { faDate, faNum } from '@/lib/format';
import type { StudentProgram } from './types';
import { dayDate, Panel, ProgramItems } from './ui';

/** One assigned training program: course progress + this week's exercises (board 05 «اجرای برنامهٔ جلسه»). */
export function ProgramCard({ program: p }: { program: StudentProgram }) {
  return (
    <Panel title={p.title} subtitle={[p.level, `${faNum(p.sessionsPerWeek)} جلسه در هفته`].filter(Boolean).join(' · ')}>
      <div className="rounded-control bg-surface p-3">
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="font-bold text-ink">
            هفتهٔ {faNum(p.currentWeek)} از {faNum(p.weeks)}
          </span>
          <span className="text-caption font-normal text-ink-2">{faNum(p.progressPercent)}٪ دوره</span>
        </div>
        <Progress value={p.progressPercent} className="mt-2 bg-white" aria-label="پیشرفت دوره" />
        <p className="mt-2 text-caption font-normal text-ink-2">پایان دوره: {faDate(dayDate(p.endsOn))}</p>
      </div>
      <h3 className="mt-4 text-sm font-bold text-ink">تمرین‌های این هفته</h3>
      <ProgramItems items={p.thisWeek} />
    </Panel>
  );
}
