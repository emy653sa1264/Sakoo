import { CompetitionStatusLabels } from '@seko/shared';
import { useQuery } from '@tanstack/react-query';
import { Search, Trophy } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { Skeleton } from '@/components/ui/skeleton';
import { compKeys, faIsoDate, fetchAdminCompetitions, type CompetitionStatus } from '@/features/competitions/api';
import { faNum } from '@/lib/format';
import { normalizeSearch } from '@/lib/search';
import { chip, CompetitionStatusPill } from '../parts';

const TABS: CompetitionStatus[] = ['pending_approval', 'registration_open', 'registration_closed', 'in_progress', 'finished', 'rejected', 'cancelled'];

/** /admin/competitions — approval queue (default «در انتظار تأیید») and all competitions; rows open the management console. */
export default function AdminCompetitionsPage() {
  const [status, setStatus] = useState<CompetitionStatus | undefined>('pending_approval');
  const [q, setQ] = useState('');
  const list = useQuery({ queryKey: compKeys.admin(status, q), queryFn: () => fetchAdminCompetitions(status, q) });
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[26px] font-extrabold text-ink">مدیریت مسابقات</h1>
        <label className="relative flex h-11 w-full items-center rounded-control border border-line bg-white sm:w-72">
          <Search className="pointer-events-none absolute start-3.5 size-4 text-ink-2" aria-hidden="true" />
          <input type="search" aria-label="جستجوی مسابقه" placeholder="عنوان مسابقه" value={q} onChange={(e) => setQ(normalizeSearch(e.target.value))} className="h-full w-full bg-transparent ps-10 pe-3 text-sm outline-none" />
        </label>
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
        <EmptyState icon={Trophy} title={status === 'pending_approval' ? 'صف تأیید خالی است' : 'مسابقه‌ای پیدا نشد'} />
      ) : (
        <div className="overflow-x-auto rounded-card border border-line bg-white">
          <table className="w-full text-sm">
            <caption className="sr-only">فهرست مسابقات</caption>
            <thead className="bg-surface text-[13px] text-ink-2"><tr>{['عنوان', 'برگزارکننده', 'تاریخ', 'ثبت‌نام', 'وضعیت'].map((h) => <th key={h} className="p-3 text-start">{h}</th>)}</tr></thead>
            <tbody>
              {list.data.items.map((c) => (
                <tr key={c.id} className="border-t border-line">
                  <td className="p-3 font-bold text-ink"><Link to={`/admin/competitions/${c.id}`} className="hover:text-primary">{c.title}</Link></td>
                  <td className="p-3">{c.organizerName}</td>
                  <td className="p-3">{faIsoDate(c.eventDate)}</td>
                  <td className="p-3">{faNum(c.registeredCount)} / {faNum(c.capacity)}</td>
                  <td className="p-3"><CompetitionStatusPill status={c.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
