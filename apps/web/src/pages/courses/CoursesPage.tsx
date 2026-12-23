import { ProgressLine } from '@/features/onboarding/GettingStarted';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { GraduationCap } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Chip, LoadError, Loading } from '@/features/coach/ui';
import { courseKeys, fetchCourses } from '@/features/courses/api';
import { faMoney, faNum } from '@/lib/format';

export default function CoursesPage() {
  const q = useQuery({ queryKey: courseKeys.list, queryFn: fetchCourses });
  if (q.isLoading) return <Loading />;
  if (!q.data) return <LoadError error={q.error} />;
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4">
      <h1 className="text-[26px] font-extrabold text-ink">دوره‌های آموزشی</h1>
      {!q.data.items.length && <EmptyState className="bg-white" icon={GraduationCap} title="هنوز دوره‌ای منتشر نشده است" description="تا آن زمان در یک چالش تمرین کنید." action={<Button asChild><Link to="/challenges">دیدن چالش‌ها</Link></Button>} />}
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {q.data.items.map((c) => (
          <li key={c.id}>
            <Link to={`/courses/${c.id}`} className="block h-full rounded-card border border-line/70 bg-white p-5 shadow-card hover:border-primary">
              <Chip tone={c.type === 'platform' ? 'primary' : 'saffron'}>{c.audience === 'parents' ? 'بخش والدین' : c.type === 'platform' ? 'دورهٔ سکو' : 'دورهٔ مربی'}</Chip>
              <h2 className="mt-2 text-[17px] font-extrabold text-ink">{c.title}</h2>
              <p className="mt-1 text-caption font-normal text-ink-2">{c.teacherName} · {faNum(c.lessonCount)} درس</p>
              {c.enrolled ? (
                <div className="mt-3"><ProgressLine done={c.lessons.filter((l) => l.done).length} total={c.lessonCount} label="پیشرفت" /></div>
              ) : (
                <p className="mt-3 font-bold text-ink">{c.price ? faMoney(c.price) : 'رایگان'}</p>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
