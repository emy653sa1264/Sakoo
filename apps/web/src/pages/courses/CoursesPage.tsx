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
      {!q.data.items.length && <p className="text-sm text-ink-2">هنوز دوره‌ای منتشر نشده است.</p>}
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {q.data.items.map((c) => (
          <li key={c.id}>
            <Link to={`/courses/${c.id}`} className="block h-full rounded-card border border-line/70 bg-white p-5 shadow-card hover:border-primary">
              <Chip tone={c.type === 'platform' ? 'primary' : 'saffron'}>{c.type === 'platform' ? 'دورهٔ سکو' : 'دورهٔ مربی'}</Chip>
              <h2 className="mt-2 text-[17px] font-extrabold text-ink">{c.title}</h2>
              <p className="mt-1 text-caption font-normal text-ink-2">{c.teacherName} · {faNum(c.lessonCount)} درس</p>
              <p className="mt-3 font-bold text-ink">{c.enrolled ? 'خریداری شده' : c.price ? faMoney(c.price) : 'رایگان'}</p>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
