import { useQuery } from '@tanstack/react-query';
import { IdCard } from 'lucide-react';
import { Link } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { QrCode } from '@/features/clubs/QrCode';
import { compKeys, faIsoDate, fetchMyCards } from '@/features/competitions/api';
import { faNum } from '@/lib/format';
import { cn } from '@/lib/utils';
import { WRAP } from './parts';

/** /competitions/cards — digital athlete cards (QR of the public verify url, plus the code). */
export default function CardsPage() {
  const list = useQuery({ queryKey: compKeys.cards, queryFn: fetchMyCards });
  return (
    <div className={cn(WRAP, 'max-w-3xl py-8 sm:py-10')}>
      <h1 className="text-[26px] font-extrabold text-ink">کارت‌های دیجیتال ورزشکار</h1>
      {list.isLoading ? (
        <Skeleton className="mt-4 h-56 rounded-card" />
      ) : list.isError ? (
        <p className="mt-4 text-sm text-danger">{(list.error as Error).message}</p>
      ) : !list.data?.length ? (
        <EmptyState className="mt-4 bg-white" icon={IdCard} title="هنوز کارتی ندارید" description="پس از ثبت‌نام و پرداخت، کارت دیجیتال شما صادر می‌شود." action={<Button asChild><Link to="/competitions">دیدن مسابقات</Link></Button>} />
      ) : (
        <ul className="mt-4 grid gap-4 sm:grid-cols-2">
          {list.data.map((c) => (
            <li key={c.code} data-testid="athlete-card" className={cn('rounded-card border border-line bg-white p-4', c.status === 'revoked' && 'opacity-60')}>
              <p className="text-[13px] text-ink-2">{c.competitionTitle}</p>
              <p className="mt-0.5 text-[20px] font-extrabold text-ink">{c.athleteName}</p>
              <p className="text-sm text-ink-2">{c.clubName ?? ''}{c.clubName && c.categoryLabel ? ' · ' : ''}{c.categoryLabel ?? ''}</p>
              <div className="mt-3 flex items-center gap-4">
                <QrCode value={c.qrPayload} label={`کد QR کارت ${c.athleteName}`} className="size-28 shrink-0 rounded-control" />
                <dl className="min-w-0 space-y-1 text-sm">
                  <div><dt className="text-ink-2">شمارهٔ شرکت‌کننده</dt><dd className="font-bold text-ink">{faNum(c.bibNumber)}</dd></div>
                  <div><dt className="text-ink-2">زمان</dt><dd className="font-bold text-ink">{faIsoDate(c.eventDate)}</dd></div>
                  <div><dt className="text-ink-2">کد کارت</dt><dd dir="ltr" className="font-mono font-bold break-all text-ink">{c.code}</dd></div>
                </dl>
              </div>
              {c.result && <p className="mt-3 rounded-control bg-saffron-50 px-3 py-1.5 text-center text-sm font-extrabold text-[#9A6A00]">{c.result.label}</p>}
              {c.status === 'revoked' && <p className="mt-3 text-center text-sm font-bold text-danger">این کارت باطل شده است.</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
