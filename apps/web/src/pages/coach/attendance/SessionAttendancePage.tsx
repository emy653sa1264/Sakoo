import type { AttendanceStatus } from '@seko/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, CheckCircle2, Clock3, X, type LucideIcon } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { coachKeys, fetchSession, recordAttendance, type SessionDetail } from '@/features/coach/api';
import { ATTENDANCE_LABEL, tehranToday } from '@/features/coach/labels';
import { LoadError, Loading, PageHeader, PersonAvatar } from '@/features/coach/ui';
import { faInt, faNum, faPercent, faWeekdayDate } from '@/lib/format';
import { cn } from '@/lib/utils';

const OPTIONS: { status: AttendanceStatus; icon: LucideIcon; on: string }[] = [
  { status: 'present', icon: Check, on: 'bg-success text-white border-success' },
  { status: 'late', icon: Clock3, on: 'bg-[#C77A06] text-white border-[#C77A06]' },
  { status: 'absent', icon: X, on: 'bg-danger text-white border-danger' },
];

type Marks = Record<string, AttendanceStatus>;
const initialMarks = (s: SessionDetail): Marks => Object.fromEntries(s.students.map((x) => [x.id, x.status ?? 'present']));

/** Fast one-hand attendance (board 05): three states per student, «حاضر» by default, one save for all. */
export default function SessionAttendancePage() {
  const { sessionId = '' } = useParams();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: coachKeys.session(sessionId), queryFn: () => fetchSession(sessionId) });
  const [marks, setMarks] = useState<Marks>({});
  const [savedAt, setSavedAt] = useState<string | null>(null);

  const dataKey = q.data ? `${q.data.id}:${q.data.recordedAt ?? ''}` : '';
  useEffect(() => {
    if (q.data) setMarks(initialMarks(q.data));
    // reset only when a different session / recording arrives
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataKey]);

  const save = useMutation({
    mutationFn: () => recordAttendance(sessionId, q.data!.students.map((s) => ({ studentId: s.id, status: marks[s.id] ?? 'present' }))),
    onSuccess: (s) => {
      qc.setQueryData(coachKeys.session(sessionId), s);
      qc.invalidateQueries({ queryKey: coachKeys.all });
      setSavedAt(new Date().toISOString());
      toast.success('حضور و غیاب ثبت شد');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const counts = useMemo(() => {
    const c = { present: 0, late: 0, absent: 0 };
    for (const v of Object.values(marks)) c[v]++;
    return c;
  }, [marks]);

  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <LoadError error={q.error} />;
  const s = q.data;
  const future = s.date > tehranToday();
  const n = s.students.length;

  return (
    <div className="mx-auto max-w-2xl pb-28">
      <PageHeader
        title={s.classTitle}
        subtitle={`${faWeekdayDate(`${s.date}T12:00:00+03:30`)} · ${faNum(s.start)}${s.location ? ` · ${s.location}` : ''}`}
        back={{ to: '/coach/attendance', label: 'بازگشت به حضور و غیاب' }}
      />

      <div role="group" aria-label="خلاصهٔ حضور" className="grid grid-cols-3 gap-2.5">
        {(
          [
            ['present', 'text-success'],
            ['absent', 'text-danger'],
            ['late', 'text-[#C77A06]'],
          ] as const
        ).map(([k, tone]) => (
          <div key={k} className="rounded-card border border-line/70 bg-white py-3 text-center">
            <div className={cn('text-[24px] leading-tight font-black', tone)}>{faInt(counts[k])}</div>
            <div className="text-caption font-normal text-ink-2">{ATTENDANCE_LABEL[k]}</div>
          </div>
        ))}
      </div>

      {savedAt && (
        <div role="status" className="mt-4 flex items-center gap-2 rounded-control bg-success-50 px-4 py-3 text-sm font-semibold text-success">
          <CheckCircle2 className="size-5" aria-hidden="true" />
          حضور و غیاب ثبت شد
          <Link to="/coach/attendance" className="ms-auto text-primary">
            بازگشت
          </Link>
        </div>
      )}
      {!savedAt && s.recorded && (
        <p className="mt-4 rounded-control bg-primary-50 px-4 py-3 text-sm text-primary">این جلسه قبلاً ثبت شده؛ تغییرات جایگزین ثبت قبلی می‌شود.</p>
      )}
      {future && <p className="mt-4 rounded-control bg-warning-50 px-4 py-3 text-sm text-warning">حضور و غیاب جلسه‌های آینده را نمی‌توان ثبت کرد.</p>}

      <div className="mt-5 mb-2.5 flex items-center justify-between">
        <span className="text-[15px] font-bold text-ink">{faInt(n)} هنرجو</span>
        <button
          type="button"
          className="text-sm font-bold text-primary"
          onClick={() => setMarks(Object.fromEntries(s.students.map((x) => [x.id, 'present' as const])))}
        >
          همه حاضر
        </button>
      </div>

      {n === 0 ? (
        <p className="rounded-card bg-white p-6 text-center text-sm text-ink-2">
          هنوز هنرجویی در این کلاس نیست.{' '}
          <Link to={`/coach/classes/${s.classId}`} className="font-bold text-primary">
            افزودن هنرجو
          </Link>
        </p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {s.students.map((st) => {
            const mark = marks[st.id] ?? 'present';
            return (
              <li
                key={st.id}
                className={cn(
                  'flex items-center gap-3 rounded-card border bg-white p-3 transition-colors',
                  mark === 'absent' ? 'border-danger/40' : 'border-line/70',
                )}
              >
                <PersonAvatar id={st.id} name={st.name} size={42} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-bold text-ink">{st.name}</span>
                  {st.absentStreak >= 2 ? (
                    <span className="block text-caption text-danger">{faInt(st.absentStreak)} غیبت متوالی</span>
                  ) : (
                    <span className="block text-caption font-normal text-ink-2">
                      {st.attendanceRate === null ? 'اولین جلسه' : `حضور ${faPercent(st.attendanceRate)}`}
                    </span>
                  )}
                </span>
                <span role="radiogroup" aria-label={st.name} className="flex shrink-0 gap-1.5">
                  {OPTIONS.map((o) => {
                    const on = mark === o.status;
                    return (
                      <button
                        key={o.status}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        aria-label={ATTENDANCE_LABEL[o.status]}
                        onClick={() => setMarks((m) => ({ ...m, [st.id]: o.status }))}
                        className={cn(
                          'grid size-11 place-items-center rounded-[12px] border transition-colors',
                          on ? o.on : 'border-transparent bg-transparent text-ink-2/70 hover:bg-surface',
                        )}
                      >
                        <o.icon className="size-5" strokeWidth={on ? 2.6 : 2} aria-hidden="true" />
                      </button>
                    );
                  })}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      <div className="fixed inset-x-0 bottom-16 z-20 border-t border-line bg-white/95 p-3 backdrop-blur lg:bottom-0 lg:ms-[264px]">
        <div className="mx-auto max-w-2xl">
          <Button size="lg" className="w-full" disabled={!n || future || save.isPending} onClick={() => save.mutate()}>
            ثبت حضور و غیاب · {faInt(n)} نفر
          </Button>
        </div>
      </div>
    </div>
  );
}
