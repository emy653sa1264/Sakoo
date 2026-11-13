import { NavLink } from 'react-router';
import { cn } from '@/lib/utils';
import { TABS } from './model';

export function CatalogTabs() {
  return (
    <nav aria-label="بخش‌های فهرست" className="flex gap-2">
      {TABS.map((t) => (
        <NavLink
          key={t.to}
          to={t.to}
          className={({ isActive }) =>
            cn(
              'rounded-md px-3 py-1.5 text-sm font-medium focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
              isActive ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground',
            )
          }
        >
          {t.label}
        </NavLink>
      ))}
    </nav>
  );
}
