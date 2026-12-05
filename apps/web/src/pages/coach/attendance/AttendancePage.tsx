import { Link } from 'react-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import { CalendarX, Check, Clock3 } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { JalaliDayPicker } from '@/components/common/JalaliDayPicker';
import { Button } from '@/components/ui/button';
import { coachKeys, fetchDay, openSession } from '@/features/coach/api';
import { faRange, tehranToday } from '@/features/coach/labels';
import { Chip, LoadError, Loading, PageHeader } from '@/features/coach/ui';
import { faInt } from '@/lib/format';

/** Day agenda for attendance: pick a class, open its session, take attendance. */
export default function AttendancePage() {
  const today = tehranToday();
  const [date, setDate] = useState(today);
  const navigate = useNavigate();
  const q = useQuery({ queryKey: coachKeys.day(date), queryFn: () => fetchDay(date === today ? undefined : date) });
  const open = useMutation({
    mutationFn: (classId: string) => openSession(classId, date),
    onSuccess: (s) => navigate(`/coach/attendance/${s.id}`),
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="حضور و غیاب" subtitle="کلاس را انتخاب کنید و با یک لمس برای هر نفر ثبت کنید." />
      <div className="mb-4">
        <JalaliDayPicker value={date} onChange={setDate} today={today} max={today} />
      </div>
      {q.isLoading ? (
        <Loading />
      ) : q.isError ? (
        <LoadError error={q.error} />
      ) : !q.data?.items.length ? (
        <EmptyState icon={CalendarX} className="bg-white" title="کلاسی در این روز ندارید" description="روزهای تمرین هر کلاس در صفحهٔ کلاس‌ها تنظیم می‌شود." action={<Button asChild><Link to="/coach/classes">رفتن به کلاس‌ها</Link></Button>} />
      ) : (
        <ul className="flex flex-col gap-3">
          {q.data.items.map((it) => (
            <li
              key={it.classId}
              aria-label={it.classTitle}
              className="flex flex-wrap items-center gap-3 rounded-card border border-line/70 bg-white p-4 shadow-card sm:flex-nowrap"
            >
              <span className="w-14 shrink-0 text-center">
                <span className="block text-[16px] font-extrabold text-ink">{faRange(it.start, it.end).split(' تا ')[0]}</span>
                <span className="block text-[11px] text-ink-2">{faRange(it.start, it.end).split(' تا ')[1]}</span>
              </span>
              <span className={`h-11 w-[3px] shrink-0 rounded-pill ${it.recorded ? 'bg-success' : 'bg-primary'}`} aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-bold text-ink">{it.classTitle}</span>
                <span className="block truncate text-caption font-normal text-ink-2">
                  {it.counts
                    ? `${faInt(it.counts.present + it.counts.late)} حاضر · ${faInt(it.counts.absent)} غایب`
                    : [`${faInt(it.studentCount)} هنرجو`, it.location].filter(Boolean).join(' · ')}
                </span>
              </span>
              {it.recorded ? (
                <span className="flex w-full items-center gap-2 sm:w-auto">
                  <Chip tone="success">
                    <Check className="size-3.5" aria-hidden="true" />
                    ثبت شد
                  </Chip>
                  <Button variant="outline" size="sm" className="ms-auto" onClick={() => navigate(`/coach/attendance/${it.sessionId}`)}>
                    ویرایش
                  </Button>
                </span>
              ) : (
                <Button size="sm" className="w-full sm:w-auto" onClick={() => open.mutate(it.classId)} disabled={open.isPending}>
                  <Clock3 aria-hidden="true" />
                  ثبت حضور
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
