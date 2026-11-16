import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, CalendarDays, ClipboardCheck, ClipboardList, MapPin, Pencil, UserMinus, UserPlus, Users, Wallet } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  archiveClass,
  coachKeys,
  enrollStudents,
  fetchClass,
  fetchClassSessions,
  fetchPrograms,
  fetchStudents,
  openSession,
  unenrollStudent,
  type ClassDetail,
} from '@/features/coach/api';
import { faRange, tehranToday, WEEKDAYS } from '@/features/coach/labels';
import { Chip, LoadError, Loading, PageHeader, Panel, PersonAvatar } from '@/features/coach/ui';
import { faDate, faInt, faMoney } from '@/lib/format';

function EnrollDialog({ c, open, onOpenChange }: { c: ClassDetail; open: boolean; onOpenChange: (v: boolean) => void }) {
  const qc = useQueryClient();
  const students = useQuery({ queryKey: coachKeys.students(), queryFn: fetchStudents, enabled: open });
  const [picked, setPicked] = useState<string[]>([]);
  const inClass = new Set(c.students.map((s) => s.id));
  const candidates = (students.data ?? []).filter((s) => !inClass.has(s.id));
  const room = c.capacity - c.studentCount;
  const enroll = useMutation({
    mutationFn: () => enrollStudents(c.id, picked),
    onSuccess: (updated) => {
      qc.setQueryData(coachKeys.class(c.id), updated);
      qc.invalidateQueries({ queryKey: coachKeys.all });
      toast.success(`${faInt(picked.length)} هنرجو به کلاس اضافه شد`);
      setPicked([]);
      onOpenChange(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir="rtl" className="max-h-[85dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-start text-lg font-extrabold">افزودن هنرجو به کلاس</DialogTitle>
          <DialogDescription className="text-start">
            {room > 0 ? `${faInt(room)} جای خالی باقی مانده است.` : 'ظرفیت کلاس تکمیل است.'}
          </DialogDescription>
        </DialogHeader>
        {students.isLoading ? (
          <Loading className="min-h-32" />
        ) : candidates.length === 0 ? (
          <p className="rounded-control bg-surface p-4 text-center text-sm text-ink-2">همهٔ شاگردان شما در این کلاس هستند.</p>
        ) : (
          <ul className="divide-y divide-line">
            {candidates.map((s) => {
              const checked = picked.includes(s.id);
              return (
                <li key={s.id}>
                  <label className="flex cursor-pointer items-center gap-3 py-2.5">
                    <input
                      type="checkbox"
                      className="size-5 accent-primary"
                      checked={checked}
                      disabled={!checked && picked.length >= room}
                      onChange={() => setPicked((p) => (checked ? p.filter((x) => x !== s.id) : [...p, s.id]))}
                    />
                    <PersonAvatar id={s.id} name={s.name} size={34} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold text-ink">{s.name}</span>
                      <span className="block truncate text-caption font-normal text-ink-2">
                        {s.classes.length ? s.classes.map((x) => x.title).join('، ') : 'بدون کلاس'}
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
        <DialogFooter>
          <Button disabled={!picked.length || enroll.isPending} onClick={() => enroll.mutate()} className="w-full">
            <UserPlus aria-hidden="true" />
            افزودن {faInt(picked.length)} هنرجو
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Class detail: schedule, roster with enrolment, past sessions and quick attendance. */
export default function ClassDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: coachKeys.class(id), queryFn: () => fetchClass(id) });
  const sessions = useQuery({ queryKey: coachKeys.classSessions(id), queryFn: () => fetchClassSessions(id) });
  const programs = useQuery({ queryKey: coachKeys.programs(), queryFn: fetchPrograms });
  const [enrollOpen, setEnrollOpen] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [archiving, setArchiving] = useState(false);

  const start = useMutation({
    mutationFn: () => openSession(id, tehranToday()),
    onSuccess: (s) => navigate(`/coach/attendance/${s.id}`),
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: (sid: string) => unenrollStudent(id, sid),
    onSuccess: (updated) => {
      qc.setQueryData(coachKeys.class(id), updated);
      qc.invalidateQueries({ queryKey: coachKeys.students() });
      setRemoving(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const archive = useMutation({
    mutationFn: () => archiveClass(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: coachKeys.all });
      toast.success('کلاس بایگانی شد');
      navigate('/coach/classes');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <LoadError error={q.error} />;
  const c = q.data;
  const program = c.programId ? programs.data?.find((p) => p.id === c.programId) : undefined;
  const today = tehranToday();
  const todayWd = (new Date(`${today}T12:00:00Z`).getUTCDay() + 1) % 7;
  const hasClassToday = c.schedule.some((s) => s.weekday === todayWd);

  return (
    <div>
      <PageHeader
        title={c.title}
        subtitle={[c.disciplineName, c.level].filter(Boolean).join(' · ')}
        back={{ to: '/coach/classes', label: 'بازگشت به کلاس‌ها' }}
        actions={
          <>
            <Button variant="outline" asChild>
              <Link to={`/coach/classes/${c.id}/edit`}>
                <Pencil aria-hidden="true" />
                ویرایش
              </Link>
            </Button>
            {c.active && (
              <Button onClick={() => start.mutate()} disabled={start.isPending}>
                <ClipboardCheck aria-hidden="true" />
                حضور و غیاب امروز
              </Button>
            )}
          </>
        }
      />
      {!c.active && <Chip className="mb-4">این کلاس بایگانی شده است</Chip>}
      {c.active && !hasClassToday && (
        <p className="mb-4 rounded-control bg-warning-50 px-4 py-3 text-sm text-warning">
          امروز در برنامهٔ هفتگی این کلاس نیست.
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] lg:gap-5">
        <div className="space-y-4">
          <Panel title="برنامهٔ کلاس">
            <ul className="space-y-3 text-sm">
              {[...c.schedule]
                .sort((a, b) => a.weekday - b.weekday)
                .map((s) => (
                  <li key={s.weekday} className="flex items-center justify-between gap-3">
                    <span className="flex items-center gap-2 font-semibold text-ink">
                      <CalendarDays className="size-4 text-primary" aria-hidden="true" />
                      {WEEKDAYS[s.weekday]}
                    </span>
                    <span className="text-ink-2">{faRange(s.start, s.end)}</span>
                  </li>
                ))}
            </ul>
            <ul className="mt-4 space-y-2.5 border-t border-line pt-4 text-sm text-ink-2">
              {c.location && (
                <li className="flex items-center gap-2">
                  <MapPin className="size-4" aria-hidden="true" />
                  {c.location}
                </li>
              )}
              <li className="flex items-center gap-2">
                <Users className="size-4" aria-hidden="true" />
                {faInt(c.studentCount)} از {faInt(c.capacity)} هنرجو
              </li>
              <li className="flex items-center gap-2">
                <Wallet className="size-4" aria-hidden="true" />
                شهریهٔ ماهانه {faMoney(c.feeToman)}
              </li>
              <li className="flex items-center gap-2">
                <ClipboardList className="size-4" aria-hidden="true" />
                {program ? (
                  <Link to={`/coach/programs/${program.id}`} className="font-semibold text-primary">
                    {program.title} · هفتهٔ {faInt(program.currentWeek)}
                  </Link>
                ) : (
                  <Link to="/coach/programs" className="text-primary">
                    برنامهٔ تمرینی تعیین نشده
                  </Link>
                )}
              </li>
            </ul>
          </Panel>

          <Panel title="جلسه‌های اخیر">
            {sessions.isLoading ? (
              <Loading className="min-h-24" />
            ) : !sessions.data?.length ? (
              <p className="text-sm text-ink-2">هنوز جلسه‌ای ثبت نشده است.</p>
            ) : (
              <ul className="divide-y divide-line">
                {sessions.data.slice(0, 8).map((s) => (
                  <li key={s.id}>
                    <Link to={`/coach/attendance/${s.id}`} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <span className="font-semibold text-ink">{faDate(`${s.date}T12:00:00+03:30`)}</span>
                      {s.recorded ? (
                        <span className="text-ink-2">
                          {faInt(s.counts.present + s.counts.late)} حاضر · {faInt(s.counts.absent)} غایب
                        </span>
                      ) : (
                        <Chip tone="warning">ثبت نشده</Chip>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <Panel
          id="roster-title"
          title={`هنرجویان کلاس (${faInt(c.studentCount)})`}
          action={
            c.active && (
              <Button size="sm" variant="outline" onClick={() => setEnrollOpen(true)} disabled={c.studentCount >= c.capacity}>
                <UserPlus aria-hidden="true" />
                افزودن هنرجو
              </Button>
            )
          }
        >
          {c.students.length === 0 ? (
            <p className="rounded-control bg-surface p-4 text-center text-sm text-ink-2">هنوز هنرجویی در این کلاس نیست.</p>
          ) : (
            <ul className="divide-y divide-line">
              {c.students.map((s) => (
                <li key={s.id} className="flex items-center gap-3 py-2.5">
                  <Link to={`/coach/students/${s.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                    <PersonAvatar id={s.id} name={s.name} size={38} />
                    <span className="truncate text-[15px] font-bold text-ink">{s.name}</span>
                  </Link>
                  {c.active &&
                    (removing === s.id ? (
                      <span className="flex gap-1.5">
                        <Button size="sm" variant="destructive" onClick={() => remove.mutate(s.id)} disabled={remove.isPending}>
                          تأیید حذف
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => setRemoving(null)}>
                          انصراف
                        </Button>
                      </span>
                    ) : (
                      <Button size="icon-sm" variant="ghost" aria-label={`حذف ${s.name} از کلاس`} onClick={() => setRemoving(s.id)}>
                        <UserMinus aria-hidden="true" />
                      </Button>
                    ))}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {c.active && (
        <div className="mt-6 flex justify-end">
          {archiving ? (
            <span className="flex flex-wrap items-center gap-2 text-sm text-ink-2">
              کلاس بایگانی شود؟ سابقهٔ حضور حفظ می‌شود.
              <Button size="sm" variant="destructive" onClick={() => archive.mutate()} disabled={archive.isPending}>
                بایگانی
              </Button>
              <Button size="sm" variant="outline" onClick={() => setArchiving(false)}>
                انصراف
              </Button>
            </span>
          ) : (
            <Button variant="ghost" size="sm" className="text-ink-2" onClick={() => setArchiving(true)}>
              <Archive aria-hidden="true" />
              بایگانی کلاس
            </Button>
          )}
        </div>
      )}
      <EnrollDialog c={c} open={enrollOpen} onOpenChange={setEnrollOpen} />
    </div>
  );
}
