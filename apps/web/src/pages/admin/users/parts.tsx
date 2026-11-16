import { RoleLabels, type Role } from '@seko/shared';
import { Ban, CheckCircle2 } from 'lucide-react';
import { TONE_CLASS } from '@/components/common/StatusBadge';
import type { AdminUserRow } from '@/features/admin/platform-api';
import { cn } from '@/lib/utils';

/** Role order in filters and chips. */
export const USER_ROLES: Role[] = ['student', 'parent', 'coach', 'club_manager', 'legal_entity', 'seller', 'super_admin'];

export const roleText = (r: AdminUserRow['roles'][number]) =>
  r.status === 'approved' ? RoleLabels[r.role] : `${RoleLabels[r.role]} (${r.status === 'rejected' ? 'رد شده' : 'در انتظار'})`;

/** «فعال» / «مسدود» pill — icon + colour + text. */
export function AccountBadge({ suspended, className }: { suspended: boolean; className?: string }) {
  const Icon = suspended ? Ban : CheckCircle2;
  return (
    <span
      className={cn(
        'inline-flex h-7 shrink-0 items-center gap-1.5 rounded-pill px-3 text-[13px] font-semibold whitespace-nowrap',
        TONE_CLASS[suspended ? 'danger' : 'success'],
        className,
      )}
    >
      <Icon className="size-3.5" strokeWidth={2.4} aria-hidden="true" />
      {suspended ? 'مسدود' : 'فعال'}
    </span>
  );
}
