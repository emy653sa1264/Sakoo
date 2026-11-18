import { NavLink } from 'react-router';
import { cn } from '@/lib/utils';

const LINKS = [
  { to: '/admin/clubs', label: 'داوری ویدیو', end: true },
  { to: '/admin/clubs/appeals', label: 'اعتراض‌ها', end: false },
  { to: '/admin/clubs/judges', label: 'داوران', end: false },
  { to: '/admin/clubs/manage', label: 'مدیریت کلوب‌ها', end: false },
  { to: '/admin/clubs/templates', label: 'قالب گواهی', end: false },
];

/** Links the two «کلوب‌های حرفه‌ای» admin screens (review queue ↔ club management) under the one nav item. */
export function ClubsAdminTabs() {
  return (
    <nav aria-label="بخش‌های کلوب‌ها" className="-mx-4 flex gap-1 overflow-x-auto border-b border-line px-4 sm:mx-0 sm:px-0">
      {LINKS.map((l) => (
        <NavLink
          key={l.to}
          to={l.to}
          end={l.end}
          className={({ isActive }) =>
            cn(
              '-mb-px flex h-11 shrink-0 items-center border-b-2 px-3 text-sm font-bold whitespace-nowrap',
              isActive ? 'border-primary text-primary' : 'border-transparent text-ink-2 hover:text-ink',
            )
          }
        >
          {l.label}
        </NavLink>
      ))}
    </nav>
  );
}
