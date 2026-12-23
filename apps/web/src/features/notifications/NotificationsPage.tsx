import type { NotificationType } from '@seko/shared';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Award,
  BadgeCheck,
  Banknote,
  Bell,
  BellRing,
  MessageSquare,
  BellOff,
  CalendarPlus,
  CheckCheck,
  ClipboardCheck,
  ClipboardList,
  FileWarning,
  Link2,
  Loader2,
  Package,
  ShieldCheck,
  ShieldX,
  TrendingUp,
  UserPlus,
  Video,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { faInt, faNum, faRelative } from '@/lib/format';
import { ROLE_BASE } from '@/lib/nav';
import { cn } from '@/lib/utils';
import { resolveNotificationLink } from './links';
import { fetchNotifications, markAllRead, markRead, notificationKeys, PAGE_SIZE, type NotificationDto } from './api';

const ICONS: Record<NotificationType, { icon: LucideIcon; tone: string }> = {
  consent_requested: { icon: ShieldCheck, tone: 'bg-warning-50 text-warning' },
  consent_decided: { icon: ShieldCheck, tone: 'bg-primary-50 text-primary' },
  club_announcement: { icon: BellRing, tone: 'bg-primary-50 text-primary' },
  registration_approved: { icon: ShieldCheck, tone: 'bg-success-50 text-success' },
  registration_rejected: { icon: ShieldX, tone: 'bg-danger-50 text-danger' },
  registration_correction: { icon: FileWarning, tone: 'bg-warning-50 text-warning' },
  student_request: { icon: UserPlus, tone: 'bg-primary-50 text-primary' },
  class_enrolled: { icon: CalendarPlus, tone: 'bg-primary-50 text-primary' },
  attendance_recorded: { icon: ClipboardCheck, tone: 'bg-success-50 text-success' },
  program_assigned: { icon: ClipboardList, tone: 'bg-primary-50 text-primary' },
  progress_updated: { icon: TrendingUp, tone: 'bg-primary-50 text-primary' },
  badge_awarded: { icon: Award, tone: 'bg-saffron-50 text-saffron' },
  parent_linked: { icon: Link2, tone: 'bg-primary-50 text-primary' },
  club_membership_status: { icon: Award, tone: 'bg-primary-50 text-primary' },
  club_video_submitted: { icon: Video, tone: 'bg-warning-50 text-warning' },
  club_certificate_issued: { icon: BadgeCheck, tone: 'bg-saffron-50 text-saffron' },
  club_appeal_filed: { icon: FileWarning, tone: 'bg-warning-50 text-warning' },
  club_appeal_decided: { icon: Award, tone: 'bg-primary-50 text-primary' },
  withdrawal_decided: { icon: Wallet, tone: 'bg-primary-50 text-primary' },
  order_status_changed: { icon: Package, tone: 'bg-primary-50 text-primary' },
  seller_order_paid: { icon: Package, tone: 'bg-success-50 text-success' },
  order_part_shipped: { icon: Package, tone: 'bg-primary-50 text-primary' },
  order_part_cancelled: { icon: Package, tone: 'bg-danger-50 text-danger' },
  club_invite: { icon: UserPlus, tone: 'bg-primary-50 text-primary' },
  tuition_received: { icon: Banknote, tone: 'bg-success-50 text-success' },
  tuition_reminder: { icon: BellRing, tone: 'bg-warning-50 text-warning' },
  message_received: { icon: MessageSquare, tone: 'bg-primary-50 text-primary' },
  student_added_coach: { icon: UserPlus, tone: 'bg-primary-50 text-primary' },
  coach_invited_student: { icon: UserPlus, tone: 'bg-primary-50 text-primary' },
  coach_invite_accepted: { icon: UserPlus, tone: 'bg-success-50 text-success' },
  space_status_changed: { icon: BadgeCheck, tone: 'bg-primary-50 text-primary' },
  booking_created: { icon: CalendarPlus, tone: 'bg-primary-50 text-primary' },
  booking_confirmed: { icon: CheckCheck, tone: 'bg-success-50 text-success' },
  booking_rejected: { icon: FileWarning, tone: 'bg-danger-50 text-danger' },
  booking_cancelled: { icon: FileWarning, tone: 'bg-warning-50 text-warning' },
  booking_completed: { icon: CheckCheck, tone: 'bg-primary-50 text-primary' },
};

function Item({ n, onOpen }: { n: NotificationDto; onOpen: (n: NotificationDto) => void }) {
  const meta = ICONS[n.type] ?? { icon: Bell, tone: 'bg-surface text-ink-2' };
  const Icon = meta.icon;
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(n)}
        className={cn(
          'flex w-full items-start gap-3 rounded-card border p-4 text-start transition-colors',
          n.read ? 'border-line/70 bg-white hover:bg-surface' : 'border-primary/20 bg-primary-50/60 hover:bg-primary-50',
        )}
      >
        <span className={cn('grid size-10 shrink-0 place-items-center rounded-control', meta.tone)}>
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-start justify-between gap-2">
            <span className={cn('text-[15px] text-ink', n.read ? 'font-semibold' : 'font-extrabold')}>{n.title}</span>
            <span className="shrink-0 text-caption font-normal text-ink-2">{faRelative(n.createdAt)}</span>
          </span>
          {n.body && <span className="mt-1 block text-sm text-ink-2">{faNum(n.body)}</span>}
        </span>
        {!n.read && <span className="mt-2 size-2 shrink-0 rounded-full bg-primary" aria-label="خوانده‌نشده" />}
      </button>
    </li>
  );
}

/** Notification centre for every role: list, unread filter, mark one / all as read. */
export default function NotificationsPage() {
  const [unread, setUnread] = useState(false);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const base = Object.values(ROLE_BASE).find((b) => pathname === b || pathname.startsWith(`${b}/`)) ?? '';
  const q = useInfiniteQuery({
    queryKey: notificationKeys.list(unread),
    queryFn: ({ pageParam }) => fetchNotifications(unread, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last, pages) => (pages.length * PAGE_SIZE < last.total ? pages.length + 1 : undefined),
  });
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  const unreadCount = q.data?.pages[0]?.unreadCount ?? 0;
  const refresh = () => qc.invalidateQueries({ queryKey: notificationKeys.all });

  const one = useMutation({ mutationFn: markRead, onSettled: refresh });
  const all = useMutation({
    mutationFn: markAllRead,
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });

  const open = (n: NotificationDto) => {
    if (!n.read) one.mutate(n.id);
    const to = resolveNotificationLink(n.link, base, n.data);
    if (to) navigate(to);
  };

  return (
    <div className="mx-auto max-w-3xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] leading-tight font-extrabold text-ink sm:text-h1">اعلان‌ها</h1>
          <p className="mt-1 text-sm text-ink-2">
            {unreadCount ? `${faInt(unreadCount)} اعلان خوانده‌نشده` : 'همهٔ اعلان‌ها را خوانده‌اید'}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => all.mutate()} disabled={!unreadCount || all.isPending}>
          <CheckCheck aria-hidden="true" />
          همه را خواندم
        </Button>
      </div>

      <div role="tablist" aria-label="فیلتر اعلان‌ها" className="mt-5 inline-flex rounded-control bg-white p-1 ring-1 ring-line">
        {[
          { v: false, label: 'همه' },
          { v: true, label: 'خوانده‌نشده' },
        ].map((t) => (
          <button
            key={t.label}
            type="button"
            role="tab"
            aria-selected={unread === t.v}
            onClick={() => setUnread(t.v)}
            className={cn(
              'h-9 rounded-[10px] px-4 text-sm font-semibold',
              unread === t.v ? 'bg-primary text-white' : 'text-ink-2 hover:text-ink',
            )}
          >
            {t.label}
            {t.v && unreadCount > 0 ? ` · ${faInt(unreadCount)}` : ''}
          </button>
        ))}
      </div>

      <div className="mt-5">
        {q.isLoading ? (
          <div className="grid h-40 place-items-center text-primary" role="status" aria-label="در حال بارگذاری">
            <Loader2 className="size-6 animate-spin" aria-hidden="true" />
          </div>
        ) : q.isError ? (
          <EmptyState icon={BellOff} title="دریافت اعلان‌ها ممکن نشد" description={(q.error as Error).message} className="bg-white" />
        ) : items.length === 0 ? (
          <EmptyState
            icon={BellOff}
            className="bg-white"
            title={unread ? 'اعلان خوانده‌نشده‌ای ندارید' : 'هنوز اعلانی ندارید'}
            description="رویدادهای مهم مثل ثبت حضور، پیشرفت و نشان‌ها اینجا نمایش داده می‌شوند."
          />
        ) : (
          <ul className="flex flex-col gap-2.5">
            {items.map((n) => (
              <Item key={n.id} n={n} onOpen={open} />
            ))}
          </ul>
        )}
        {q.hasNextPage && (
          <div className="mt-4 text-center">
            <Button variant="outline" onClick={() => q.fetchNextPage()} disabled={q.isFetchingNextPage}>
              نمایش بیشتر
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
