import { faDate, faNum, faPercent } from '@/lib/format';
import type { SkillProgressDto } from './types';

const W = 320;
const H = 150;
const PAD = { top: 14, bottom: 10, side: 10 };

/**
 * Line chart of one skill's recorded values (board 05 «تاریخچهٔ مهارت»).
 * Time runs right → left (RTL): the oldest record is on the right, the newest on the left.
 */
export function SkillHistoryChart({ skill }: { skill: SkillProgressDto }) {
  const pts = [...skill.history].reverse();
  const first = pts[0];
  const last = pts.at(-1);
  const n = pts.length;
  const x = (i: number) => (n <= 1 ? W / 2 : W - PAD.side - (i * (W - PAD.side * 2)) / (n - 1));
  const y = (v: number) => PAD.top + ((100 - v) * (H - PAD.top - PAD.bottom)) / 100;
  const path = pts.map((p, i) => `${i ? 'L' : 'M'} ${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join(' ');
  const gain = first && last ? last.value - (first.value - first.delta) : 0;
  const summary = `${skill.skillName}: ${faPercent(skill.value)}${n ? `، ${faNum(n)} ثبت از ${faDate(first!.at)} تا ${faDate(last!.at)}` : ''}`;

  return (
    <figure className="m-0">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-caption font-normal text-ink-2">پیشرفت فعلی</div>
          <div className="text-[30px] leading-tight font-black text-ink">{faPercent(skill.value)}</div>
        </div>
        {n > 0 && (
          <span className="mt-1 rounded-full bg-success-50 px-2.5 py-1 text-caption text-success">
            {faNum(`${gain >= 0 ? '+' : '-'}${Math.abs(gain)}`)}٪ در {faNum(n)} جلسه
          </span>
        )}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto mt-3 h-auto w-full max-w-[520px]" role="img" aria-label={summary}>
        <line x1={0} x2={W} y1={y(100)} y2={y(100)} stroke="#E8A317" strokeDasharray="4 4" strokeWidth={1.5} />
        <line x1={0} x2={W} y1={y(50)} y2={y(50)} stroke="#E3E6EF" strokeWidth={1} />
        <line x1={0} x2={W} y1={y(0)} y2={y(0)} stroke="#E3E6EF" strokeWidth={1} />
        {n > 1 && <path d={path} fill="none" stroke="#3A47E8" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />}
        {pts.map((p, i) => (
          <circle key={`${p.at}-${i}`} cx={x(i)} cy={y(p.value)} r={4.5} fill="#fff" stroke="#3A47E8" strokeWidth={2.5} />
        ))}
      </svg>
      {n > 0 && (
        <figcaption className="mt-1 flex justify-between text-caption font-normal text-ink-2">
          <span>{faDate(first!.at).split(' ').slice(1, 2).join('')}</span>
          <span>{faDate(last!.at).split(' ').slice(1, 2).join('')}</span>
        </figcaption>
      )}
      <p className="mt-2 flex items-center gap-1.5 text-[11px] text-ink-2">
        <span className="inline-block w-4 border-t-2 border-dashed border-saffron" aria-hidden="true" />
        خط ۱۰۰٪ یعنی نشان
      </p>
    </figure>
  );
}
