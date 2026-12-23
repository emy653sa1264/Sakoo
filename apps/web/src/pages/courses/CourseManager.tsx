import { Stepper } from '@/components/common/Stepper';
import { EmptyState } from '@/components/common/EmptyState';
import { GraduationCap } from 'lucide-react';
import { CourseInput, CourseStatusLabels, type CourseAudience, type CourseDto } from '@seko/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Chip, Panel } from '@/features/coach/ui';
import { courseKeys, fetchManagedCourses, reviewCourse, saveCourse } from '@/features/courses/api';
import { uploadFile } from '@/lib/api';
import { faMoney, faNum, parseFaNumber } from '@/lib/format';

type LessonForm = { key: number; id?: string; title: string; text: string; videoFileId?: string; uploading?: number };
const blank = (): LessonForm => ({ key: Math.random(), title: '', text: '' });
const area = 'w-full rounded-control border border-line bg-white p-3 text-sm text-ink outline-none focus:border-primary';

function CourseForm({ admin, course, onDone }: { admin: boolean; course?: CourseDto; onDone: () => void }) {
  const qc = useQueryClient();
  const [title, setTitle] = useState(course?.title ?? '');
  const [description, setDescription] = useState(course?.description ?? '');
  const [price, setPrice] = useState(String(course?.price ?? ''));
  const [teacherMobile, setTeacher] = useState(course?.teacherMobile ?? '');
  const [audience, setAudience] = useState(course?.audience ?? 'all');
  const [lessons, setLessons] = useState<LessonForm[]>(() =>
    course ? course.lessons.map((l) => ({ key: Math.random(), id: l.id, title: l.title, text: l.text ?? '', videoFileId: l.videoFileId })) : [blank()],
  );
  const patch = (key: number, p: Partial<LessonForm>) => setLessons((all) => all.map((l) => (l.key === key ? { ...l, ...p } : l)));
  const platform = admin && course?.type !== 'coach';
  const save = useMutation({
    mutationFn: (body: CourseInput) => saveCourse(admin, course?.id, body),
    onSuccess: () => { toast.success(admin ? 'دوره منتشر شد.' : 'دوره برای تأیید ارسال شد.'); onDone(); return qc.invalidateQueries({ queryKey: courseKeys.all }); },
    onError: (e) => toast.error((e as Error).message),
  });
  async function video(key: number, file: File | undefined) {
    if (!file) return;
    patch(key, { uploading: 0 });
    try {
      const stored = await uploadFile('video', file, (pct) => patch(key, { uploading: pct }));
      patch(key, { videoFileId: stored.id, uploading: undefined });
    } catch (e) {
      patch(key, { uploading: undefined });
      toast.error((e as Error).message);
    }
  }
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const body: CourseInput = {
      title,
      description,
      price: parseFaNumber(price || '0'),
      audience,
      ...(platform ? { teacherMobile } : {}),
      lessons: lessons.map((l) => ({ ...(l.id ? { id: l.id } : {}), title: l.title, text: l.text, ...(l.videoFileId ? { videoFileId: l.videoFileId } : {}) })),
    };
    const parsed = CourseInput.safeParse(body);
    if (parsed.success) save.mutate(body);
    else toast.error(parsed.error.issues[0]?.message ?? 'ورودی نامعتبر است.');
  };
  return (
    <Panel title={course ? 'ویرایش دوره' : 'دورهٔ جدید'}>
      <form onSubmit={submit} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Input aria-label="عنوان دوره" placeholder="عنوان دوره" value={title} onChange={(e) => setTitle(e.target.value)} />
          <Input aria-label="قیمت (تومان)" placeholder="قیمت (تومان)" inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} />
          <select aria-label="برای چه کسانی" className="h-12 rounded-control border border-line bg-white px-3 text-sm text-ink" value={audience} onChange={(e) => setAudience(e.target.value as CourseAudience)}>
            <option value="all">برای همه</option>
            <option value="parents">فقط والدین (بخش والدین)</option>
          </select>
          {platform && <Input aria-label="موبایل مربی مدرس" placeholder="موبایل مربی مدرس" inputMode="tel" value={teacherMobile} onChange={(e) => setTeacher(e.target.value)} />}
        </div>
        <textarea aria-label="توضیح دوره" placeholder="توضیح دوره" className={area} value={description} onChange={(e) => setDescription(e.target.value)} />
        {lessons.map((l, i) => (
          <fieldset key={l.key} className="space-y-2 rounded-control border border-line p-3">
            <legend className="px-1 text-sm font-bold text-ink">درس {faNum(i + 1)}</legend>
            <Input aria-label={`عنوان درس ${i + 1}`} placeholder="عنوان درس" value={l.title} onChange={(e) => patch(l.key, { title: e.target.value })} />
            <textarea aria-label={`متن درس ${i + 1}`} placeholder="متن درس" className={area} value={l.text} onChange={(e) => patch(l.key, { text: e.target.value })} />
            <div className="flex flex-wrap items-center gap-3 text-sm text-ink-2">
              <label>ویدئو (تا ۱۰۰ مگابایت): <input type="file" accept="video/mp4,video/webm,video/quicktime" onChange={(e) => void video(l.key, e.target.files?.[0])} /></label>
              {l.uploading !== undefined ? <span>در حال بارگذاری {faNum(l.uploading)}٪</span> : l.videoFileId ? <Chip tone="success">ویدئو دارد</Chip> : null}
              {lessons.length > 1 && <Button type="button" variant="outline" className="ms-auto" onClick={() => setLessons(lessons.filter((x) => x.key !== l.key))}>حذف درس</Button>}
            </div>
          </fieldset>
        ))}
        <div className="flex flex-wrap gap-3">
          <Button type="button" variant="outline" onClick={() => setLessons([...lessons, blank()])}>افزودن درس</Button>
          <Button type="submit" disabled={save.isPending || lessons.some((l) => l.uploading !== undefined)}>{admin ? 'ذخیره و انتشار' : 'ارسال برای تأیید'}</Button>
          <Button type="button" variant="outline" onClick={onDone}>انصراف</Button>
        </div>
      </form>
    </Panel>
  );
}

/** Course list with create / edit; the admin also approves, rejects and hides. */
export function CourseManager({ admin }: { admin: boolean }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<CourseDto | 'new'>();
  const q = useQuery({ queryKey: courseKeys.managed(admin), queryFn: () => fetchManagedCourses(admin) });
  const review = useMutation({
    mutationFn: (v: { id: string; status: 'published' | 'rejected' | 'hidden'; reason?: string }) => reviewCourse(v.id, v.status, v.reason),
    onSuccess: () => qc.invalidateQueries({ queryKey: courseKeys.all }),
    onError: (e) => toast.error((e as Error).message),
  });
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-[26px] font-extrabold text-ink">{admin ? 'دوره‌ها' : 'دوره‌های من'}</h1>
        {!editing && <Button onClick={() => setEditing('new')}>دورهٔ جدید</Button>}
      </div>
      {editing && <CourseForm key={editing === 'new' ? 'new' : editing.id} admin={admin} course={editing === 'new' ? undefined : editing} onDone={() => setEditing(undefined)} />}
      <Panel title="فهرست">
        {q.data && !q.data.items.length && <EmptyState icon={GraduationCap} title="هنوز دوره‌ای ثبت نشده است" description="اولین دوره را با چند درس بسازید." action={<Button onClick={() => setEditing('new')}>ساخت دوره</Button>} />}
        <ul className="divide-y divide-line">
          {q.data?.items.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-2 py-3 text-sm">
              <Link to={`/courses/${c.id}`} className="font-bold text-ink hover:underline">{c.title}</Link>
              <span className="text-ink-2">{c.teacherName} · {faMoney(c.price)} · {faNum(c.lessonCount)} درس</span>
              <Chip tone={c.status === 'published' ? 'success' : c.status === 'pending' ? 'warning' : 'danger'}>{CourseStatusLabels[c.status]}</Chip>
              {c.audience === 'parents' && <Chip tone="primary">بخش والدین</Chip>}
              {c.rejectReason && <span className="text-danger">{c.rejectReason}</span>}
              <span className="ms-auto flex gap-2">
                {(admin || c.type === 'coach') && <Button variant="outline" onClick={() => setEditing(c)}>ویرایش</Button>}
                {admin && c.status !== 'published' && <Button onClick={() => review.mutate({ id: c.id, status: 'published' })}>تأیید</Button>}
                {admin && c.status === 'pending' && (
                  <Button variant="outline" onClick={() => { const reason = window.prompt('دلیل رد:'); if (reason !== null) review.mutate({ id: c.id, status: 'rejected', reason }); }}>رد</Button>
                )}
                {admin && c.status === 'published' && <Button variant="outline" onClick={() => review.mutate({ id: c.id, status: 'hidden' })}>پنهان</Button>}
              </span>
              {!admin && (c.status === 'pending' || c.status === 'rejected') && (
                <Stepper className="mt-2 basis-full" steps={['ارسال شد', c.status === 'rejected' ? 'رد شد؛ ویرایش کنید' : 'در حال بررسی', 'منتشر می‌شود']} current={1} />
              )}
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

export function AdminCoursesPage() {
  return <CourseManager admin />;
}
export function CoachCoursesPage() {
  return <CourseManager admin={false} />;
}
