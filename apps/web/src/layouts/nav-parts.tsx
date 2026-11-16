import { NavLink } from 'react-router';
import { faNum } from '@/lib/format';
import type { NavItem } from '@/lib/nav';
import { cn } from '@/lib/utils';

export type NavBadges = Record<string, number | undefined>;

export function CountBadge({ n, tone }: { n?: number; tone: 'danger' | 'saffron' | 'onPrimary' }) {
  if (!n) return null;
  return (
    <span
      className={cn(
        'grid h-5 min-w-5 place-items-center rounded-pill px-1.5 text-[11px] leading-none font-bold',
        tone === 'danger' && 'bg-danger text-white',
        tone === 'saffron' && 'bg-saffron text-navy',
        tone === 'onPrimary' && 'bg-white text-primary',
      )}
      aria-label={`${faNum(n)} مورد جدید`}
    >
      {faNum(n > 99 ? '99+' : n)}
    </span>
  );
}

/** Vertical nav list used by sidebars and the mobile «بیشتر» sheet. */
export function NavList({
  items,
  badges,
  dark = false,
  onNavigate,
}: {
  items: NavItem[];
  badges?: NavBadges;
  dark?: boolean;
  onNavigate?: () => void;
}) {
  return (
    <ul className="flex flex-col gap-1">
      {items.map((item) => (
        <li key={item.to + item.label}>
          {item.section && (
            <div className={cn('mt-5 mb-2 px-4 text-caption font-medium', dark ? 'text-white/45' : 'text-ink-2/70')}>
              {item.section}
            </div>
          )}
          <NavLink
            to={item.to}
            end={item.end}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'flex h-11 items-center gap-3 rounded-control px-4 text-[15px] font-medium transition-colors',
                dark
                  ? isActive
                    ? 'bg-white/10 font-bold text-white'
                    : 'text-white/70 hover:bg-white/5 hover:text-white'
                  : isActive
                    ? 'bg-primary font-bold text-white shadow-[0_8px_18px_-8px_rgb(58_71_232/0.7)]'
                    : 'text-ink hover:bg-surface',
              )
            }
          >
            {({ isActive }) => (
              <>
                <item.icon className="size-[18px] shrink-0" strokeWidth={isActive ? 2.3 : 1.9} aria-hidden="true" />
                <span className="flex-1 truncate">{item.label}</span>
                {item.badgeKey && (
                  <CountBadge n={badges?.[item.badgeKey]} tone={dark ? 'saffron' : isActive ? 'onPrimary' : 'danger'} />
                )}
              </>
            )}
          </NavLink>
        </li>
      ))}
    </ul>
  );
}
