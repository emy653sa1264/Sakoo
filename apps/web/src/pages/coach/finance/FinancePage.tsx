import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  BellRing,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Receipt,
  TrendingUp,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Chip, LoadError, Loading, PageHeader, Panel, PersonAvatar } from '@/features/coach/ui';
import {
  fetchFinance,
  financeKeys,
  reminderMessage,
  sendReminder,
  type CoachFinance,
  type FinanceMonth,
  type ReminderBody,
  type UnpaidTuition,
} from '@/features/finance/api';
import { coachKeys } from '@/features/coach/api';
import { faDate, faInt, faNum, faRelative } from '@/lib/format';
import { cn } from '@/lib/utils';

const DAY_MS = 86_400_000;
const recentlyReminded = (r: UnpaidTuition, now = Date.now()) => !!r.remindedAt && now - new Date(r.remindedAt).getTime() < DAY_MS;
const money = (n: number) => faInt(n);
const signedMoney = (n: number) => `⁦${n >= 0 ? '+' : '−'}${faInt(Math.abs(n))}⁩ تومان`;

/* ---------- month switcher ---------- */

function MonthSwitcher({ months, value, onChange }: { months: FinanceMonth[]; value: string; onChange: (p: string) => void }) {
  const i = months.findIndex((m) => m.period === value);
  const older = i > 0 ? months[i - 1] : undefined;
  const newer = i >= 0 && i < months.length - 1 ? months[i + 1] : undefined;
  const arrow = 'grid size-10 shrink-0 place-items-center rounded-control border border-line bg-white text-ink hover:bg-surface disabled:opacity-40';
  return (
    <div className="flex items-center gap-1.5">
      <button type="button" className={arrow} disabled={!older} onClick={() => older && onChange(older.period)} aria-label="ماه قبل">
        <ChevronRight className="size-5" aria-hidden="true" />
      </button>
      <label className="relative">
        <span className="sr-only">ماه</span>
        <CalendarDays className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-2" aria-hidden="true" />
        <select
          aria-label="ماه"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-10 min-w-[140px] rounded-control border border-line bg-white ps-9 pe-3 text-sm font-semibold text-ink"
        >
          {[...months].reverse().map((m) => (
            <option key={m.period} value={m.period}>
              {faNum(m.periodName)}
            </option>
          ))}
        </select>
      </label>
      <button type="button" className={arrow} disabled={!newer} onClick={() => newer && onChange(newer.period)} aria-label="ماه بعد">
        <ChevronLeft className="size-5" aria-hidden="true" />
      </button>
    </div>
  );
}

/* ---------- KPI cards (board 04 style) ---------- */

function Kpi({
  icon: Icon,
  tone,
  label,
  value,
  unit,
  foot,
  footTone = 'muted',
  className,
}: {
  icon: LucideIcon;
  tone: string;
  label: string;
  value: string;
  unit?: string;
  foot?: ReactNode;
  footTone?: 'success' | 'danger' | 'muted';
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col rounded-card border border-line/70 bg-white p-4 sm:p-5', className)}>
      <div className="flex items-center gap-2.5">
        <span className={cn('grid size-9 shrink-0 place-items-center rounded-[10px]', tone)}>
          <Icon className="size-[18px]" aria-hidden="true" />
        </span>
        <span className="min-w-0 text-[13px] leading-snug font-semibold text-ink sm:text-sm">{label}</span>
      </div>
      <div className="mt-4 flex flex-wrap items-baseline gap-x-1.5 gap-y-1">
        <span className="text-[26px] leading-none font-black text-ink sm:text-[34px]">{value}</span>
        {unit && <span className="text-[13px] font-medium text-ink-2">{unit}</span>}
      </div>
      {foot && (
        <div
          className={cn(
            'mt-auto flex flex-wrap items-center gap-1 pt-4 text-[12px] font-semibold',
            footTone === 'success' && 'text-success',
            footTone === 'danger' && 'text-danger',
            footTone === 'muted' && 'font-normal text-ink-2',
          )}
        >
          {foot}
        </div>
      )}
    </div>
  );
}

function Kpis({ d }: { d: CoachFinance }) {
  const s = d.summary;
  const i = d.months.findIndex((m) => m.period === s.period);
  const prev = i > 0 ? d.months[i - 1] : undefined;
  const delta = prev && prev.toman > 0 ? Math.round(((s.received - prev.toman) / prev.toman) * 1000) / 10 : null;
  return (
    <section aria-label="خلاصهٔ مالی" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
      <Kpi
        icon={Wallet}
        tone="bg-success-50 text-success"
        label={`شهریه‌های دریافتی ${faNum(s.periodName)}`}
        value={money(s.received)}
        unit="تومان"
        className="col-span-2 lg:col-span-1"
        foot={
          delta === null ? (
            s.expected > 0 ? `از ${money(s.expected)} تومان شهریهٔ ماهانهٔ کلاس‌ها` : 'هنوز شهریه‌ای دریافت نشده'
          ) : (
            <>
              <TrendingUp className={cn('size-3.5', delta < 0 && 'rotate-180')} aria-hidden="true" />
              {faNum(`${delta >= 0 ? '+' : '-'}${Math.abs(delta)}`)}٪ نسبت به {faNum(prev!.periodName.split(' ')[0])}
            </>
          )
        }
        footTone={delta === null ? 'muted' : delta >= 0 ? 'success' : 'danger'}
      />
      <Kpi
        icon={Receipt}
        tone="bg-warning-50 text-warning"
        label="مانده‌ی پرداخت‌نشده"
        value={money(s.outstanding)}
        unit="تومان"
        foot="ماه قبل و ماه جاری"
      />
      <Kpi
        icon={AlertTriangle}
        tone="bg-danger-50 text-danger"
        label="هنرجوی بدهکار"
        value={faInt(s.overdueStudents)}
        unit="نفر"
        className={s.overdueStudents > 0 ? 'border-danger/30' : undefined}
        foot={s.overdueStudents > 0 ? `مهلت پرداخت: ${faNum(s.dueDay)}ام هر ماه` : 'شهریهٔ معوقی ندارید'}
        footTone={s.overdueStudents > 0 ? 'danger' : 'success'}
      />
    </section>
  );
}

/* ---------- 12-month bars ---------- */

function MonthBars({ months, value, onChange }: { months: FinanceMonth[]; value: string; onChange: (p: string) => void }) {
  const max = Math.max(...months.map((m) => m.toman), 1);
  return (
    <Panel title="روند شهریهٔ دریافتی" subtitle="دوازده ماه اخیر · برای دیدن جزئیات روی ماه بزنید">
      <ul className="flex h-[150px] items-end gap-1 sm:gap-2" aria-label="شهریهٔ دریافتی ماهانه">
        {months.map((m, i) => {
          const active = m.period === value;
          const labelled = active || (months.length - 1 - i) % 3 === 0;
          return (
            <li key={m.period} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={() => onChange(m.period)}
                aria-pressed={active}
                aria-label={`${faNum(m.periodName)}: ${money(m.toman)} تومان`}
                className="flex h-full w-full flex-col items-center justify-end"
              >
                <span
                  className={cn('block w-full max-w-[28px] rounded-t-[6px]', active ? 'bg-primary' : 'bg-[#AAB1F4] hover:bg-primary/60')}
                  style={{ height: `${Math.max((m.toman / max) * 100, 2)}%` }}
                />
              </button>
              <span
                aria-hidden="true"
                className={cn('text-[10.5px] whitespace-nowrap sm:text-[11px]', active ? 'font-bold text-ink' : 'text-ink-2', !labelled && 'invisible')}
              >
                {m.periodName.split(' ')[0]}
              </span>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

/* ---------- per-class ---------- */

function ClassTable({ d }: { d: CoachFinance }) {
  return (
    <Panel title="شهریهٔ کلاس‌ها" subtitle={`وضعیت پرداخت ${faNum(d.summary.periodName)}`} id="finance-classes">
      {d.classes.length === 0 ? (
        <EmptyState
          icon={CalendarDays}
          title="هنوز کلاس فعالی ندارید"
          action={
            <Button asChild size="sm" variant="outline">
              <Link to="/coach/classes/new">ساخت کلاس</Link>
            </Button>
          }
        />
      ) : (
        <>
          <table className="hidden w-full text-sm md:table">
            <thead>
              <tr className="border-b border-line text-start text-caption text-ink-2">
                <th className="py-2.5 text-start font-medium">کلاس</th>
                <th className="py-2.5 text-start font-medium">شهریهٔ ماهانه</th>
                <th className="py-2.5 text-start font-medium">هنرجو</th>
                <th className="py-2.5 text-start font-medium">پرداخت‌شده</th>
                <th className="py-2.5 text-start font-medium">پرداخت‌نشده</th>
                <th className="py-2.5 text-start font-medium">دریافتی</th>
              </tr>
            </thead>
            <tbody>
              {d.classes.map((c) => (
                <tr key={c.classId} className="border-b border-line/60 last:border-0">
                  <td className="py-3.5 font-bold text-ink">
                    <Link to={`/coach/classes/${c.classId}`} className="hover:text-primary">
                      {c.title}
                    </Link>
                  </td>
                  <td className="py-3.5 text-ink-2">{money(c.feeToman)}</td>
                  <td className="py-3.5 text-ink-2">{faInt(c.enrolled)}</td>
                  <td className="py-3.5">
                    <Chip tone="success">{faInt(c.paidCount)} نفر</Chip>
                  </td>
                  <td className="py-3.5">
                    <Chip tone={c.unpaidCount ? 'danger' : 'neutral'}>{faInt(c.unpaidCount)} نفر</Chip>
                  </td>
                  <td className="py-3.5 font-extrabold text-ink">{money(c.received)} تومان</td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="space-y-2.5 md:hidden">
            {d.classes.map((c) => (
              <li key={c.classId} className="rounded-[14px] bg-surface p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <Link to={`/coach/classes/${c.classId}`} className="min-w-0 font-bold text-ink">
                    {c.title}
                  </Link>
                  <span className="shrink-0 text-sm font-extrabold text-ink">{money(c.received)} تومان</span>
                </div>
                <p className="mt-1 text-caption text-ink-2">
                  شهریه {money(c.feeToman)} تومان · {faInt(c.enrolled)} هنرجو
                </p>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  <Chip tone="success">پرداخت {faInt(c.paidCount)}</Chip>
                  <Chip tone={c.unpaidCount ? 'danger' : 'neutral'}>مانده {faInt(c.unpaidCount)}</Chip>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </Panel>
  );
}

/* ---------- unpaid list ---------- */

function UnpaidRow({ r, busy, onRemind }: { r: UnpaidTuition; busy: boolean; onRemind: () => void }) {
  const sent = recentlyReminded(r);
  return (
    <li className="flex flex-wrap items-center gap-3 border-b border-line/60 py-3.5 last:border-0">
      <PersonAvatar id={r.studentId} name={r.studentName} size={40} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-bold text-ink">{r.studentName}</span>
          {r.status === 'overdue' ? (
            <Chip tone="danger" className="h-6 px-2 text-[11px]">
              معوق
            </Chip>
          ) : (
            <Chip tone="warning" className="h-6 px-2 text-[11px]">
              سررسید {faDate(`${r.dueDate}T12:00:00+03:30`)}
            </Chip>
          )}
        </div>
        <p className="mt-0.5 truncate text-caption text-ink-2">
          {r.classTitle} · {faNum(r.periodName)}
        </p>
        {r.remindedAt && <p className="mt-0.5 text-[11.5px] text-ink-2">آخرین یادآور: {faRelative(r.remindedAt)}</p>}
      </div>
      <div className="flex w-full items-center justify-between gap-3 sm:w-auto sm:justify-end">
        <span className="text-sm font-extrabold whitespace-nowrap text-ink">{money(r.amount)} تومان</span>
        <Button size="sm" variant="outline" disabled={sent || busy} aria-busy={busy || undefined} onClick={onRemind}>
          {sent ? (
            <>
              <Check aria-hidden="true" />
              یادآور ارسال شد
            </>
          ) : (
            <>
              <BellRing aria-hidden="true" />
              ارسال یادآور
            </>
          )}
        </Button>
      </div>
    </li>
  );
}

const UNPAID_PREVIEW = 6;

function UnpaidList({ d, onRemind, pending }: { d: CoachFinance; onRemind: (b: ReminderBody) => void; pending: string | null }) {
  const [all, setAll] = useState(false);
  const shown = all ? d.unpaid : d.unpaid.slice(0, UNPAID_PREVIEW);
  const overdue = d.unpaid.filter((r) => r.status === 'overdue');
  const canBulk = overdue.some((r) => !recentlyReminded(r));
  return (
    <Panel
      title="شهریه‌های پرداخت‌نشده"
      subtitle="ماه قبل و ماه جاری"
      id="finance-unpaid"
    >
      {d.unpaid.length === 0 ? (
        <EmptyState icon={CircleCheck} title="همهٔ شهریه‌ها پرداخت شده است" description="شهریهٔ پرداخت‌نشده‌ای برای ماه قبل و ماه جاری نیست." />
      ) : (
        <>
          {overdue.length > 0 && (
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2 rounded-[14px] bg-danger-50 p-3">
              <span className="text-[13px] font-semibold text-danger">
                {faInt(overdue.length)} شهریهٔ معوق از {faInt(new Set(overdue.map((r) => r.studentId)).size)} هنرجو
              </span>
              <Button
                size="sm"
                className="w-full bg-danger hover:bg-danger/90 sm:w-auto"
                disabled={!canBulk || pending === 'all'}
                aria-busy={pending === 'all' || undefined}
                onClick={() => onRemind({ all: true })}
              >
                <BellRing aria-hidden="true" />
                ارسال یادآور پرداخت به همه
              </Button>
            </div>
          )}
          <ul>
          {shown.map((r) => {
            const key = `${r.classId}:${r.studentId}:${r.period}`;
            return (
              <UnpaidRow
                key={key}
                r={r}
                busy={pending === key}
                onRemind={() => onRemind({ classId: r.classId, studentId: r.studentId, period: r.period })}
              />
            );
          })}
        </ul>
        {d.unpaid.length > UNPAID_PREVIEW && (
          <Button variant="ghost" size="sm" className="mt-2 w-full" aria-expanded={all} onClick={() => setAll((v) => !v)}>
            {all ? 'نمایش کمتر' : `نمایش همه (${faInt(d.unpaid.length)} مورد)`}
          </Button>
        )}
        </>
      )}
    </Panel>
  );
}

/* ---------- recent ---------- */

function Recent({ d }: { d: CoachFinance }) {
  return (
    <Panel
      title="آخرین شهریه‌های دریافتی"
      id="finance-recent"
      action={
        <Link to="/coach/wallet" className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
          کیف پول
          <ArrowLeft className="size-4" aria-hidden="true" />
        </Link>
      }
    >
      {d.recent.length === 0 ? (
        <EmptyState icon={Wallet} title="هنوز شهریه‌ای دریافت نکرده‌اید" description="شهریه‌های پرداخت‌شده مستقیم به کیف پول شما واریز می‌شود." />
      ) : (
        <ul>
          {d.recent.map((e) => (
            <li key={e.id} className="flex items-center gap-3 border-b border-line/60 py-3 last:border-0">
              <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-success-50 text-success">
                <Wallet className="size-[18px]" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-ink">{e.description}</p>
                <p className="text-caption text-ink-2">{faDate(e.createdAt)}</p>
              </div>
              <span className="text-sm font-extrabold whitespace-nowrap text-success">{signedMoney(e.amount)}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/* ---------- page ---------- */

/** /coach/finance — «گزارش مالی»: tuition received per month and class, unpaid fees and payment reminders. */
export default function FinancePage() {
  const [params, setParams] = useSearchParams();
  const period = params.get('period') ?? undefined;
  const qc = useQueryClient();
  const q = useQuery({ queryKey: financeKeys.month(period), queryFn: () => fetchFinance(period), placeholderData: keepPreviousData });
  const [pending, setPending] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);

  const remind = useMutation({
    mutationFn: sendReminder,
    onMutate: (b) => {
      setPending('all' in b ? 'all' : `${b.classId}:${b.studentId}:${b.period}`);
      setMessage(null);
    },
    onSuccess: (r) => {
      const text = reminderMessage(r, faInt);
      setMessage({ text, ok: true });
      toast.success(text);
    },
    onError: (e) => {
      const text = e instanceof Error ? e.message : 'ارسال یادآور ممکن نشد.';
      setMessage({ text, ok: false });
      toast.error(text);
    },
    onSettled: () => {
      setPending(null);
      void qc.invalidateQueries({ queryKey: financeKeys.all });
      void qc.invalidateQueries({ queryKey: coachKeys.dashboard() });
    },
  });

  const setPeriod = (p: string) => {
    const latest = q.data?.months.at(-1)?.period;
    setParams(p === latest ? {} : { period: p }, { replace: true });
  };

  if (q.isPending) return <Loading />;
  if (q.isError) return <LoadError error={q.error} />;
  const d = q.data;

  return (
    <div className="mx-auto max-w-[1180px]">
      <PageHeader
        title="گزارش مالی"
        subtitle={`شهریهٔ کلاس‌ها، پرداخت‌نشده‌ها و یادآور پرداخت · ${faNum(d.summary.periodName)}`}
        actions={
          <>
            <MonthSwitcher months={d.months} value={d.summary.period} onChange={setPeriod} />
            <Button asChild variant="outline" className="h-10">
              <Link to="/coach/wallet">
                <Wallet aria-hidden="true" />
                کیف پول
              </Link>
            </Button>
          </>
        }
      />
      {message && (
        <p
          role="status"
          className={cn('mb-4 rounded-control px-4 py-3 text-sm font-semibold', message.ok ? 'bg-success-50 text-success' : 'bg-danger-50 text-danger')}
        >
          {message.text}
        </p>
      )}
      <div className="space-y-4 sm:space-y-5">
        <Kpis d={d} />
        <div className="grid gap-4 sm:gap-5 lg:grid-cols-5">
          <div className="min-w-0 space-y-4 sm:space-y-5 lg:col-span-3">
            <UnpaidList d={d} pending={pending} onRemind={(b) => remind.mutate(b)} />
            <ClassTable d={d} />
          </div>
          <div className="min-w-0 space-y-4 sm:space-y-5 lg:col-span-2">
            <MonthBars months={d.months} value={d.summary.period} onChange={setPeriod} />
            <Recent d={d} />
          </div>
        </div>
      </div>
    </div>
  );
}
