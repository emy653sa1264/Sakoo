import { useQuery } from '@tanstack/react-query';
import { CalendarCheck, Gamepad2, HeartHandshake, Store, Trophy, Warehouse } from 'lucide-react';
import { Link } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { LoadError, Loading, Panel } from '@/features/coach/ui';
import { courseKeys, fetchCourses } from '@/features/courses/api';
import { PendingMissions } from '@/features/leagues/PendingMissions';
import { faMoney, faNum } from '@/lib/format';

const LINKS = [
  ['/game', 'بازی خانوادگی', Gamepad2],
  ['/spaces', 'رزرو فضای تمرین', Warehouse],
  ['/bookings', 'رزروهای من', CalendarCheck],
  ['/competitions', 'ثبت‌نام مسابقه', Trophy],
  ['/shop', 'فروشگاه', Store],
] as const;

/** The parents section: services made for parents, what their child's league needs from them, and the shortcuts they use. */
export default function ParentServicesPage() {
  const q = useQuery({ queryKey: courseKeys.list, queryFn: fetchCourses });
  const items = q.data?.items.filter((c) => c.audience === 'parents') ?? [];
  return (
    <div className="space-y-4">
      <h1 className="text-[26px] font-extrabold text-ink">بخش والدین</h1>
      <PendingMissions as="parent" hideEmpty />
      <Panel title="خدمات ویژهٔ والدین" subtitle="آموزش و مشاوره از مربیان، فقط برای والدین">
        {q.isLoading ? <Loading className="min-h-32" /> : q.isError ? <LoadError error={q.error} /> : !items.length ? (
          <EmptyState icon={HeartHandshake} title="هنوز خدمتی منتشر نشده است" description="مربیان به‌زودی خدمات ویژهٔ والدین را اینجا می‌گذارند." />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((c) => (
              <li key={c.id}>
                <Link to={`/courses/${c.id}`} className="block h-full rounded-control border border-line p-4 hover:border-primary">
                  <p className="font-extrabold text-ink">{c.title}</p>
                  <p className="mt-1 text-caption font-normal text-ink-2">{c.teacherName} · {faNum(c.lessonCount)} درس</p>
                  <p className="mt-2 text-sm font-bold text-ink">{c.enrolled ? 'خریداری شده' : c.price ? faMoney(c.price) : 'رایگان'}</p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title="امکانات دیگر">
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {LINKS.map(([to, label, Icon]) => (
            <li key={to}>
              <Link to={to} className="flex h-full flex-col items-center gap-2 rounded-control border border-line p-4 text-center text-sm font-bold text-ink hover:border-primary">
                <Icon className="size-5 text-primary" aria-hidden="true" />
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
