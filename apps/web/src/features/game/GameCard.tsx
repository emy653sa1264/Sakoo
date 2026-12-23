import { useQuery } from '@tanstack/react-query';
import { Flame, Gamepad2 } from 'lucide-react';
import { Link } from 'react-router';
import { Progress } from '@/components/ui/progress';
import { faNum } from '@/lib/format';
import { fetchGame, gameKeys } from './api';

/** Home-page strip: level, streak and the way to today's missions. Hidden while loading or on error. */
export function GameCard() {
  const { data: d } = useQuery({ queryKey: gameKeys.me, queryFn: fetchGame });
  if (!d) return null;
  const today = d.missions.filter((m) => !m.done).length;
  return (
    <Link to="/game" className="flex items-center gap-4 rounded-card border border-line/70 bg-white p-4 hover:border-primary">
      <span className="grid size-11 shrink-0 place-items-center rounded-control bg-saffron-50 text-saffron"><Gamepad2 className="size-5" aria-hidden="true" /></span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-extrabold text-ink">سطح {faNum(d.level.level)} · {d.level.name}</p>
        <Progress className="mt-2" value={Math.round(((d.points - d.level.from) / (d.level.next - d.level.from)) * 100)} aria-label="پیشرفت تا سطح بعد" />
        <p className="mt-1.5 text-caption font-normal text-ink-2">{today ? `${faNum(today)} مأموریت باز دارید` : 'همهٔ مأموریت‌ها انجام شد'}</p>
      </div>
      <span className="flex shrink-0 items-center gap-1 text-sm font-bold text-ink"><Flame className="size-4 text-saffron" aria-hidden="true" />{faNum(d.streak)} روز</span>
    </Link>
  );
}
