import { DashboardLayout } from '@/layouts/DashboardLayout';
import { useParentConsents } from '@/features/consent/api';
import { useUnreadMessages } from '@/features/messages/api';

/** Parent area: DashboardLayout with the unread-messages count on «پیام‌ها» (board 05 tab bar). */
export function ParentShell() {
  const unread = useUnreadMessages();
  const waiting = useParentConsents().data?.items.filter((r) => r.status === 'pending').length;
  return <DashboardLayout role="parent" badges={{ unreadMessages: unread.data, pendingConsents: waiting }} />;
}
