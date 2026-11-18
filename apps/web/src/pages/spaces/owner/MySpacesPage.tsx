import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Warehouse } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { fetchMySpaces, PRICING_LABEL, spaceKeys, toggleMySpace } from '@/features/spaces/api';
import { faMoney } from '@/lib/format';
import { SpaceStatusPill, useSportName } from '../parts';

/** `/club/spaces/...` or `/coach/spaces/...` → the role's spaces base path. */
export function useSpacesBase() {
  const { pathname } = useLocation();
  return `/${pathname.split('/')[1]}/spaces`;
}

/** Owner list — design 03 «فضاهای من» table (name, sport, price, status) with the «+ فضای جدید» action. */
export default function MySpacesPage() {
  const base = useSpacesBase();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: spaceKeys.mine, queryFn: fetchMySpaces });
  const sportName = useSportName();
  const toggle = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) => toggleMySpace(id, active),
    onSuccess: () => qc.invalidateQueries({ queryKey: spaceKeys.mine }),
    onError: (e) => toast.error((e as Error).message),
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[26px] font-extrabold text-ink">فضاهای من</h1>
        <Button asChild>
          <Link to={`${base}/new`}>
            <Plus data-icon="inline-start" aria-hidden="true" />
            فضای جدید
          </Link>
        </Button>
      </div>
      {q.isLoading ? (
        <Skeleton className="h-48 rounded-card" />
      ) : q.isError ? (
        <p className="text-sm text-danger">{(q.error as Error).message}</p>
      ) : q.data && q.data.length === 0 ? (
        <EmptyState className="bg-white" icon={Warehouse} title="هنوز فضایی ثبت نکرده‌اید" description="اولین فضای تمرینی را ثبت کنید تا پس از تأیید مدیر در بازار نمایش داده شود." action={<Button asChild><Link to={`${base}/new`}>فضای جدید</Link></Button>} />
      ) : (
        <ul className="divide-y divide-line rounded-card border border-line bg-white">
          {q.data?.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4">
              <div className="min-w-0 flex-1">
                <Link to={`${base}/${s.id}`} className="text-[15px] font-extrabold text-ink hover:text-primary">{s.name}</Link>
                <p className="mt-0.5 text-[13px] text-ink-2">
                  {sportName(s.sportId)} · {faMoney(s.basePrice)} / {PRICING_LABEL[s.pricingType]}
                </p>
                {s.status === 'rejected' && s.rejectionReason && <p className="mt-1 text-[13px] text-danger">دلیل رد: {s.rejectionReason}</p>}
              </div>
              <SpaceStatusPill status={s.status} />
              <div className="flex gap-2">
                <Button asChild variant="outline" size="sm"><Link to={`${base}/${s.id}`}>ویرایش</Link></Button>
                {(s.status === 'published' || s.status === 'inactive') && (
                  <Button variant="outline" size="sm" disabled={toggle.isPending} onClick={() => toggle.mutate({ id: s.id, active: s.status === 'inactive' })}>
                    {s.status === 'inactive' ? 'فعال‌سازی' : 'غیرفعال‌سازی'}
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
