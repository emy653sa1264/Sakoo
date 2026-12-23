import {
  AnnouncementAudienceLabels,
  AnnouncementAudiences,
  AnnouncementInput,
  type AnnouncementAudience,
  type AnnouncementDto,
  type ClubAttendanceDto,
  type ClubClassRow,
  type ClubFinanceDto,
  type ClubJoinRow,
  type ClubProgramRow,
  type ClubProgressRow,
} from '@seko/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CalendarCheck, Megaphone, TrendingDown, TrendingUp, UserX, Wallet } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { Field, FormAlert } from '@/components/auth/fields';
import { EmptyState } from '@/components/common/EmptyState';
import { StatCard } from '@/components/common/StatCard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Textarea } from '@/components/ui/textarea';
import { WEEKDAYS } from '@/features/coach/labels';
import { Panel } from '@/features/coach/ui';
import { DataTable, MonthSelect, percentOrDash, Report, Select } from '@/features/sport-clubs/Report';
import { api } from '@/lib/api';
import { faDate, faMoney, faNum, faPercent, faRelative } from '@/lib/format';

const isEmptyList = (d: unknown[]) => !d.length;

/** `/club/classes` */
export function ClubClassesPage() {
  return (
    <Report<ClubClassRow[]> title="کلاس‌ها" subtitle="کلاس‌های فعال مربیان باشگاه" path="/club/classes" isEmpty={isEmptyList} empty="مربیان باشگاه هنوز کلاسی نساخته‌اند">
      {(rows) => (
        <DataTable
          label="کلاس‌ها"
          heads={['کلاس', 'مربی', 'رشته', 'زمان', 'مکان', 'هنرجو از ظرفیت']}
          rows={rows.map((c) => ({
            key: c.id,
            cells: [
              c.title,
              c.coachName,
              c.disciplineName,
              c.schedule.map((s) => `${WEEKDAYS[s.weekday]} ${faNum(s.start)}`).join('، ') || '—',
              c.location || '—',
              `${faNum(c.students)} از ${faNum(c.capacity)}`,
            ],
          }))}
        />
      )}
    </Report>
  );
}

/** `/club/programs` */
export function ClubProgramsPage() {
  return (
    <Report<ClubProgramRow[]> title="برنامه‌های تمرینی" subtitle="برنامه‌های در حال اجرای مربیان باشگاه" path="/club/programs" isEmpty={isEmptyList} empty="برنامهٔ در حال اجرایی وجود ندارد">
      {(rows) => (
        <DataTable
          label="برنامه‌های تمرینی"
          heads={['برنامه', 'مربی', 'رشته', 'هفته', 'جلسه در هفته', 'هنرجو']}
          rows={rows.map((p) => ({
            key: p.id,
            cells: [p.title, p.coachName, p.disciplineName, `${faNum(p.currentWeek)} از ${faNum(p.weeks)}`, faNum(p.sessionsPerWeek), faNum(p.students)],
          }))}
        />
      )}
    </Report>
  );
}

/** `/club/attendance` */
export function ClubAttendancePage() {
  const [back, setBack] = useState(0);
  return (
    <Report<ClubAttendanceDto> title="حضور و غیاب" subtitle="آنچه مربیان باشگاه در این ماه ثبت کرده‌اند" path="/club/attendance" query={{ back }} filter={<MonthSelect value={back} onChange={setBack} />} isEmpty={(d) => !d.rows.length} empty="در این ماه حضور و غیابی ثبت نشده است">
      {(d) => (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard icon={CalendarCheck} label="جلسهٔ برگزارشده" value={d.total.sessions} />
            <StatCard icon={TrendingUp} label="نرخ حضور" value={percentOrDash(d.total.rate)} tone="success" />
            <StatCard icon={UserX} label="غیبت" value={d.total.absent} tone="danger" />
          </div>
          <DataTable
            label={`حضور و غیاب ${d.label}`}
            heads={['کلاس', 'مربی', 'جلسه', 'حاضر', 'با تأخیر', 'غایب', 'نرخ حضور']}
            rows={d.rows.map((r) => ({ key: r.id, cells: [r.title, r.coachName, faNum(r.sessions), faNum(r.present), faNum(r.late), faNum(r.absent), percentOrDash(r.rate)] }))}
          />
        </>
      )}
    </Report>
  );
}

/** `/club/progress` */
export function ClubProgressPage() {
  return (
    <Report<ClubProgressRow[]> title="گزارش پیشرفت" subtitle="میانگین مهارت‌هایی که مربی برای هر هنرجو ثبت کرده است" path="/club/progress" isEmpty={isEmptyList} empty="هنوز ارزیابی مهارتی ثبت نشده است">
      {(rows) => (
        <DataTable
          label="پیشرفت هنرجویان"
          heads={['هنرجو', 'مربی', 'میانگین', 'مهارت', 'آخرین ارزیابی']}
          rows={rows.map((r) => ({
            key: `${r.studentId}:${r.coachName}`,
            cells: [
              r.name,
              r.coachName,
              <span key="p" className="flex items-center gap-2"><Progress value={r.average} aria-label={`میانگین ${r.name}`} className="w-24" />{faPercent(r.average)}</span>,
              faNum(r.skills),
              faDate(r.updatedAt),
            ],
          }))}
        />
      )}
    </Report>
  );
}

const RANGES = [[1, 'این ماه'], [3, '۳ ماه'], [6, '۶ ماه'], [12, '۱۲ ماه']] as const;
/** `/club/finance` */
export function ClubFinancePage() {
  const [months, setMonths] = useState<number>(6);
  return (
    <Report<ClubFinanceDto> title="گزارش مالی" subtitle="درآمد و هزینهٔ کیف پول باشگاه، بدون شارژ و برداشت. درآمد مربیان خصوصی است و اینجا نمی‌آید." path="/club/finance" query={{ months }} filter={<Select label="بازه" value={months} options={RANGES} onChange={setMonths} />}>
      {(d) => (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard icon={Wallet} label="موجودی کیف پول" value={d.balance} unit="تومان" />
            <StatCard icon={TrendingUp} label="درآمد بازه" value={d.income} unit="تومان" tone="success" />
            <StatCard icon={TrendingDown} label="هزینهٔ بازه" value={d.expense} unit="تومان" tone="danger" />
          </div>
          <DataTable label="ماه به ماه" heads={['ماه', 'درآمد', 'هزینه', 'خالص']} rows={d.months.map((m, i) => ({ key: String(i), cells: [m.label, faMoney(m.income), faMoney(m.expense), faMoney(m.income - m.expense)] }))} />
          {d.kinds.length > 0 && <DataTable label="به تفکیک نوع" heads={['نوع', 'جمع']} rows={d.kinds.map((k) => ({ key: k.label, cells: [k.label, faMoney(k.total)] }))} />}
          <Button asChild variant="outline"><Link to="/club/wallet">کیف پول و برداشت</Link></Button>
        </>
      )}
    </Report>
  );
}

const DAYS = [[30, '۳۰ روز اخیر'], [90, '۹۰ روز اخیر'], [365, 'یک سال اخیر']] as const;
/** `/club/registrations` */
export function ClubRegistrationsPage() {
  const [days, setDays] = useState<number>(30);
  return (
    <Report<ClubJoinRow[]> title="ثبت‌نام‌ها" subtitle="هنرجویانی که تازه به مربیان باشگاه پیوسته‌اند" path="/club/registrations" query={{ days }} filter={<Select label="بازه" value={days} options={DAYS} onChange={setDays} />} isEmpty={isEmptyList} empty="در این بازه هنرجوی جدیدی ثبت‌نام نکرده است">
      {(rows) => <DataTable label="ثبت‌نام‌ها" heads={['هنرجو', 'مربی', 'تاریخ پیوستن']} rows={rows.map((r, i) => ({ key: `${i}:${r.name}`, cells: [r.name, r.coachName, faDate(r.since)] }))} />}
    </Report>
  );
}

const PATH = '/club/announcements';
/** `/club/announcements` — sent as a notification to everyone chosen. */
export function ClubAnnouncementsPage() {
  const qc = useQueryClient();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [audience, setAudience] = useState<AnnouncementAudience>('all');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const m = useMutation({
    mutationFn: (input: AnnouncementInput) => api<AnnouncementDto>(PATH, { method: 'POST', body: input }),
    onSuccess: (a) => {
      toast.success(`اطلاعیه برای ${faNum(a.recipients)} نفر فرستاده شد.`);
      setTitle('');
      setBody('');
      void qc.invalidateQueries({ queryKey: ['report', PATH] });
    },
  });
  return (
    <Report<AnnouncementDto[]> title="اطلاعیه‌ها" subtitle="پیام کوتاه به مربیان، هنرجویان و والدین باشگاه؛ روزی حداکثر ۵ اطلاعیه" path={PATH}>
      {(list) => (
        <>
          <Panel title="اطلاعیهٔ جدید">
            <form
              noValidate
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                const r = AnnouncementInput.safeParse({ title, body, audience });
                setErrors(r.success ? {} : Object.fromEntries(r.error.issues.map((i) => [String(i.path[0]), i.message])));
                if (r.success) m.mutate(r.data);
              }}
            >
              <Field label="عنوان" required error={errors.title}>{(p) => <Input {...p} maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} />}</Field>
              <Field label="متن" required error={errors.body}>{(p) => <Textarea {...p} rows={4} maxLength={600} value={body} onChange={(e) => setBody(e.target.value)} />}</Field>
              <Select label="گیرندگان" value={audience} options={AnnouncementAudiences.map((a) => [a, AnnouncementAudienceLabels[a]] as const)} onChange={setAudience} />
              {m.error && <FormAlert>{m.error.message}</FormAlert>}
              <Button type="submit" disabled={m.isPending}>{m.isPending ? 'در حال ارسال…' : 'ارسال اطلاعیه'}</Button>
            </form>
          </Panel>
          <Panel title="فرستاده‌شده‌ها">
            {!list.length ? (
              <EmptyState icon={Megaphone} title="هنوز اطلاعیه‌ای نفرستاده‌اید" />
            ) : (
              <ul className="divide-y divide-line">
                {list.map((a) => (
                  <li key={a.id} className="py-4 first:pt-0 last:pb-0">
                    <p className="font-extrabold break-words text-ink">{a.title}</p>
                    <p className="mt-1 text-sm leading-7 break-words whitespace-pre-line text-ink">{a.body}</p>
                    <p className="mt-1 text-caption font-normal text-ink-2">{`${AnnouncementAudienceLabels[a.audience]} · ${faNum(a.recipients)} نفر · ${faRelative(a.createdAt)}`}</p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </>
      )}
    </Report>
  );
}
