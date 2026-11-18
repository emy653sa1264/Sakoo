import { useQuery } from '@tanstack/react-query';
import { BadgeCheck, ShieldX } from 'lucide-react';
import { useParams } from 'react-router';
import { Skeleton } from '@/components/ui/skeleton';
import { compKeys, verifyCard } from '@/features/competitions/api';
import { cn } from '@/lib/utils';
import { WRAP } from './parts';

/** /competitions/verify/:code — public card check (name, competition and result only). */
export default function VerifyCardPage() {
  const { code = '' } = useParams();
  const q = useQuery({ queryKey: compKeys.verify(code), queryFn: () => verifyCard(code), retry: false });
  const v = q.data;
  return (
    <div className={cn(WRAP, 'max-w-md py-10')}>
      <h1 className="text-[26px] font-extrabold text-ink">اعتبارسنجی کارت ورزشکار</h1>
      {q.isLoading ? (
        <Skeleton className="mt-4 h-40 rounded-card" />
      ) : q.isError ? (
        <p role="alert" className="mt-4 rounded-control bg-danger/10 p-3 text-sm font-bold text-danger">{(q.error as Error).message}</p>
      ) : v?.valid ? (
        <div className="mt-4 rounded-card border border-success/40 bg-white p-5 text-center">
          <BadgeCheck className="mx-auto size-12 text-success" aria-hidden="true" />
          <p className="mt-2 text-lg font-extrabold text-success">کارت معتبر است</p>
          <p className="mt-3 text-[20px] font-extrabold text-ink">{v.name}</p>
          <p className="text-sm text-ink-2">{v.competition}</p>
          {v.result && <p className="mt-3 rounded-control bg-saffron-50 px-3 py-1.5 text-sm font-extrabold text-[#9A6A00]">{v.result.label}</p>}
        </div>
      ) : (
        <div className="mt-4 rounded-card border border-danger/40 bg-white p-5 text-center">
          <ShieldX className="mx-auto size-12 text-danger" aria-hidden="true" />
          <p className="mt-2 text-lg font-extrabold text-danger">کارت نامعتبر است</p>
          <p className="mt-1 text-sm text-ink-2">این کد در سامانه یافت نشد یا باطل شده است.</p>
        </div>
      )}
    </div>
  );
}
