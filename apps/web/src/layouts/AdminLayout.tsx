import { LogOut, Menu } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, Outlet, useNavigate } from 'react-router';
import { Logo } from '@/components/brand/Logo';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { useAuth } from '@/lib/auth';
import { NAV, NAV_FOOTER } from '@/lib/nav';
import { NavList, type NavBadges } from './nav-parts';
import { RoleSwitcher } from './RoleSwitcher';

/** Admins who also hold another approved role (e.g. a coach) can jump to it; a sole admin sees nothing extra. */
function AdminRoleSwitcher({ className }: { className?: string }) {
  const { user } = useAuth();
  if (!user || user.roles.filter((r) => r.status === 'approved').length < 2) return null;
  return <RoleSwitcher role="super_admin" className={className} />;
}

function SidebarBody({ badges, onNavigate }: { badges?: NavBadges; onNavigate?: () => void }) {
  const { logout } = useAuth();
  const navigate = useNavigate();
  return (
    <>
      <nav aria-label="منوی مدیریت" className="flex-1 overflow-y-auto">
        <NavList items={NAV.super_admin} badges={badges} dark onNavigate={onNavigate} />
      </nav>
      <div className="space-y-1 pt-4">
        <NavList items={NAV_FOOTER.super_admin ?? []} dark onNavigate={onNavigate} />
        <button
          type="button"
          onClick={async () => {
            await logout();
            navigate('/');
          }}
          className="flex h-11 w-full items-center gap-3 rounded-control px-4 text-[15px] font-medium text-white/70 hover:bg-white/5 hover:text-white"
        >
          <LogOut className="size-[18px]" aria-hidden="true" />
          خروج
        </button>
      </div>
    </>
  );
}

/** Super Admin shell: navy sidebar with saffron count badges (board 06). */
export function AdminLayout({ badges, children }: { badges?: NavBadges; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="min-h-dvh bg-surface">
      <aside className="fixed inset-y-0 start-0 z-30 hidden w-[264px] flex-col bg-navy px-4 pt-7 pb-5 lg:flex">
        <Link to="/admin" className="mb-8 block px-3">
          <Logo size="sm" variant="onDark" />
          <span className="mt-1.5 block text-xs text-white/50">مدیر کل پلتفرم</span>
        </Link>
        <AdminRoleSwitcher className="-mt-4 mb-6 w-full" />
        <SidebarBody badges={badges} />
      </aside>

      <header className="sticky top-0 z-30 flex h-14 items-center justify-between bg-navy px-4 lg:hidden">
        <Link to="/admin" aria-label="نمای کلی">
          <Logo size="sm" variant="onDark" />
        </Link>
        <AdminRoleSwitcher className="ms-auto me-1 h-8 px-2.5 text-[13px]" />
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="grid size-11 place-items-center rounded-full text-white"
          aria-label="باز کردن منو"
        >
          <Menu className="size-5" aria-hidden="true" />
        </button>
      </header>

      <main className="lg:ms-[264px]">
        <div className="mx-auto w-full max-w-[1280px] px-4 py-5 sm:px-6 lg:px-9 lg:py-8">{children ?? <Outlet />}</div>
      </main>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="flex w-[280px] max-w-[85vw] flex-col border-0 bg-navy p-4 text-white">
          <SheetHeader className="p-0 pb-4">
            <SheetTitle className="text-start">
              <Logo size="sm" variant="onDark" />
            </SheetTitle>
          </SheetHeader>
          <SidebarBody badges={badges} onNavigate={() => setOpen(false)} />
        </SheetContent>
      </Sheet>
    </div>
  );
}

export default AdminLayout;
