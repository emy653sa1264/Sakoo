import type { AttendanceStatus } from '@seko/shared';
import { AlertCircle, Award, CalendarCheck, Check, Clock, Lock, Star, TrendingUp, X, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { publicFileUrl } from '@/lib/public-files';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { faDate, faNum, faPercent } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { AttendanceRow, BadgesDto, NextMeeting, ProgramItem } from './types';

/* ---------- dates ---------- */

/** `YYYY-MM-DD` (Tehran calendar day) → Date at Tehran noon, safe for Jalali formatting. */
export const dayDate = (ymd: string) => new Date(`${ymd}T12:00:00+03:30`);

const tehranYmd = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran' }).format(d);

/** «امروز» / «فردا» / weekday name for a `YYYY-MM-DD`. */
export function dayLabel(ymd: string, now = new Date()): string {
  const today = tehranYmd(now);
  if (ymd === today) return 'امروز';
  if (ymd === tehranYmd(new Date(now.getTime() + 86_400_000))) return 'فردا';
  return new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', weekday: 'long' }).format(dayDate(ymd));
}

export const meetingLabel = (m: NextMeeting, now = new Date()) => `${dayLabel(m.date, now)} ${faNum(m.start)}`;

/* ---------- layout bits ---------- */

export function PageTitle({ title, subtitle, action }: { title: string; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-[24px] leading-tight font-extrabold text-ink sm:text-h1">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-ink-2">{subtitle}</p>}
      </div>
      {action}
    </header>
  );
}

export function Panel({
  title,
  subtitle,
  action,
  className,
  children,
  as: As = 'section',
}: {
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
  as?: 'section' | 'div';
}) {
  return (
    <As aria-label={As === 'section' ? title : undefined} className={cn('min-w-0 rounded-card border border-line/70 bg-white p-4 sm:p-5', className)}>
      {(title || action) && (
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="min-w-0">
            {title && <h2 className="text-base font-bold text-ink">{title}</h2>}
            {subtitle && <p className="text-caption font-normal text-ink-2">{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </As>
  );
}

const AVATAR_TONES = [
  'from-[#A9B1FA] to-[#7C86F0]',
  'from-[#8FE3C8] to-[#2DB38D]',
  'from-[#F8D27A] to-[#E8A317]',
  'from-[#F6A6A8] to-[#E5484D]',
  'from-[#D9DCEA] to-[#B4B9CF]',
];

/**
 * Coloured initials circle. Pass `photoFileId` only for published files (approved coach photos): it loads from
 * the public files endpoint and falls back to the initials if the image fails. Student photos stay private.
 */
export function Initials({ name, size = 44, className, photoFileId }: { name: string; size?: number; className?: string; photoFileId?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (photoFileId && failed !== photoFileId) {
    return (
      <img
        src={publicFileUrl(photoFileId)}
        alt=""
        loading="lazy"
        onError={() => setFailed(photoFileId)}
        className={cn('shrink-0 rounded-full bg-surface object-cover', className)}
        style={{ width: size, height: size }}
      />
    );
  }
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return (
    <span
      aria-hidden="true"
      className={cn('grid shrink-0 place-items-center rounded-full bg-gradient-to-br font-bold text-white', AVATAR_TONES[h % AVATAR_TONES.length], className)}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}
    >
      {name.trim().slice(0, 1)}
    </span>
  );
}

/** Loading / error wrapper for a query-driven page. */
export function QueryGate({ isLoading, error, retry, children }: { isLoading: boolean; error: unknown; retry?: () => void; children: ReactNode }) {
  if (isLoading)
    return (
      <div className="space-y-4" aria-busy="true" aria-label="در حال بارگذاری">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-40 w-full rounded-card" />
        <Skeleton className="h-28 w-full rounded-card" />
      </div>
    );
  if (error)
    return (
      <EmptyState
        className="bg-white"
        icon={AlertCircle}
        title="دریافت اطلاعات ممکن نشد"
        description={error instanceof Error ? error.message : undefined}
        action={
          retry && (
            <Button variant="outline" onClick={retry}>
              تلاش دوباره
            </Button>
          )
        }
      />
    );
  return <>{children}</>;
}

/* ---------- attendance ---------- */

export const STATUS_LABEL: Record<AttendanceStatus, string> = { present: 'حاضر', late: 'تأخیر', absent: 'غایب' };
const STATUS_STYLE: Record<AttendanceStatus, { cls: string; icon: LucideIcon }> = {
  present: { cls: 'bg-success-50 text-success', icon: Check },
  late: { cls: 'bg-warning-50 text-warning', icon: Clock },
  absent: { cls: 'bg-danger-50 text-danger', icon: X },
};

export function StatusPill({ status }: { status: AttendanceStatus }) {
  const s = STATUS_STYLE[status];
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-caption', s.cls)}>
      <s.icon className="size-3.5" aria-hidden="true" />
      {STATUS_LABEL[status]}
    </span>
  );
}

export function AttendanceList({ rows }: { rows: AttendanceRow[] }) {
  if (!rows.length)
    return <EmptyState icon={CalendarCheck} title="هنوز حضوری ثبت نشده" description="بعد از اولین جلسه، حضور و غیاب اینجا دیده می‌شود." />;
  return (
    <ul className="divide-y divide-line">
      {rows.map((r) => (
        <li key={r.sessionId} className="flex items-center justify-between gap-3 py-3">
          <div className="min-w-0">
            <div className="truncate text-sm font-bold text-ink">{r.classTitle}</div>
            <div className="text-caption font-normal text-ink-2">
              {dayLabel(r.date)} {faDate(dayDate(r.date))} · ساعت {faNum(r.start)}
            </div>
          </div>
          <StatusPill status={r.status} />
        </li>
      ))}
    </ul>
  );
}

export function AttendanceSummaryTiles({ present, late, absent, rate }: { present: number; late: number; absent: number; rate: number | null }) {
  const tiles = [
    { label: 'نرخ حضور', value: rate === null ? '—' : faPercent(rate), cls: 'text-primary' },
    { label: 'حاضر', value: faNum(present), cls: 'text-success' },
    { label: 'تأخیر', value: faNum(late), cls: 'text-warning' },
    { label: 'غایب', value: faNum(absent), cls: 'text-danger' },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-2">
      {tiles.map((t) => (
        <div key={t.label} className="rounded-control bg-surface p-3 text-center">
          <div className={cn('text-[22px] font-black leading-tight', t.cls)}>{t.value}</div>
          <div className="text-caption font-normal text-ink-2">{t.label}</div>
        </div>
      ))}
    </div>
  );
}

/* ---------- program ---------- */

export function ProgramItems({ items }: { items: ProgramItem[] }) {
  if (!items.length) return <p className="py-3 text-sm text-ink-2">برای این هفته تمرینی ثبت نشده است.</p>;
  return (
    <ol className="divide-y divide-line">
      {items.map((it, i) => (
        <li key={it.id} className="flex items-start gap-3 py-3">
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary-50 text-caption text-primary">{faNum(i + 1)}</span>
          <div className="min-w-0">
            <div className="text-sm font-bold text-ink">{it.title}</div>
            {(it.detail || it.durationMin) && (
              <div className="text-caption font-normal text-ink-2">
                {[it.detail, it.durationMin ? `${faNum(it.durationMin)} دقیقه` : null].filter(Boolean).join(' · ')}
              </div>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}

/* ---------- badges ---------- */

const KIND_ICON: Record<string, LucideIcon> = { skill: Award, attendance: CalendarCheck, manual: Star };
const KIND_TONE: Record<string, string> = {
  skill: 'bg-primary-50 text-primary',
  attendance: 'bg-success-50 text-success',
  manual: 'bg-saffron-50 text-saffron',
};

export function BadgeGrid({ badges, limit, compact }: { badges: BadgesDto; limit?: number; compact?: boolean }) {
  const earned = limit ? badges.earned.slice(0, limit) : badges.earned;
  const locked = limit ? badges.locked.slice(0, Math.max(0, limit - earned.length)) : badges.locked;
  if (!earned.length && !locked.length)
    return <EmptyState icon={Award} title="هنوز نشانی نیست" description="با تمرین منظم، اولین نشان مهارت را بگیرید." />;
  return (
    <ul className={cn("grid grid-cols-3 gap-2.5", !compact && "sm:grid-cols-4 lg:grid-cols-6")}>
      {earned.map((b) => {
        const Icon = KIND_ICON[b.kind] ?? TrendingUp;
        return (
          <li key={b.id} className="flex flex-col items-center rounded-card border border-line/70 bg-white p-3 text-center">
            <span className={cn('grid size-12 place-items-center rounded-[14px]', KIND_TONE[b.kind] ?? 'bg-primary-50 text-primary')}>
              <Icon className="size-6" aria-hidden="true" />
            </span>
            <span className="mt-2 line-clamp-2 text-[13px] font-bold text-ink">{b.title}</span>
            <span className="text-[11px] text-ink-2">{faDate(b.awardedAt)}</span>
          </li>
        );
      })}
      {locked.map((b) => (
        <li key={b.key} className="flex flex-col items-center rounded-card border border-line/70 bg-white/60 p-3 text-center opacity-70">
          <span className="grid size-12 place-items-center rounded-[14px] bg-surface text-ink-2/60">
            <Lock className="size-5" aria-hidden="true" />
          </span>
          <span className="mt-2 line-clamp-2 text-[13px] font-bold text-ink-2">{b.title}</span>
          <span className="text-[11px] text-ink-2/80">{faPercent(b.value)}</span>
        </li>
      ))}
    </ul>
  );
}

/* ---------- coach ---------- */

/** «تکواندو · کد ۴۲۱۸ · شیراز» */
export const coachSubtitle = (c: { disciplines?: string[]; coachCode?: string; city?: string }) =>
  [c.disciplines?.join('، '), c.coachCode ? `کد ${faNum(c.coachCode)}` : null, c.city].filter(Boolean).join(' · ');

export function CoachRow({ name, subtitle, action, photoFileId }: { name: string; subtitle?: string; action?: ReactNode; photoFileId?: string }) {
  return (
    <div className="flex items-center gap-3">
      <Initials name={name} size={48} photoFileId={photoFileId} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px] font-bold text-ink">{name}</div>
        {subtitle && <div className="truncate text-caption font-normal text-ink-2">{subtitle}</div>}
      </div>
      {action}
    </div>
  );
}

export function MoreLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="shrink-0 text-caption text-primary hover:underline">
      {children}
    </Link>
  );
}
