import type { BracketDto, CompetitionCardDto, CompetitionStatus, MatchDto } from '@seko/shared';
import { Check, CircleOff, Clock3, MapPin, Trophy, Users, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { Pill, StoredImage } from '@/features/commerce/ui';
import { faIsoDate, MATCH_STATUS_LABEL, STATUS_TONE, statusLabel } from '@/features/competitions/api';
import { fileIdOf } from '@/features/spaces/api';
import { faMoney, faNum } from '@/lib/format';
import { cn } from '@/lib/utils';

export { WRAP, useSportName } from '@/pages/spaces/parts';

export const selectClass = 'h-12 w-full rounded-control border border-line bg-white px-3.5 text-[14px] text-ink outline-none focus:border-primary focus:ring-3 focus:ring-primary/20 disabled:bg-surface';
export const chip = (active: boolean) =>
  cn('h-10 shrink-0 rounded-pill border px-4 text-[13px] font-bold', active ? 'border-primary bg-primary text-white' : 'border-line bg-white text-ink-2 hover:bg-surface');

export function CompetitionStatusPill({ status }: { status: CompetitionStatus }) {
  const Icon = { draft: Clock3, pending_approval: Clock3, rejected: X, registration_open: Check, registration_closed: CircleOff, brackets_generated: Check, in_progress: Trophy, finished: Check, cancelled: X }[status];
  return (
    <Pill icon={Icon} tone={STATUS_TONE[status]}>
      {statusLabel(status)}
    </Pill>
  );
}

/** Base path of the organizer area the current page lives in (`/club`, `/coach` or `/admin`). */
export function useManageBase() {
  const { pathname } = useLocation();
  return `/${pathname.split('/')[1]}`;
}

export function CompetitionCardView({ c, sportName }: { c: CompetitionCardDto; sportName: string }) {
  return (
    <article className="h-full">
      <Link to={`/competitions/${encodeURIComponent(c.id)}`} className="flex h-full flex-col rounded-[20px] border border-line bg-white p-3 shadow-[0_8px_24px_-16px_rgb(20_24_60/0.25)] transition-shadow hover:shadow-[0_12px_28px_-14px_rgb(20_24_60/0.35)]">
        <StoredImage fileId={fileIdOf(c.posterUrl)} seed={c.sportId + c.id} alt={c.title} className="aspect-[1.9] rounded-[14px]" />
        <div className="mt-3 flex items-start justify-between gap-2">
          <h3 className="text-[15px] font-extrabold text-ink">{c.title}</h3>
          <CompetitionStatusPill status={c.status} />
        </div>
        <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[13px] text-ink-2">
          {sportName && <span>{sportName} ·</span>}
          <MapPin className="size-3.5" aria-hidden="true" />
          <span>{c.venue}</span>
        </p>
        <p className="mt-1 text-[13px] text-ink-2">{faIsoDate(c.eventDate)}</p>
        <p className="mt-auto flex items-baseline justify-between gap-2 pt-3">
          <span className="flex items-center gap-1 text-[12px] text-ink-2">
            <Users className="size-3.5" aria-hidden="true" />
            {faNum(c.registeredCount)} از {faNum(c.capacity)}
          </span>
          <span className="text-[17px] font-extrabold text-ink">{c.fee === 0 ? 'رایگان' : faMoney(c.fee)}</span>
        </p>
      </Link>
    </article>
  );
}

const who = (p?: { athleteName: string }) => p?.athleteName ?? '—';

/** One match box. `action` renders organizer / referee controls under it. */
export function MatchBox({ m, action }: { m: MatchDto; action?: ReactNode }) {
  const shown = m.status === 'confirmed' || m.status === 'submitted' || m.winner !== undefined;
  const row = (side: 'one' | 'two') => {
    const p = side === 'one' ? m.one : m.two;
    const sc = side === 'one' ? m.scoreOne : m.scoreTwo;
    const win = m.winner === side;
    return (
      <div className={cn('flex items-center justify-between gap-2 px-2.5 py-1.5 text-[13px]', win && 'bg-success/10 font-extrabold text-ink')}>
        <span className="truncate">{p ? who(p) : m.bye ? 'BYE' : 'منتظر نتیجه'}</span>
        {shown && sc !== undefined && <span className="shrink-0 font-bold">{faNum(sc)}</span>}
      </div>
    );
  };
  return (
    <div data-testid="match" className="w-full min-w-[170px] rounded-control border border-line bg-white">
      <div className="flex items-center justify-between border-b border-line px-2.5 py-1 text-[11px] text-ink-2">
        <span>مسابقهٔ {faNum(m.number)}</span>
        <span>{MATCH_STATUS_LABEL[m.status]}</span>
      </div>
      {row('one')}
      <div className="border-t border-line/60" />
      {row('two')}
      {action && <div className="border-t border-line p-2">{action}</div>}
    </div>
  );
}

export const roundName = (round: number, rounds: number) => (round === rounds ? 'فینال' : round === rounds - 1 ? 'نیمه‌نهایی' : `دور ${faNum(round)}`);

/** Bracket of one category: elimination columns by round, or the round-robin list with its standings table. */
export function BracketBoard({ b, action }: { b: BracketDto; action?: (m: MatchDto) => ReactNode }) {
  const robin = b.format === 'round_robin';
  if (robin) {
    return (
      <div className="space-y-3">
        <div className="grid gap-2 sm:grid-cols-2">
          {b.matches.map((m) => (
            <MatchBox key={m.id} m={m} action={action?.(m)} />
          ))}
        </div>
        {b.standings && b.standings.length > 0 && (
          <div className="overflow-x-auto rounded-control border border-line">
            <table className="w-full text-[13px]">
              <caption className="sr-only">جدول امتیازات</caption>
              <thead className="bg-surface text-ink-2">
                <tr>
                  <th className="p-2 text-start">رتبه</th>
                  <th className="p-2 text-start">ورزشکار</th>
                  <th className="p-2 text-start">امتیاز</th>
                </tr>
              </thead>
              <tbody>
                {b.standings.map((s, i) => (
                  <tr key={s.participant.registrationId} className="border-t border-line">
                    <td className="p-2">{faNum(i + 1)}</td>
                    <td className="p-2 font-bold text-ink">{s.participant.athleteName}</td>
                    <td className="p-2">{faNum(s.points)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }
  const rounds = Array.from({ length: b.rounds }, (_, i) => i + 1);
  return (
    <div className="flex gap-4 overflow-x-auto pb-2" dir="rtl">
      {rounds.map((r) => (
        <div key={r} className="flex min-w-[180px] flex-1 flex-col justify-around gap-3">
          <p className="text-center text-[12px] font-extrabold text-ink-2">{roundName(r, b.rounds)}</p>
          {b.matches
            .filter((m) => m.round === r)
            .sort((a, c) => a.number - c.number)
            .map((m) => (
              <MatchBox key={m.id} m={m} action={action?.(m)} />
            ))}
        </div>
      ))}
    </div>
  );
}

/** Category switcher + the selected bracket. */
export function BracketsView({ brackets, action, empty = 'جدول مسابقات هنوز منتشر نشده است.' }: { brackets: BracketDto[]; action?: (m: MatchDto) => ReactNode; empty?: string }) {
  const [sel, setSel] = useState(0);
  if (!brackets.length) return <p className="text-sm text-ink-2">{empty}</p>;
  const b = brackets[Math.min(sel, brackets.length - 1)];
  return (
    <div className="space-y-3">
      <div role="group" aria-label="دسته" className="flex gap-2 overflow-x-auto pb-1">
        {brackets.map((x, i) => (
          <button key={x.id} type="button" aria-pressed={i === sel} className={chip(i === sel)} onClick={() => setSel(i)}>
            {x.categoryLabel}
            {x.stale ? ' ⚠' : ''}
          </button>
        ))}
      </div>
      {b.stale && <p role="status" className="rounded-control bg-warning/15 px-3 py-2 text-[13px] font-bold text-warning">این جدول پس از وزن‌کشی یا اصلاح اطلاعات کهنه شده است؛ پیش از شروع دوباره تولید کنید.</p>}
      <BracketBoard b={b} action={action} />
    </div>
  );
}
