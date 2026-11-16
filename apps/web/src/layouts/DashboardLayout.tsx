import { RoleLabels, type Role } from '@seko/shared';
import { Check, LogOut, Settings } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { Logo } from '@/components/brand/Logo';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { InstallHint } from '@/components/common/InstallHint';
import { NotificationBell } from '@/features/notifications/NotificationBell';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { displayName, useAuth } from '@/lib/auth';
import { faNum } from '@/lib/format';
import { MOBILE_TABS, NAV, ROLE_BASE, type NavItem } from '@/lib/nav';
import { cn } from '@/lib/utils';
import { CountBadge, NavList, type NavBadges } from './nav-parts';

export interface DashboardLayoutProps {
  role: Exclude<Role, 'super_admin'>;
  /** Counts for nav items with a `badgeKey`. */
  badges?: NavBadges;
  /** Defaults to `<Outlet/>`. */
  children?: ReactNode;
}

function initials(name: string) {
  return name.trim().slice(0, 1);
}

/** Card at the bottom of the sidebar: avatar, name, role · coach code, role switch & logout. */
function UserCard({ role }: { role: Role }) {
  const { user, logout, setActiveRole } = useAuth();
  const navigate = useNavigate();
  if (!user) return null;
  const name = displayName(user);
  const entry = user.roles.find((r) => r.role === role);
  const others = user.roles.filter((r) => r.status === 'approved' && r.role !== role);
  return (
    <div className="flex items-center gap-3 rounded-card bg-surface p-3">
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#8E98F5] to-primary text-base font-bold text-white">
        {initials(name)}
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-bold text-ink">{name}</div>
        <div className="truncate text-xs text-ink-2">
          {RoleLabels[role]}
          {entry?.coachCode ? ` · کد ${faNum(entry.coachCode)}` : ''}
        </div>
      </div>
      <DropdownMenu dir="rtl">
        <DropdownMenuTrigger className="grid size-9 place-items-center rounded-full text-ink-2 hover:bg-white" aria-label="تنظیمات حساب">
          <Settings className="size-[18px]" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-56">
          {others.length > 0 && (
            <>
              <DropdownMenuLabel>تغییر نقش</DropdownMenuLabel>
              {others.map((r) => (
                <DropdownMenuItem
                  key={r.role}
                  onSelect={async () => {
                    await setActiveRole(r.role);
                    navigate(ROLE_BASE[r.role]);
                  }}
                >
                  <Check className="opacity-0" aria-hidden="true" />
                  {RoleLabels[r.role]}
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuItem
            variant="destructive"
            onSelect={async () => {
              await logout();
              navigate('/');
            }}
          >
            <LogOut aria-hidden="true" />
            خروج از حساب
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

function BottomTabs({ role, badges, onMore }: { role: DashboardLayoutProps['role']; badges?: NavBadges; onMore: () => void }) {
  return (
    <nav
      aria-label="منوی اصلی"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
    >
      <ul className="mx-auto flex max-w-xl">
        {MOBILE_TABS[role].map((t) => (
          <li key={t.label} className="flex-1">
            {t.more ? (
              <button type="button" onClick={onMore} className="flex h-16 w-full flex-col items-center justify-center gap-1 text-[11px] font-medium text-ink-2">
                <t.icon className="size-[22px]" strokeWidth={1.8} aria-hidden="true" />
                {t.label}
              </button>
            ) : (
              <NavLink
                to={t.to}
                end={t.end}
                className={({ isActive }) =>
                  cn(
                    'relative flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium',
                    isActive ? 'font-bold text-primary' : 'text-ink-2',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <t.icon className="size-[22px]" strokeWidth={isActive ? 2.3 : 1.8} aria-hidden="true" />
                    {t.label}
                    {t.badgeKey && badges?.[t.badgeKey] ? (
                      <span className="absolute top-2 start-[calc(50%+6px)]">
                        <CountBadge n={badges[t.badgeKey]} tone="danger" />
                      </span>
                    ) : null}
                  </>
                )}
              </NavLink>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}

function currentTitle(items: NavItem[], pathname: string) {
  const match = [...items].sort((a, b) => b.to.length - a.to.length).find((i) => pathname === i.to || pathname.startsWith(`${i.to}/`));
  return match?.label;
}

/**
 * Role dashboard shell. ≥1024px: white right sidebar (board 04). <1024px: top bar + bottom tab bar (board 05).
 */
export function DashboardLayout({ role, badges, children }: DashboardLayoutProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  const { pathname } = useLocation();
  const items = NAV[role];
  const title = currentTitle(items, pathname);

  return (
    <div className="min-h-dvh bg-surface">
      {/* desktop sidebar */}
      <aside className="fixed inset-y-0 start-0 z-30 hidden w-[264px] flex-col border-e border-line bg-white px-4 pt-7 pb-4 lg:flex">
        <div className="mb-7 flex items-center justify-between ps-3">
          <Link to={ROLE_BASE[role]}>
            <Logo size="sm" />
          </Link>
          <NotificationBell role={role} className="size-10" />
        </div>
        <nav aria-label="منوی اصلی" className="-mx-1 flex-1 overflow-y-auto px-1">
          <NavList items={items} badges={badges} />
        </nav>
        <div className="pt-4">
          <UserCard role={role} />
        </div>
      </aside>

      {/* mobile top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-line bg-white/95 px-4 backdrop-blur lg:hidden">
        <Link to={ROLE_BASE[role]} aria-label="خانه">
          <Logo size="sm" markOnly />
        </Link>
        <span className="truncate text-base font-bold text-ink">{title ?? RoleLabels[role]}</span>
        <NotificationBell role={role} className="rounded-full" />
      </header>

      <main className="pb-24 lg:ms-[264px] lg:pb-0">
        <div className="mx-auto w-full max-w-[1200px] px-4 py-5 sm:px-6 lg:px-9 lg:py-8">
          <InstallHint className="mb-4 lg:hidden" />
          {children ?? <Outlet />}
        </div>
      </main>

      <BottomTabs role={role} badges={badges} onMore={() => setMoreOpen(true)} />

      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent side="right" className="w-[300px] max-w-[85vw] gap-0 p-0">
          <SheetHeader className="border-b border-line p-4">
            <SheetTitle className="text-start">
              <Logo size="sm" />
            </SheetTitle>
          </SheetHeader>
          <nav aria-label="همهٔ بخش‌ها" className="flex-1 overflow-y-auto p-3">
            <NavList items={items} badges={badges} onNavigate={() => setMoreOpen(false)} />
          </nav>
          <div className="border-t border-line p-3">
            <UserCard role={role} />
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
