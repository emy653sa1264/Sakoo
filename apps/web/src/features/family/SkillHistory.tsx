import { TrendingUp } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { faDate, faNum } from '@/lib/format';
import { cn } from '@/lib/utils';
import { SkillHistoryChart } from './SkillHistoryChart';
import type { SkillProgressDto } from './types';
import { Panel } from './ui';

/** Skill chips + history chart + dated coach notes (board 05 «تاریخچهٔ مهارت»). Selected skill lives in `?skill=`. */
export function SkillHistory({ skills, emptyText }: { skills: SkillProgressDto[]; emptyText: string }) {
  const [params, setParams] = useSearchParams();
  if (!skills.length) return <EmptyState className="bg-white" icon={TrendingUp} title={emptyText} description="هر بار که مربی پیشرفت را ثبت کند، اینجا با تاریخ و یادداشت دیده می‌شود." />;
  const selected = skills.find((s) => s.skillKey === params.get('skill')) ?? skills[0];

  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="مهارت‌ها" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {skills.map((s) => {
          const on = s.skillKey === selected.skillKey;
          return (
            <button
              key={s.skillKey}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() =>
                setParams(
                  (p) => {
                    p.set('skill', s.skillKey);
                    return p;
                  },
                  { replace: true },
                )
              }
              className={cn(
                'shrink-0 rounded-control border px-3.5 py-2 text-sm font-medium whitespace-nowrap',
                on ? 'border-primary bg-primary-50 text-primary' : 'border-line bg-white text-ink-2',
              )}
            >
              {s.skillName}
            </button>
          );
        })}
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <Panel title={selected.skillName} className="lg:col-span-3">
          <SkillHistoryChart skill={selected} />
        </Panel>
        <Panel title="ثبت‌های مربی" className="lg:col-span-2">
          <ul className="divide-y divide-line">
            {selected.history.map((h, i) => (
              <li key={`${h.at}-${i}`} className="flex items-start justify-between gap-3 py-2.5">
                <div className="min-w-0 text-sm text-ink">
                  <span className={cn('font-bold', h.delta >= 0 ? 'text-success' : 'text-danger')}>
                    {faNum(`${h.delta >= 0 ? '+' : '-'}${Math.abs(h.delta)}`)}٪
                  </span>
                  {h.note ? <span className="text-ink"> · «{h.note}»</span> : <span className="text-ink-2"> · {faNum(h.value)}٪</span>}
                </div>
                <span className="shrink-0 text-caption font-normal text-ink-2">{faDate(h.at)}</span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
