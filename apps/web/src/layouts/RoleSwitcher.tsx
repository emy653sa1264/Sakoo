import { RoleLabels, type Role } from '@seko/shared';
import { Check, ChevronDown, Plus } from 'lucide-react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useAuth } from '@/lib/auth';
import { ROLE_BASE } from '@/lib/nav';
import { cn } from '@/lib/utils';

const PENDING_LABEL: Record<string, string> = { pending: 'در حال بررسی', correction_required: 'نیاز به اصلاح' };

/**
 * «نقش فعلی» pill in the panel header: switch instantly between approved roles, see roles still under review, and
 * add a new role. Shown even with a single role so «افزودن نقش» is always one tap away.
 */
export function RoleSwitcher({ role, className }: { role: Role; className?: string }) {
  const { user, setActiveRole } = useAuth();
  const navigate = useNavigate();
  if (!user) return null;
  const approved = user.roles.filter((r) => r.status === 'approved');
  const waiting = user.roles.filter((r) => PENDING_LABEL[r.status]);

  const switchTo = async (r: Role) => {
    if (r === role) return;
    try {
      await setActiveRole(r);
    } catch {
      /* the role's pages work without it; still navigate */
    }
    navigate(ROLE_BASE[r]);
    toast(`اکنون به‌عنوان ${RoleLabels[r]} وارد شده‌اید.`);
  };

  return (
    <DropdownMenu dir="rtl">
      <DropdownMenuTrigger
        aria-label={`نقش فعلی: ${RoleLabels[role]} — تغییر نقش`}
        className={cn(
          'inline-flex h-9 max-w-full items-center gap-1.5 rounded-pill border border-line bg-white px-3 text-sm font-bold text-ink hover:border-primary/40 focus-visible:ring-3 focus-visible:ring-primary/30 focus-visible:outline-none',
          className,
        )}
      >
        <span className="size-2 shrink-0 rounded-full bg-primary" aria-hidden="true" />
        <span className="flex-1 truncate text-start">{RoleLabels[role]}</span>
        <ChevronDown className="size-4 shrink-0 text-ink-2" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60">
        <DropdownMenuLabel>نقش‌های من</DropdownMenuLabel>
        {approved.map((r) => (
          <DropdownMenuItem key={r.role} onSelect={() => void switchTo(r.role)}>
            <Check className={cn(r.role === role ? 'text-primary' : 'opacity-0')} aria-hidden="true" />
            {RoleLabels[r.role]}
          </DropdownMenuItem>
        ))}
        {waiting.map((r) => (
          <DropdownMenuItem key={r.role} onSelect={() => navigate('/register/status')}>
            <Check className="opacity-0" aria-hidden="true" />
            <span className="flex-1">{RoleLabels[r.role]}</span>
            <span className="text-xs text-ink-2">{PENDING_LABEL[r.status]}</span>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => navigate('/register')}>
          <Plus aria-hidden="true" />
          افزودن نقش
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
