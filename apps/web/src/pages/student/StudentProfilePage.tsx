import { CalendarCheck, ChevronLeft, Link2, LogOut, Users, type LucideIcon } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { Button } from '@/components/ui/button';
import { useStudentCoaches } from '@/features/family/api';
import { CoachRow, Initials, MoreLink, Panel, coachSubtitle } from '@/features/family/ui';
import { displayName, useAuth } from '@/lib/auth';
import { faNum } from '@/lib/format';

const LINKS: { to: string; label: string; hint: string; icon: LucideIcon }[] = [
  { to: '/student/coaches', label: 'مربیان من', hint: 'افزودن مربی و دعوت‌ها', icon: Users },
  { to: '/student/attendance', label: 'حضور و غیاب من', hint: 'تاریخچهٔ جلسه‌ها', icon: CalendarCheck },
  { to: '/student/link-parent', label: 'اتصال حساب والدین', hint: 'ساخت کد ۶ رقمی', icon: Link2 },
];

/** /student/profile — account card, coaches, and shortcuts (the mobile tab bar has no «بیشتر»). */
export default function StudentProfilePage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const coaches = useStudentCoaches();
  if (!user) return null;
  const name = displayName(user);

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div className="flex items-center gap-3">
        <Initials name={name} size={56} />
        <div className="min-w-0">
          <h1 className="truncate text-[22px] font-extrabold text-ink">{name}</h1>
          <p dir="ltr" className="text-end text-caption font-normal text-ink-2">
            {faNum(user.mobile)}
          </p>
        </div>
      </div>

      <nav aria-label="بخش‌های حساب" className="overflow-hidden rounded-card border border-line/70 bg-white">
        {LINKS.map((l) => (
          <Link key={l.to} to={l.to} className="flex items-center gap-3 border-b border-line px-4 py-3.5 last:border-b-0 hover:bg-surface">
            <span className="grid size-10 place-items-center rounded-control bg-primary-50 text-primary">
              <l.icon className="size-5" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold text-ink">{l.label}</span>
              <span className="block text-caption font-normal text-ink-2">{l.hint}</span>
            </span>
            <ChevronLeft className="size-4 text-ink-2" aria-hidden="true" />
          </Link>
        ))}
      </nav>

      <Panel title="مربیان من" action={<MoreLink to="/student/coaches">مدیریت</MoreLink>}>
        {coaches.data?.length ? (
          <ul className="space-y-3">
            {coaches.data.map((c) => (
              <li key={c.id}>
                <CoachRow name={c.name} subtitle={coachSubtitle(c)} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-2">{coaches.isLoading ? 'در حال بارگذاری…' : 'مربی شما هنوز مشخص نشده است.'}</p>
        )}
      </Panel>

      <Button
        variant="outline"
        className="w-full text-danger"
        onClick={async () => {
          await logout();
          navigate('/');
        }}
      >
        <LogOut aria-hidden="true" />
        خروج از حساب
      </Button>
    </div>
  );
}
