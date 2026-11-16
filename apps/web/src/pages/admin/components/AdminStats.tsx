import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { adminKeys, fetchStats, fetchVideoQueueStats } from '@/features/admin/api';
import { faInt, faNum, faRelative } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { RegistrationStats } from '@/features/admin/types';

function Kpi({
  label,
  value,
  unit,
  note,
  noteTone = 'muted',
  loading,
}: {
  label: string;
  value: ReactNode;
  unit: string;
  note: string;
  noteTone?: 'warning' | 'success' | 'muted';
  loading?: boolean;
}) {
  return (
    <div className="rounded-card border border-line/70 bg-white px-5 py-4 shadow-card">
      <div className="text-[13px] font-medium text-ink-2">{label}</div>
      {loading ? (
        <Skeleton className="mt-3 h-8 w-24" />
      ) : (
        <div className="mt-2 flex items-baseline gap-2">
          <span className="text-[30px] leading-none font-black text-ink">{value}</span>
          <span className="text-[13px] font-medium text-ink-2">{unit}</span>
        </div>
      )}
      <div
        className={cn(
          'mt-3 text-[12px] font-medium',
          noteTone === 'warning' && 'text-warning',
          noteTone === 'success' && 'text-success',
          noteTone === 'muted' && 'text-ink-2',
        )}
      >
        {loading ? ' ' : note}
      </div>
    </div>
  );
}

const reviewed = (s?: RegistrationStats) => (s?.reviewedThisWeek ?? 0) > 0 || (s?.avgReviewMinutes ?? 0) > 0 || (s?.approvedToday ?? 0) > 0;

/** The weekly average under «تأییدشدهٔ امروز»; says «no reviews» only when there really were none. */
function reviewNote(s?: RegistrationStats): string {
  if (!reviewed(s)) return 'هنوز بررسی‌ای در این هفته ثبت نشده';
  return s!.avgReviewMinutes >= 1 ? `میانگین بررسی این هفته ${faInt(s!.avgReviewMinutes)} دقیقه` : 'میانگین بررسی این هفته کمتر از ۱ دقیقه';
}

/** Board 06 KPI row: pending · approved today · awaiting correction · club-180 videos. */
export function AdminStats({ className }: { className?: string }) {
  const stats = useQuery({ queryKey: adminKeys.stats(), queryFn: fetchStats });
  const video = useQuery({ queryKey: ['admin', 'club-videos', 'stats'], queryFn: fetchVideoQueueStats });
  const s = stats.data;
  const v = video.data;
  const loading = stats.isLoading;
  return (
    <section aria-label="آمار بررسی" className={cn('grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4', className)}>
      <Kpi
        loading={loading}
        label="در انتظار بررسی"
        value={faInt(s?.pending ?? 0)}
        unit="درخواست"
        note={s?.pendingOver48h ? `${faInt(s.pendingOver48h)} مورد بیش از ۴۸ ساعت` : 'هیچ موردی بیش از ۴۸ ساعت نمانده'}
        noteTone={s?.pendingOver48h ? 'warning' : 'muted'}
      />
      <Kpi
        loading={loading}
        label="تأییدشدهٔ امروز"
        value={faInt(s?.approvedToday ?? 0)}
        unit="درخواست"
        note={reviewNote(s)}
        noteTone={reviewed(s) ? 'success' : 'muted'}
      />
      <Kpi
        loading={loading}
        label="منتظر اصلاح کاربر"
        value={faInt(s?.awaitingCorrection ?? 0)}
        unit="درخواست"
        note={`${faInt(s?.unreadableDocs ?? 0)} مورد مدرک ناخوانا`}
      />
      <Kpi
        label="ویدیوی کلوب ۱۸۰"
        value={v?.queued == null ? '—' : faNum(v.queued)}
        unit="در صف داوری"
        note={v?.oldestAt ? `قدیمی‌ترین: ${faRelative(v.oldestAt)}` : v?.queued === 0 ? 'صف داوری خالی است' : 'داوری ویدیو به‌زودی'}
      />
    </section>
  );
}
