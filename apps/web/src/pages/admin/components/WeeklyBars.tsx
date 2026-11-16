import { useQuery } from '@tanstack/react-query';
import { Clapperboard, Eye } from 'lucide-react';
import { adminKeys, fetchStats } from '@/features/admin/api';
import { ROLE_LABEL, ROLE_ORDER } from '@/features/admin/labels';
import { faInt } from '@/lib/format';
import { cn } from '@/lib/utils';

/** «ثبت‌نام‌های این هفته» — new applications per role in the last 7 days (board 06). */
export function WeeklyBars({ className }: { className?: string }) {
  const { data } = useQuery({ queryKey: adminKeys.stats(), queryFn: fetchStats });
  const by = data?.byRoleThisWeek;
  const max = Math.max(1, ...ROLE_ORDER.map((r) => by?.[r] ?? 0));
  return (
    <section className={cn('rounded-card border border-line/70 bg-white p-5 shadow-card sm:p-6', className)} aria-labelledby="weekly-title">
      <h2 id="weekly-title" className="text-base font-extrabold text-ink">
        ثبت‌نام‌های این هفته
      </h2>
      <ul className="mt-5 space-y-3.5">
        {ROLE_ORDER.map((role) => {
          const n = by?.[role] ?? 0;
          return (
            <li key={role} className="grid grid-cols-[84px_1fr_40px] items-center gap-3 text-sm">
              <span className="font-semibold text-ink">{ROLE_LABEL[role]}</span>
              <span className="h-3.5 overflow-hidden rounded-pill bg-surface" role="presentation">
                <span
                  className="block h-full rounded-pill bg-primary"
                  style={{ width: `${n === 0 ? 0 : Math.max(2, (n / max) * 100)}%` }}
                />
              </span>
              <span className="text-end font-bold text-ink" aria-label={`${ROLE_LABEL[role]}: ${faInt(n)}`}>
                {faInt(n)}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * «داوری ویدیوی کلوب ۱۸۰» — placeholder until the Club 180 track adds a video review API.
 * Keeps the board-06 layout slot with an honest «به‌زودی» state instead of fake data.
 */
export function VideoReviewCard({ className }: { className?: string }) {
  return (
    <section className={cn('rounded-card border border-line/70 bg-white p-5 shadow-card sm:p-6', className)} aria-labelledby="video-title">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="video-title" className="text-base font-extrabold text-ink">
            داوری ویدیوی کلوب ۱۸۰
          </h2>
          <p className="mt-1 text-caption text-ink-2">ویدیوی ارسالی اعضای کلوب اینجا داوری می‌شود</p>
        </div>
        <span className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-pill bg-primary-50 px-3 text-[12px] font-semibold text-primary">
          <Eye className="size-3.5" aria-hidden="true" />
          به‌زودی
        </span>
      </div>
      <div className="mt-4 grid aspect-[16/8] place-items-center rounded-card bg-navy text-white/70">
        <div className="flex flex-col items-center gap-3 text-center">
          <span className="grid size-14 place-items-center rounded-full bg-white/10">
            <Clapperboard className="size-6" aria-hidden="true" />
          </span>
          <span className="text-sm">هنوز ویدیویی در صف داوری نیست</span>
        </div>
      </div>
    </section>
  );
}
