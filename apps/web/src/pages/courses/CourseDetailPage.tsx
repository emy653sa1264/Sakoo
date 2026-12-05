import { ProgressLine } from '@/features/onboarding/GettingStarted';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Chip, LoadError, Loading, Panel } from '@/features/coach/ui';
import { buyCourse, courseKeys, fetchCourse, fetchLessonVideo, finishLesson } from '@/features/courses/api';
import { faMoney, faNum } from '@/lib/format';

/** shortcut: the whole file is downloaded before playing; add ranged streaming if lessons get long. */
function LessonVideo({ courseId, lessonId }: { courseId: string; lessonId: string }) {
  const [url, setUrl] = useState<string>();
  const load = useMutation({ mutationFn: () => fetchLessonVideo(courseId, lessonId), onSuccess: (b) => setUrl(URL.createObjectURL(b)), onError: (e) => toast.error((e as Error).message) });
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  if (url) return <video src={url} controls autoPlay className="w-full rounded-control" />;
  return <Button variant="outline" disabled={load.isPending} onClick={() => load.mutate()}>{load.isPending ? 'در حال دریافت…' : 'پخش ویدئو'}</Button>;
}

export default function CourseDetailPage() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: courseKeys.one(id), queryFn: () => fetchCourse(id) });
  const refresh = () => qc.invalidateQueries({ queryKey: courseKeys.all });
  const onError = (e: unknown) => toast.error((e as Error).message);
  const buy = useMutation({
    mutationFn: (payWith: 'wallet' | 'gateway') => buyCourse(id, payWith),
    onSuccess: (r) => {
      if (r.redirectUrl) return window.location.assign(r.redirectUrl);
      toast.success('دوره خریداری شد.');
      return refresh();
    },
    onError,
  });
  const done = useMutation({ mutationFn: (lessonId: string) => finishLesson(id, lessonId), onSuccess: refresh, onError });
  if (q.isLoading) return <Loading />;
  if (!q.data) return <LoadError error={q.error} />;
  const c = q.data;
  const finished = c.lessons.filter((l) => l.done).length;
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4">
      <h1 className="text-[26px] font-extrabold text-ink">{c.title}</h1>
      <p className="text-sm text-ink-2">مدرس: {c.teacherName} · {faNum(c.lessonCount)} درس</p>
      {c.enrolled && <ProgressLine done={finished} total={c.lessonCount} label="درس‌های گذرانده" />}
      {c.description && <p className="text-sm leading-7 text-ink">{c.description}</p>}
      {!c.canView && (
        <div className="flex flex-wrap items-center gap-3 rounded-card bg-white p-5 shadow-card">
          <p className="me-auto text-lg font-extrabold text-ink">{c.price ? faMoney(c.price) : 'رایگان'}</p>
          <Button disabled={buy.isPending} onClick={() => buy.mutate('wallet')}>{c.price ? 'پرداخت از کیف پول' : 'دریافت رایگان'}</Button>
          {c.price > 0 && <Button variant="outline" disabled={buy.isPending} onClick={() => buy.mutate('gateway')}>پرداخت از درگاه</Button>}
        </div>
      )}
      {c.lessons.map((l, i) => (
        <Panel key={l.id} title={`${faNum(i + 1)}. ${l.title}`} action={l.done ? <Chip tone="success">گذرانده شد</Chip> : undefined}>
          {!c.canView ? (
            <p className="text-sm text-ink-2">{l.hasVideo ? 'ویدئو و ' : ''}محتوای درس پس از خرید باز می‌شود.</p>
          ) : (
            <div className="space-y-3">
              {l.text && <p className="whitespace-pre-line text-sm leading-7 text-ink">{l.text}</p>}
              {l.hasVideo && <LessonVideo courseId={c.id} lessonId={l.id} />}
              {c.enrolled && !l.done && <Button disabled={done.isPending} onClick={() => done.mutate(l.id)}>گذراندم</Button>}
            </div>
          )}
        </Panel>
      ))}
    </div>
  );
}
