import type { ClubStatus, RegistrationStatus } from '@seko/shared';
import {
  Award,
  Check,
  CircleDashed,
  Clock3,
  CreditCard,
  FileText,
  Search,
  UserCheck,
  Video,
  X,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';

export type BadgeStatus = RegistrationStatus | ClubStatus | 'certificate_issued';
export type StatusTone = 'warning' | 'success' | 'danger' | 'primary' | 'saffron' | 'neutral';

export const STATUS_META: Record<BadgeStatus, { label: string; icon: LucideIcon; tone: StatusTone }> = {
  pending: { label: 'در انتظار بررسی', icon: Clock3, tone: 'warning' },
  approved: { label: 'تأیید شد', icon: Check, tone: 'success' },
  rejected: { label: 'رد شد', icon: X, tone: 'danger' },
  correction_required: { label: 'نیاز به اصلاح', icon: FileText, tone: 'primary' },
  certificate_issued: { label: 'گواهی صادر شد', icon: Award, tone: 'saffron' },
  not_registered: { label: 'ثبت‌نام نشده', icon: CircleDashed, tone: 'neutral' },
  registered: { label: 'ثبت‌نام شده', icon: UserCheck, tone: 'primary' },
  payment_pending: { label: 'در انتظار پرداخت', icon: CreditCard, tone: 'warning' },
  payment_completed: { label: 'پرداخت شد', icon: CreditCard, tone: 'success' },
  video_pending: { label: 'در انتظار ویدئو', icon: Video, tone: 'warning' },
  under_review: { label: 'در حال بررسی', icon: Search, tone: 'primary' },
};

export const TONE_CLASS: Record<StatusTone, string> = {
  warning: 'bg-warning-50 text-warning',
  success: 'bg-success-50 text-success',
  danger: 'bg-danger-50 text-danger',
  primary: 'bg-primary-50 text-primary',
  saffron: 'bg-saffron-50 text-[#9A6400]',
  neutral: 'bg-surface text-ink-2',
};

/** Status pill — always icon + color + text (never color alone). */
export function StatusBadge({ status, className, label }: { status: BadgeStatus; className?: string; label?: string }) {
  const meta = STATUS_META[status];
  const Icon = meta.icon;
  return (
    <span
      data-status={status}
      className={cn(
        'inline-flex h-7 shrink-0 items-center gap-1.5 rounded-pill px-3 text-[13px] font-semibold whitespace-nowrap',
        TONE_CLASS[meta.tone],
        className,
      )}
    >
      <Icon className="size-3.5" strokeWidth={2.4} aria-hidden="true" />
      <span>{label ?? meta.label}</span>
    </span>
  );
}
