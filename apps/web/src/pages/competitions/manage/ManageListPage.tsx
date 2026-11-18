import { CompetitionStatusLabels } from '@seko/shared';
import { useQuery } from '@tanstack/react-query';
import { Plus, Trophy } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { compKeys, faIsoDate, fetchManaged, type CompetitionStatus } from '@/features/competitions/api';
import { faNum } from '@/lib/format';
import { chip, CompetitionStatusPill, useManageBase } from '../parts';

const TABS: CompetitionStatus[] = ['draft', 'pending_approval', 'registration_open', 'registration_closed', 'in_progress', 'finished', 'rejected'];

/** /club|coach/competitions — my competitions. */
export default function ManageListPage() {
  const base = useManageBase();
  const [status, setStatus] = useState<CompetitionStatus>();
  const list = useQuery({ queryKey: compKeys.manage(status), queryFn: () => fetchManaged(status) });
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[26px] font-extrabold text-ink">مسابقات من</h1>
        <Button asChild><Link to={`${base}/competitions/new`}><Plus data-icon="inline-start" aria-hidden="true" />مسابقهٔ جدید</Link></Button>
      </div>
      <div role="group" aria-label="وضعیت" className="flex gap-2 overflow-x-auto pb-1">
        <button type="button" aria-pressed={!status} className={chip(!status)} onClick={() => setStatus(undefined)}>همه</button>
        {TABS.map((t) => (
          <button key={t} type="button" aria-pressed={status === t} className={chip(status === t)} onClick={() => setStatus(t)}>{CompetitionStatusLabels[t]}</button>
        ))}
      </div>
      {list.isLoading ? (
        <Skeleton className="h-40 rounded-card" />
      ) : list.isError ? (
        <p className="text-sm text-danger">{(list.error as Error).message}</p>
      ) : !list.data?.items.length ? (
        <EmptyState icon={Trophy} title="مسابقه‌ای ندارید" description="با «مسابقهٔ جدید» یک پیش‌نویس بسازید و برای تأیید ارسال کنید." />
      ) : (
        <ul className="space-y-3">
          {list.data.items.map((c) => (
            <li key={c.id}>
              <Link to={`${base}/competitions/${c.id}`} className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-line bg-white p-4 hover:shadow-sm">
                <div className="min-w-0">
                  <p className="truncate text-[16px] font-extrabold text-ink">{c.title}</p>
                  <p className="text-sm text-ink-2">{faIsoDate(c.eventDate)} · {faNum(c.registeredCount)} از {faNum(c.capacity)} نفر</p>
                </div>
                <CompetitionStatusPill status={c.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
