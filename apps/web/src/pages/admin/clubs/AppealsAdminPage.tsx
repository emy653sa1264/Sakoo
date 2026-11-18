import { useQuery } from '@tanstack/react-query';
import { Gavel } from 'lucide-react';
import { Link } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { Skeleton } from '@/components/ui/skeleton';
import { clubKeys, fetchAdminMemberships } from '@/features/clubs/api';
import { faRelative } from '@/lib/format';
import { Initials } from '../components/RegistrationQueue';
import { ClubsAdminTabs } from './ClubsAdminTabs';

/** `/admin/clubs/appeals` — students' appeals against a rejected video, waiting for the admin's decision. */
export default function AppealsAdminPage() {
  const q = useQuery({
    queryKey: [...clubKeys.admin, 'appeals', 'pending'],
    queryFn: () => fetchAdminMemberships(undefined, 1, 50, 'pending'),
  });
  const now = new Date();
  return (
    <div className="space-y-5 lg:space-y-6">
      <header>
        <h1 className="text-[26px] leading-tight font-extrabold text-ink sm:text-h1">اعتراض‌های هنرجویان</h1>
        <p className="mt-1 text-sm text-ink-2">اعتراض را بخوانید و بپذیرید یا رد کنید؛ هنرجو از طریق اعلان‌ها مطلع می‌شود.</p>
      </header>
      <ClubsAdminTabs />
      <section className="rounded-card border border-line/70 bg-white shadow-card">
        {q.isLoading ? (
          <div className="space-y-3 p-5">
            <Skeleton className="h-16 rounded-card" />
          </div>
        ) : q.error ? (
          <p role="alert" className="p-5 text-sm text-danger">
            {q.error.message}
          </p>
        ) : !q.data?.items.length ? (
          <EmptyState className="m-5" icon={Gavel} title="اعتراضی در انتظار بررسی نیست" />
        ) : (
          <ul className="divide-y divide-line">
            {q.data.items.map((m) => (
              <li key={m.id}>
                <Link to={`/admin/clubs/${m.id}`} className="flex flex-wrap items-center gap-3 px-4 py-4 hover:bg-surface sm:px-5">
                  <Initials id={m.id} name={m.holderName} />
                  <span className="min-w-[140px] flex-1">
                    <span className="block font-bold text-ink">{m.holderName}</span>
                    <span className="mt-0.5 block text-[13px] text-ink-2">{`${m.clubTitle} · ${m.disciplineName}`}</span>
                  </span>
                  <span className="text-[13px] text-ink-2">{m.appeal ? `اعتراض ${faRelative(m.appeal.filedAt, now)}` : ''}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
