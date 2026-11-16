import { DashboardLayout } from '@/layouts/DashboardLayout';
import { useUnreadMessages } from '@/features/messages/api';

/** Parent area: DashboardLayout with the unread-messages count on «پیام‌ها» (board 05 tab bar). */
export function ParentShell() {
  const unread = useUnreadMessages();
  return <DashboardLayout role="parent" badges={{ unreadMessages: unread.data }} />;
}
