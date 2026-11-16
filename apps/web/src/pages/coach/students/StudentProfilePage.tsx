import { BELTS } from '@seko/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, CalendarCheck, Medal, Plus, TrendingUp, UserMinus } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { SkillArc } from '@/components/brand/SkillArc';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { awardBadge, coachKeys, fetchStudent, removeStudent, updateStudent, type StudentDetail } from '@/features/coach/api';
import { ATTENDANCE_LABEL } from '@/features/coach/labels';
import { Chip, LoadError, Loading, PageHeader, Panel, PersonAvatar } from '@/features/coach/ui';
import { faDate, faInt, faNum, faPercent } from '@/lib/format';

const BADGE_KIND: Record<StudentDetail['badges'][number]['kind'], { label: string; tone: 'primary' | 'success' | 'saffron' }> = {
  skill: { label: 'مهارت', tone: 'primary' },
  attendance: { label: 'حضور', tone: 'success' },
  manual: { label: 'مربی', tone: 'saffron' },
};

function BeltLevelForm({ s }: { s: StudentDetail }) {
  const qc = useQueryClient();
  const [belt, setBelt] = useState(s.belt ?? '');
  const [level, setLevel] = useState(s.level ?? '');
  useEffect(() => {
    setBelt(s.belt ?? '');
    setLevel(s.level ?? '');
  }, [s.belt, s.level]);
  const patch = {
    ...(belt && belt !== (s.belt ?? '') ? { belt } : {}),
    ...(level.trim() && level.trim() !== (s.level ?? '') ? { level: level.trim() } : {}),
  };
  const save = useMutation({
    mutationFn: () => updateStudent(s.id, patch),
    onSuccess: (r) => {
      qc.setQueryData<StudentDetail>(coachKeys.student(s.id), (old) => (old ? { ...old, belt: r.belt, level: r.level } : old));
      qc.invalidateQueries({ queryKey: coachKeys.students() });
      toast.success('کمربند و سطح ذخیره شد');
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const beltOptions = [...BELTS, ...(s.belt && !(BELTS as readonly string[]).includes(s.belt) ? [s.belt] : [])];
  return (
    <form
      className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        if (Object.keys(patch).length) save.mutate();
      }}
    >
      <div>
        <label htmlFor="belt" className="mb-2 block text-sm font-semibold text-ink">
          کمربند
        </label>
        <select
          id="belt"
          value={belt}
          onChange={(e) => setBelt(e.target.value)}
          className="h-12 w-full rounded-control border border-line bg-white px-3 text-base text-ink"
        >
          <option value="">انتخاب کنید</option>
          {beltOptions.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="level" className="mb-2 block text-sm font-semibold text-ink">
          سطح
        </label>
        <Input id="level" value={level} onChange={(e) => setLevel(e.target.value)} placeholder="مثلاً نونهالان" />
      </div>
      <Button type="submit" variant="outline" size="lg" disabled={!Object.keys(patch).length || save.isPending}>
        ذخیرهٔ کمربند و سطح
      </Button>
    </form>
  );
}

function AwardDialog({ s, open, onOpenChange }: { s: StudentDetail; open: boolean; onOpenChange: (v: boolean) => void }) {
  const qc = useQueryClient();
  const [title, setTitle] = useState('');
  const valid = title.trim().length >= 2 && title.trim().length <= 60;
  const award = useMutation({
    mutationFn: () => awardBadge(s.id, title.trim()),
    onSuccess: (b) => {
      qc.setQueryData<StudentDetail>(coachKeys.student(s.id), (old) => (old ? { ...old, badges: [b, ...old.badges] } : old));
      toast.success(`نشان «${b.title}» صادر شد`);
      setTitle('');
      onOpenChange(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir="rtl" className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-start text-lg font-extrabold">اعطای نشان به {s.name}</DialogTitle>
          <DialogDescription className="text-start">نشان دستی مربی؛ هنرجو و والدین مطلع می‌شوند. (جدا از گواهی رسمی)</DialogDescription>
        </DialogHeader>
        <form
          id="award-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (valid) award.mutate();
          }}
        >
          <label htmlFor="badge-title" className="mb-2 block text-sm font-semibold text-ink">
            عنوان نشان
          </label>
          <Input id="badge-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثلاً شاگرد منظم ماه" maxLength={60} />
        </form>
        <DialogFooter>
          <Button type="submit" form="award-form" className="w-full" disabled={!valid || award.isPending}>
            <Medal aria-hidden="true" />
            صدور نشان
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** «حذف از شاگردان»: ends the coach ↔ student link (the student leaves this coach's classes; payments stay). */
function RemoveDialog({ s, open, onOpenChange }: { s: StudentDetail; open: boolean; onOpenChange: (v: boolean) => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const remove = useMutation({
    mutationFn: () => removeStudent(s.id),
    onSuccess: () => {
      qc.removeQueries({ queryKey: coachKeys.student(s.id) });
      void qc.invalidateQueries({ queryKey: coachKeys.all });
      toast.success(`${s.name} از شاگردان شما حذف شد.`);
      onOpenChange(false);
      navigate('/coach/students');
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir="rtl" className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-start text-lg font-extrabold">حذف {s.name} از شاگردان؟</DialogTitle>
          <DialogDescription className="text-start">
            {s.name} از کلاس‌های شما خارج می‌شود و دیگر در فهرست شاگردان شما نیست. سوابق پرداخت شهریه باقی می‌ماند و کلاس‌های مربیان دیگرش تغییری نمی‌کند.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            انصراف
          </Button>
          <Button variant="destructive" disabled={remove.isPending} onClick={() => remove.mutate()}>
            <UserMinus aria-hidden="true" />
            حذف
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Student profile for the coach: skills (SkillArc), belt/level, badges (+ manual award), attendance. */
export default function StudentProfilePage() {
  const { id = '' } = useParams();
  const q = useQuery({ queryKey: coachKeys.student(id), queryFn: () => fetchStudent(id) });
  const [awardOpen, setAwardOpen] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <LoadError error={q.error} />;
  const s = q.data;
  const att = s.attendance;
  const total = att.present + att.late + att.absent;

  return (
    <div>
      <PageHeader
        title={s.name}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            {s.belt && <Chip tone="primary">کمربند {s.belt}</Chip>}
            {s.level && <Chip>{s.level}</Chip>}
            {s.classes.map((c) => (
              <Link key={c.id} to={`/coach/classes/${c.id}`} className="text-caption text-primary">
                {c.title}
              </Link>
            ))}
          </span>
        }
        back={{ to: '/coach/students', label: 'بازگشت به شاگردان' }}
        actions={
          <>
            <Button variant="outline" className="text-danger hover:text-danger" onClick={() => setRemoveOpen(true)}>
              <UserMinus aria-hidden="true" />
              حذف از شاگردان
            </Button>
            <Button asChild>
              <Link to={`/coach/progress?student=${s.id}`}>
                <TrendingUp aria-hidden="true" />
                ثبت پیشرفت
              </Link>
            </Button>
          </>
        }
      />
      <div className="mb-5 flex items-center gap-3 lg:hidden">
        <PersonAvatar id={s.id} name={s.name} size={52} />
        <span className="text-caption font-normal text-ink-2">
          حضور کلی {att.rate === null ? '—' : faPercent(att.rate)} · {faInt(s.badges.length)} نشان
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:gap-5">
        <div className="space-y-4">
          <Panel title="مهارت‌ها" subtitle="کمان ۱۸۰ درجه؛ با رسیدن به ۱۰۰٪ نشان دیجیتال خودکار صادر می‌شود">
            {s.skills.length === 0 ? (
              <div className="rounded-control bg-surface p-5 text-center text-sm text-ink-2">
                هنوز مهارتی ثبت نشده.{' '}
                <Link to={`/coach/progress?student=${s.id}`} className="font-bold text-primary">
                  اولین پیشرفت را ثبت کنید
                </Link>
              </div>
            ) : (
              <ul className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3">
                {s.skills.map((k) => (
                  <li key={k.skillKey} className="flex justify-center">
                    <Link to={`/coach/progress?student=${s.id}&skill=${k.skillKey}`} className="rounded-control p-1 hover:bg-surface">
                      <SkillArc
                        value={k.value}
                        size={130}
                        label={k.skillName}
                        sublabel={
                          k.lastDelta ? `${faNum(`${k.lastDelta > 0 ? '+' : '-'}${Math.abs(k.lastDelta)}`)}٪ · ${faDate(k.updatedAt)}` : faDate(k.updatedAt)
                        }
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="کمربند و سطح">
            <BeltLevelForm s={s} />
          </Panel>
        </div>

        <div className="space-y-4">
          <Panel
            title={`نشان‌ها (${faInt(s.badges.length)})`}
            action={
              <Button size="sm" variant="outline" onClick={() => setAwardOpen(true)}>
                <Plus aria-hidden="true" />
                اعطای نشان
              </Button>
            }
          >
            {s.badges.length === 0 ? (
              <p className="text-sm text-ink-2">هنوز نشانی صادر نشده است.</p>
            ) : (
              <ul className="divide-y divide-line">
                {s.badges.map((b) => (
                  <li key={b.id} className="flex items-center gap-3 py-2.5">
                    <span className="grid size-10 shrink-0 place-items-center rounded-control bg-primary-50 text-primary">
                      <Award className="size-5" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold text-ink">{b.title}</span>
                      <span className="block text-caption font-normal text-ink-2">{faDate(b.awardedAt)}</span>
                    </span>
                    <Chip tone={BADGE_KIND[b.kind].tone}>{BADGE_KIND[b.kind].label}</Chip>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="حضور و غیاب">
            <div className="grid grid-cols-3 gap-2 text-center">
              {(
                [
                  ['present', att.present, 'text-success'],
                  ['late', att.late, 'text-[#C77A06]'],
                  ['absent', att.absent, 'text-danger'],
                ] as const
              ).map(([k, v, tone]) => (
                <div key={k} className="rounded-control bg-surface py-2.5">
                  <div className={`text-xl font-black ${tone}`}>{faInt(v)}</div>
                  <div className="text-caption font-normal text-ink-2">{ATTENDANCE_LABEL[k]}</div>
                </div>
              ))}
            </div>
            <p className="mt-3 text-sm text-ink-2">
              نرخ حضور: <strong className="text-ink">{att.rate === null ? '—' : faPercent(att.rate)}</strong> از {faInt(total)} جلسه
            </p>
            {att.recent.length > 0 && (
              <ul className="mt-3 divide-y divide-line border-t border-line">
                {att.recent.map((r) => (
                  <li key={r.sessionId} className="flex items-center gap-2 py-2 text-sm">
                    <CalendarCheck className="size-4 text-ink-2" aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate text-ink">
                      {faDate(`${r.date}T12:00:00+03:30`)} · {r.classTitle}
                    </span>
                    <Chip tone={r.status === 'present' ? 'success' : r.status === 'late' ? 'warning' : 'danger'} className="h-6">
                      {ATTENDANCE_LABEL[r.status]}
                    </Chip>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
      <AwardDialog s={s} open={awardOpen} onOpenChange={setAwardOpen} />
      <RemoveDialog s={s} open={removeOpen} onOpenChange={setRemoveOpen} />
    </div>
  );
}
