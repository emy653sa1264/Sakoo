import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { NavLink, useLocation } from 'react-router';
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
  const { pathname } = useLocation();
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const groups: { name?: string; items: NavItem[] }[] = [];
  for (const item of items) {
    if (item.section || !groups.length) groups.push({ name: item.section, items: [] });
    groups[groups.length - 1]!.items.push(item);
  }
  const holds = (g: { items: NavItem[] }) => g.items.some((i) => pathname === i.to || (!i.end && pathname.startsWith(`${i.to}/`)));
  const named = groups.filter((g) => g.name);
  // The group of the current page is open; elsewhere (home) the first one, so a new user sees where to start.
  const current = named.find(holds) ?? named[0];

  const link = (item: NavItem) => (
        <li key={item.to + item.label}>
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
  );

  return (
    <ul className="flex flex-col gap-1">
      {groups.map((g) => {
        if (!g.name) return g.items.map(link);
        const name = g.name;
        const open = toggled[name] ?? g === current;
        const waiting = g.items.reduce((n, i) => n + (i.badgeKey ? (badges?.[i.badgeKey] ?? 0) : 0), 0);
        return (
          <li key={name} className="mt-1">
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setToggled({ ...toggled, [name]: !open })}
              className={cn('flex h-10 w-full items-center gap-2 rounded-control px-4 text-[13px] font-bold', dark ? 'text-white/55 hover:bg-white/5' : 'text-ink-2 hover:bg-surface')}
            >
              <span className="flex-1 text-start">{name}</span>
              {!open && <CountBadge n={waiting} tone={dark ? 'saffron' : 'danger'} />}
              <ChevronDown className={cn('size-4 transition-transform', open && 'rotate-180')} aria-hidden="true" />
            </button>
            {open && <ul className="mt-1 flex flex-col gap-1">{g.items.map(link)}</ul>}
          </li>
        );
      })}
    </ul>
  );
}
