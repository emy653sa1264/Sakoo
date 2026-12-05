import { GettingStarted } from '@/features/onboarding/GettingStarted';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  BellRing,
  Building2,
  Check,
  Clock3,
  ClipboardList,
  Plus,
  Search,
  TrendingUp,
  UserRound,
  Users,
  Wallet,
  type LucideIcon,
  MessageSquare,
} from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { CoachStoreLink } from '@/features/commerce/CoachStoreLink';
import { CoachAdBox } from '@/features/engagement/CoachAds';
import { coachKeys, fetchDashboard, fetchInvites, openSession, type CoachDashboard } from '@/features/coach/api';
import { RevenueLine, WeeklyBars } from '@/features/coach/charts';
import { faRange } from '@/features/coach/labels';
import { Chip, LoadError, Loading, Panel, PersonAvatar } from '@/features/coach/ui';
import { financeKeys, sendReminder } from '@/features/finance/api';
import { NotificationBell } from '@/features/notifications/NotificationBell';
import { useUnreadMessages } from '@/features/messages/api';
import { faInt, faNum, faPercent, faRelative, faWeekdayDate } from '@/lib/format';
import { cn } from '@/lib/utils';

/* ---------- header ---------- */

function Header({ d }: { d: CoachDashboard }) {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    navigate(q.trim() ? `/coach/students?q=${encodeURIComponent(q.trim())}` : '/coach/students');
  };
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4 lg:mb-7">
      <div className="min-w-0">
        <h1 className="text-[22px] leading-tight font-extrabold text-ink sm:text-[28px]">
          سلام {d.firstName || 'مربی'}، روز خوبی داشته باشید
        </h1>
        <p className="mt-1.5 text-sm text-ink-2">
          {faWeekdayDate(`${d.date}T12:00:00+03:30`)} · {d.todayClassCount ? `${faInt(d.todayClassCount)} کلاس امروز` : 'امروز کلاسی ندارید'}
        </p>
      </div>
      <div className="flex w-full items-center gap-2.5 sm:w-auto">
        <form role="search" onSubmit={submit} className="relative hidden flex-1 sm:block sm:w-[340px] sm:flex-none">
          <Search className="pointer-events-none absolute start-3.5 top-1/2 size-[18px] -translate-y-1/2 text-ink-2/70" aria-hidden="true" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="جستجوی شاگرد"
            placeholder="جستجوی شاگرد، کلاس یا برنامه"
            className="h-12 w-full rounded-control border border-line bg-white ps-11 pe-4 text-sm text-ink outline-none placeholder:text-ink-2/60 focus-visible:border-primary"
          />
        </form>
        <NotificationBell role="coach" className="hidden size-12 border border-line bg-white lg:grid" />
        <Button asChild size="lg" className="hidden sm:inline-flex">
          <Link to="/coach/classes/new">
            <Plus aria-hidden="true" />
            کلاس جدید
          </Link>
        </Button>
      </div>
    </div>
  );
}

/* ---------- next class (navy card) ---------- */

function useStartSession() {
  const navigate = useNavigate();
  return useMutation({
    mutationFn: ({ classId, date }: { classId: string; date: string }) => openSession(classId, date),
    onSuccess: (s) => navigate(`/coach/attendance/${s.id}`),
    onError: (e: Error) => toast.error(e.message),
  });
}

function NextClassCard({ d, className }: { d: CoachDashboard; className?: string }) {
  const start = useStartSession();
  const n = d.nextSession;
  if (!n) {
    return (
      <section aria-labelledby="next-title" className={cn('flex flex-col justify-between rounded-card bg-navy p-6 text-white', className)}>
        <div>
          <p className="text-caption font-normal text-white/60">کلاس بعدی</p>
          <h2 id="next-title" className="mt-3 text-[22px] font-extrabold">
            کلاسی در هفتهٔ پیش رو ندارید
          </h2>
          <p className="mt-2 text-sm text-white/70">با ساخت اولین کلاس، برنامهٔ هفتگی و حضور و غیاب فعال می‌شود.</p>
        </div>
        <Button asChild variant="secondary" size="lg" className="mt-6 self-start">
          <Link to="/coach/classes/new">
            <Plus aria-hidden="true" />
            کلاس جدید
          </Link>
        </Button>
      </section>
    );
  }
  const isToday = n.date === d.date;
  const when = n.startsInMinutes < 60 ? `${faNum(n.startsInMinutes)} دقیقهٔ دیگر` : faRelative(n.startsAt);
  return (
    <section
      aria-labelledby="next-title"
      className={cn('relative flex flex-col overflow-hidden rounded-card bg-navy p-5 text-white sm:p-6', className)}
    >
      <span className="pointer-events-none absolute -bottom-28 -start-10 size-72 rounded-full border-[28px] border-white/[0.04]" aria-hidden="true" />
      <div className="flex items-start justify-between gap-3">
        <p className="text-caption font-normal text-white/65">
          <span id="next-title">کلاس بعدی</span> · {when}
        </p>
        {n.location && <span className="rounded-pill bg-white/10 px-3 py-1 text-[12px] font-semibold whitespace-nowrap">{n.location}</span>}
      </div>
      <h3 className="mt-3 text-[22px] leading-snug font-extrabold sm:text-[26px]">{n.classTitle}</h3>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-[13px] text-white/80">
        <li className="flex items-center gap-1.5">
          <Clock3 className="size-4" aria-hidden="true" />
          {faRange(n.start, n.end)}
        </li>
        <li className="flex items-center gap-1.5">
          <Users className="size-4" aria-hidden="true" />
          {faInt(n.studentCount)} هنرجو
        </li>
        {n.programTitle && (
          <li className="flex items-center gap-1.5">
            <ClipboardList className="size-4" aria-hidden="true" />
            برنامه: {n.programTitle}
          </li>
        )}
      </ul>
      {n.studentCount > 0 && (
        <div className="mt-5 flex -space-x-2 space-x-reverse" aria-hidden="true">
          {['#A5ACF7', '#F7D27A', '#7FD8C0', '#F4C0C2'].slice(0, Math.min(4, n.studentCount)).map((c) => (
            <span key={c} className="size-9 rounded-full border-2 border-navy" style={{ background: c }} />
          ))}
          {n.studentCount > 4 && (
            <span className="grid size-9 place-items-center rounded-full border-2 border-navy bg-[#E3E6EF] text-[11px] font-bold text-navy">
              {faNum(`${n.studentCount - 4}+`)}
            </span>
          )}
        </div>
      )}
      <div className="mt-auto flex gap-3 pt-6">
        <Button
          size="lg"
          className="flex-1 bg-white text-navy shadow-none hover:bg-white/90 disabled:bg-white/70 disabled:text-navy/60"
          disabled={!isToday || start.isPending}
          onClick={() => start.mutate({ classId: n.classId, date: n.date })}
          title={isToday ? undefined : 'حضور و غیاب فقط در روز کلاس ثبت می‌شود'}
        >
          <Check aria-hidden="true" />
          ثبت حضور و غیاب
        </Button>
        <Button asChild size="lg" className="border border-white/25 bg-transparent text-white shadow-none hover:bg-white/10">
          <Link to={`/coach/classes/${n.classId}`}>برنامهٔ جلسه</Link>
        </Button>
      </div>
    </section>
  );
}

/* ---------- KPI cards ---------- */

function Kpi({
  icon: Icon,
  label,
  tone,
  value,
  unit,
  foot,
  footTone = 'success',
  estimated,
  className,
}: {
  icon: LucideIcon;
  label: string;
  tone: string;
  value: string;
  unit?: string;
  foot?: ReactNode;
  footTone?: 'success' | 'danger' | 'muted';
  estimated?: boolean;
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
        <span className="text-[30px] leading-none font-black text-ink sm:text-[40px]">{value}</span>
        {unit && <span className="text-[13px] font-medium text-ink-2">{unit}</span>}
        {estimated && <Chip className="h-6 px-2 text-[11px]">تخمینی</Chip>}
      </div>
      {foot && (
        <div
          className={cn(
            'mt-auto flex items-center gap-1 pt-4 text-[12px] font-semibold',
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

/** Board 04 «ارسال یادآور پرداخت»: reminds every overdue fee at once (one per fee per 24 h on the API). */
function RemindAll() {
  const qc = useQueryClient();
  const m = useMutation({
    mutationFn: () => sendReminder({ all: true }),
    onSuccess: (r) => {
      toast.success(r.sent ? `یادآور پرداخت برای ${faInt(r.sent)} مورد ارسال شد.` : 'امروز برای همه یادآور فرستاده شده است.');
      void qc.invalidateQueries({ queryKey: financeKeys.all });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'ارسال یادآور ممکن نشد.'),
  });
  if (m.isSuccess) {
    return (
      <span className="inline-flex items-center gap-1 text-success">
        <Check className="size-3.5" aria-hidden="true" />
        {m.data.sent ? `یادآور برای ${faInt(m.data.sent)} مورد ارسال شد` : 'یادآور امروز ارسال شده است'}
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={() => m.mutate()}
      disabled={m.isPending}
      aria-busy={m.isPending || undefined}
      className="inline-flex items-center gap-1 font-bold text-danger underline-offset-4 hover:underline disabled:opacity-60"
    >
      <BellRing className="size-3.5" aria-hidden="true" />
      ارسال یادآور پرداخت
    </button>
  );
}

function Kpis({ d, className }: { d: CoachDashboard; className?: string }) {
  const s = d.stats;
  const att = s.attendanceRate;
  const rev = s.revenue;
  const owed = s.overdueTuition;
  const monthName = d.revenueMonthly.at(-1)?.monthName ?? '';
  const prevMonth = d.revenueMonthly.at(-2)?.monthName ?? '';
  const signed = (n: number) => faNum(`${n >= 0 ? '+' : '-'}${Math.abs(n)}`);
  return (
    <section aria-label="شاخص‌های کلیدی" className={cn('grid grid-cols-2 gap-3 sm:gap-4', className)}>
      <Kpi
        icon={Users}
        tone="bg-primary-50 text-primary"
        label="شاگردان فعال"
        value={faInt(s.activeStudents.value)}
        unit="نفر"
        foot={
          s.activeStudents.newThisMonth > 0 ? (
            <>
              <TrendingUp className="size-3.5" aria-hidden="true" />
              {faInt(s.activeStudents.newThisMonth)} نفر جدید این ماه
            </>
          ) : (
            'بدون عضو جدید در این ماه'
          )
        }
        footTone={s.activeStudents.newThisMonth > 0 ? 'success' : 'muted'}
      />
      <Kpi
        icon={Check}
        tone="bg-success-50 text-success"
        label="میانگین حضور این ماه"
        value={att.value === null ? '—' : faPercent(att.value)}
        foot={
          att.deltaVsLastMonth === null ? (
            'هنوز داده‌ای برای مقایسه نیست'
          ) : (
            <>
              <TrendingUp className={cn('size-3.5', att.deltaVsLastMonth < 0 && 'rotate-180')} aria-hidden="true" />
              {faNum(Math.abs(att.deltaVsLastMonth))} واحد {att.deltaVsLastMonth >= 0 ? 'بالاتر' : 'پایین‌تر'} از ماه قبل
            </>
          )
        }
        footTone={att.deltaVsLastMonth === null ? 'muted' : att.deltaVsLastMonth >= 0 ? 'success' : 'danger'}
      />
      <Kpi
        icon={Wallet}
        tone="bg-surface text-ink"
        label={`درآمد ${monthName}`}
        value={faNum(Math.round((rev.toman / 1_000_000) * 10) / 10)}
        unit="میلیون تومان"
        estimated={rev.estimated}
        foot={
          rev.deltaPercent === null ? (
            rev.estimated ? 'برآورد از شهریه × هنرجوی کلاس‌ها' : 'شهریه‌های دریافتی این ماه'
          ) : (
            <>
              <TrendingUp className={cn('size-3.5', rev.deltaPercent < 0 && 'rotate-180')} aria-hidden="true" />
              {signed(rev.deltaPercent)}٪ نسبت به {prevMonth}
            </>
          )
        }
        footTone={rev.deltaPercent === null ? 'muted' : rev.deltaPercent >= 0 ? 'success' : 'danger'}
      />
      <Kpi
        icon={AlertTriangle}
        tone="bg-danger-50 text-danger"
        label="شهریهٔ معوق"
        value={owed.estimated ? '—' : faInt(owed.students)}
        unit={owed.estimated ? undefined : owed.students > 0 ? `شاگرد · ${faNum(Math.round((owed.toman / 1_000_000) * 10) / 10)} میلیون` : 'شاگرد'}
        className="border-danger/30"
        foot={
          owed.estimated ? (
            'پس از فعال‌شدن صورت‌حساب شهریه نمایش داده می‌شود'
          ) : owed.students > 0 ? (
            <RemindAll />
          ) : (
            'شهریهٔ معوقی ندارید'
          )
        }
        footTone={owed.estimated ? 'muted' : owed.students > 0 ? 'danger' : 'success'}
      />
    </section>
  );
}

/* ---------- today's classes ---------- */

const STATE: Record<CoachDashboard['today'][number]['state'], { label: string; sub: string; tone: 'success' | 'warning' | 'neutral' | 'danger'; bar: string; row: string }> = {
  recorded: { label: 'ثبت شد', sub: 'تمام شد', tone: 'success', bar: 'bg-success', row: 'bg-surface' },
  next: { label: 'منتظر', sub: 'بعدی', tone: 'warning', bar: 'bg-primary', row: 'bg-primary-50' },
  upcoming: { label: 'برنامه‌ریزی', sub: 'بعداً', tone: 'neutral', bar: 'bg-line', row: 'bg-surface' },
  unrecorded: { label: 'ثبت نشده', sub: 'تمام شد', tone: 'danger', bar: 'bg-danger', row: 'bg-surface' },
};

function TodayClasses({ d, className }: { d: CoachDashboard; className?: string }) {
  const start = useStartSession();
  return (
    <Panel
      title="کلاس‌های امروز"
      className={className}
      action={
        <Link to="/coach/attendance" className="text-sm font-bold text-primary">
          همه
        </Link>
      }
    >
      {d.today.length === 0 ? (
        <p className="rounded-control bg-surface p-4 text-center text-sm text-ink-2">امروز کلاسی در برنامه ندارید.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {d.today.map((it) => {
            const st = STATE[it.state];
            const present = it.counts ? it.counts.present + it.counts.late : 0;
            return (
              <li key={it.classId}>
                <button
                  type="button"
                  onClick={() => start.mutate({ classId: it.classId, date: d.date })}
                  disabled={start.isPending}
                  className={cn('flex w-full items-center gap-3 rounded-[16px] p-3.5 text-start sm:gap-4 sm:p-4', st.row)}
                >
                  <span className="w-12 shrink-0 text-center">
                    <span className="block text-[15px] font-extrabold text-ink">{faNum(it.start)}</span>
                    <span className="block text-[11px] text-ink-2">{st.sub}</span>
                  </span>
                  <span className={cn('h-10 w-[3px] shrink-0 rounded-pill', st.bar)} aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-bold text-ink">{it.classTitle}</span>
                    <span className="block truncate text-caption font-normal text-ink-2">
                      {it.counts
                        ? `${faInt(present)} از ${faInt(present + it.counts.absent)} حاضر`
                        : [`${faInt(it.studentCount)} هنرجو`, it.location ?? it.level].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  <Chip tone={st.tone} className="h-7">
                    {it.state === 'recorded' && <Check className="size-3.5" aria-hidden="true" />}
                    {it.state === 'next' && <Clock3 className="size-3.5" aria-hidden="true" />}
                    {st.label}
                  </Chip>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

/* ---------- near badge ---------- */

function NearBadge({ d, className }: { d: CoachDashboard; className?: string }) {
  return (
    <Panel
      title="نزدیک به نشان"
      subtitle="مهارت‌هایی که بالای ۸۵٪ رسیده‌اند"
      className={className}
      action={
        <Button asChild variant="outline" size="sm">
          <Link to="/coach/progress">ثبت پیشرفت</Link>
        </Button>
      }
    >
      {d.nearBadge.length === 0 ? (
        <p className="rounded-control bg-surface p-4 text-center text-sm text-ink-2">هنوز مهارتی به ۸۵٪ نرسیده است.</p>
      ) : (
        <ul className="divide-y divide-line">
          {d.nearBadge.map((r, i) => (
            <li key={`${r.studentId}-${r.skillKey}`}>
              <Link
                to={`/coach/progress?student=${r.studentId}&skill=${r.skillKey}`}
                className="flex items-center gap-3 py-3.5 hover:opacity-90"
              >
                <PersonAvatar id={r.studentId} name={r.name} size={42} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-bold text-ink">{r.name}</span>
                  <span className="block truncate text-caption font-normal text-ink-2">{r.skillName}</span>
                </span>
                <span className="h-1.5 w-20 overflow-hidden rounded-pill bg-surface sm:w-[120px]" aria-hidden="true">
                  <span className={cn('block h-full rounded-pill', i === 0 ? 'bg-saffron' : 'bg-primary')} style={{ width: `${r.value}%` }} />
                </span>
                <span className="w-10 text-end text-[13px] font-extrabold text-ink">{faPercent(r.value)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/* ---------- needs attention ---------- */

function AttentionCard({ icon: Icon, tone, title, sub, to }: { icon: LucideIcon; tone: string; title: string; sub: string; to: string }) {
  return (
    <li>
      <Link to={to} className={cn('flex items-center gap-3 rounded-[16px] p-3.5', tone)}>
        <span className="grid size-10 shrink-0 place-items-center rounded-control bg-white">
          <Icon className="size-[18px]" aria-hidden="true" />
        </span>
        <span className="min-w-0">
          <span className="block text-[14px] font-bold text-ink">{title}</span>
          <span className="block truncate text-caption font-normal text-ink-2">{sub}</span>
        </span>
      </Link>
    </li>
  );
}

function Attention({ d, className }: { d: CoachDashboard; className?: string }) {
  const a = d.attention;
  const empty = !a.absentStreaks.length && !a.pendingRequests && !a.programsToUpdate.length;
  return (
    <Panel title="نیاز به توجه" className={className}>
      {empty ? (
        <p className="rounded-control bg-surface p-4 text-center text-sm text-ink-2">همه‌چیز مرتب است.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {a.absentStreaks.slice(0, 2).map((s) => (
            <AttentionCard
              key={s.studentId}
              icon={AlertTriangle}
              tone="bg-danger-50 [&_svg]:text-danger"
              title={`${faInt(s.count)} غیبت پشت سر هم`}
              sub={[s.name, s.classTitle].filter(Boolean).join(' · ')}
              to={`/coach/students/${s.studentId}`}
            />
          ))}
          {a.pendingRequests > 0 && (
            <AttentionCard
              icon={UserRound}
              tone="bg-primary-50 [&_svg]:text-primary"
              title={`${faInt(a.pendingRequests)} درخواست عضویت`}
              sub="با کد مربی شما · در انتظار تأیید سکو"
              to="/coach/students"
            />
          )}
          {a.programsToUpdate.map((p) => (
            <AttentionCard
              key={p.programId}
              icon={ClipboardList}
              tone="bg-saffron-50 [&_svg]:text-saffron"
              title={p.title}
              sub={`آخرین به‌روزرسانی ${faRelative(p.updatedAt)}`}
              to={`/coach/programs/${p.programId}`}
            />
          ))}
        </ul>
      )}
    </Panel>
  );
}

/* ---------- charts ---------- */

function AttendanceChart({ d, className }: { d: CoachDashboard; className?: string }) {
  const latest = d.attendanceWeekly.at(-1)?.rate ?? null;
  const above = latest !== null && latest >= d.attendanceTarget;
  return (
    <Panel
      title="نرخ حضور هفتگی"
      subtitle="همهٔ کلاس‌ها · ۸ هفتهٔ اخیر"
      className={className}
      action={
        latest !== null && (
          <Chip tone={above ? 'success' : 'warning'}>
            {above && <Check className="size-3.5" aria-hidden="true" />}
            {above ? 'بالای' : 'زیر'} هدف {faPercent(d.attendanceTarget)}
          </Chip>
        )
      }
    >
      <WeeklyBars data={d.attendanceWeekly} className="mt-2" />
    </Panel>
  );
}

function RevenueChart({ d, className }: { d: CoachDashboard; className?: string }) {
  const [range, setRange] = useState<3 | 6>(6);
  const data = d.revenueMonthly.slice(-range);
  return (
    <Panel
      title="روند درآمد ماهانه"
      subtitle={d.stats.revenue.estimated ? 'میلیون تومان · تخمین از شهریهٔ کلاس‌ها' : 'میلیون تومان · شهریه‌های دریافتی'}
      className={className}
      action={
        <div role="group" aria-label="بازهٔ زمانی" className="flex rounded-control bg-surface p-1">
          {([3, 6] as const).map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={range === r}
              onClick={() => setRange(r)}
              className={cn('h-8 rounded-[9px] px-3 text-[12.5px] font-semibold whitespace-nowrap', range === r ? 'bg-white text-ink shadow-sm' : 'text-ink-2')}
            >
              {faNum(r)} ماه
            </button>
          ))}
        </div>
      }
    >
      <RevenueLine data={data} className="mt-2" />
    </Panel>
  );
}

/* ---------- invites banner ---------- */

function InvitesBanner() {
  const { data } = useQuery({ queryKey: coachKeys.invites(), queryFn: fetchInvites });
  if (!data?.length) return null;
  const first = data[0];
  return (
    <Link
      to="/coach/invites"
      className="mb-5 flex items-center gap-3 rounded-card border border-primary/20 bg-primary-50 p-4 text-ink"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-control bg-white text-primary">
        <Building2 className="size-5" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1 text-sm">
        <span className="block font-bold">
          دعوت {first.name}
          {data.length > 1 ? ` و ${faInt(data.length - 1)} باشگاه دیگر` : ''}
        </span>
        <span className="block text-caption font-normal text-ink-2">برای همکاری با باشگاه، دعوت را بررسی کنید.</span>
      </span>
      <span className="text-sm font-bold text-primary">بررسی</span>
    </Link>
  );
}

/* ---------- unread parent messages ---------- */

function MessagesBanner() {
  const { data: n } = useUnreadMessages();
  if (!n) return null;
  return (
    <Link to="/coach/messages" className="mb-5 flex items-center gap-3 rounded-card border border-primary/20 bg-primary-50 p-4 text-ink">
      <span className="grid size-10 shrink-0 place-items-center rounded-control bg-white text-primary">
        <MessageSquare className="size-5" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1 text-sm font-bold">{faInt(n)} پیام خوانده‌نشده از والدین</span>
      <span className="text-sm font-bold text-primary">مشاهده</span>
    </Link>
  );
}

/** Coach home (board 04): next action first, then four numbers, then trends and lists. */
export default function CoachDashboardPage() {
  const q = useQuery({ queryKey: coachKeys.dashboard(), queryFn: fetchDashboard, refetchInterval: 120_000 });
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <LoadError error={q.error} />;
  const d = q.data;
  return (
    <div>
      <Header d={d} />
      <InvitesBanner />
      <MessagesBanner />
      <div className="mb-4 empty:hidden lg:mb-5">
        <GettingStarted role="coach" />
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,2fr)] lg:gap-5">
        <NextClassCard d={d} />
        <Kpis d={d} />
      </div>
      <div className="mt-4 grid grid-cols-1 gap-4 lg:mt-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-5">
        <RevenueChart d={d} />
        <AttendanceChart d={d} />
      </div>
      <div className="mt-4 grid grid-cols-1 gap-4 lg:mt-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1.45fr)_minmax(0,0.95fr)] lg:gap-5">
        <TodayClasses d={d} />
        <NearBadge d={d} />
        <Attention d={d} />
      </div>
      <CoachAdBox />
      <CoachStoreLink className="mt-5" />
      <Button asChild size="lg" className="mt-5 w-full sm:hidden">
        <Link to="/coach/classes/new">
          <Plus aria-hidden="true" />
          کلاس جدید
        </Link>
      </Button>
    </div>
  );
}
