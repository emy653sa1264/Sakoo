import type { Role } from '@seko/shared';
import { useQuery } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import { Link } from 'react-router';
import { faNum } from '@/lib/format';
import { ROLE_BASE } from '@/lib/nav';
import { cn } from '@/lib/utils';
import { fetchUnreadCount, notificationKeys } from './api';

/** Unread count, polled every minute and shared by every bell on the page. */
export function useUnreadCount() {
  return useQuery({ queryKey: notificationKeys.count(), queryFn: fetchUnreadCount, refetchInterval: 60_000, staleTime: 30_000 });
}

/** Bell linking to the role's notification centre, with a red dot count (board 04 / 05). */
export function NotificationBell({ role, className }: { role: Role; className?: string }) {
  const { data } = useUnreadCount();
  const count = data?.count ?? 0;
  return (
    <Link
      to={`${ROLE_BASE[role]}/notifications`}
      aria-label={count ? `اعلان‌ها، ${faNum(count)} خوانده‌نشده` : 'اعلان‌ها'}
      className={cn('relative grid size-11 shrink-0 place-items-center rounded-control text-ink-2 hover:bg-surface', className)}
    >
      <Bell className="size-5" aria-hidden="true" />
      {count > 0 && (
        <span className="absolute top-2 end-2 grid h-4 min-w-4 place-items-center rounded-pill bg-danger px-1 text-[10px] leading-none font-bold text-white ring-2 ring-white">
          {faNum(count > 9 ? '9+' : count)}
        </span>
      )}
    </Link>
  );
}
