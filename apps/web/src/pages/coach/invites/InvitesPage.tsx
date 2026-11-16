import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Check, MailX, X } from 'lucide-react';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { acceptInvite, coachKeys, declineInvite, fetchInvites, type ClubInvite } from '@/features/coach/api';
import { LoadError, Loading, PageHeader } from '@/features/coach/ui';

function InviteCard({ inv }: { inv: ClubInvite }) {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: coachKeys.invites() });
  const accept = useMutation({
    mutationFn: () => acceptInvite(inv.clubId),
    onSuccess: () => {
      toast.success(`به ${inv.name} پیوستید`);
      done();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const decline = useMutation({
    mutationFn: () => declineInvite(inv.clubId),
    onSuccess: () => {
      toast('دعوت رد شد');
      done();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const busy = accept.isPending || decline.isPending;
  const place = [inv.cityName, inv.provinceName].filter(Boolean).join('، ');
  const meta = [place, inv.disciplines.map((d) => d.name).join('، ')].filter(Boolean).join(' · ');
  const titleId = `inv-${inv.clubId}`;
  return (
    <article aria-labelledby={titleId} className="rounded-card border border-line/70 bg-white p-5 shadow-card">
      <div className="flex items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-control bg-primary-50 text-primary">
          <Building2 className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 id={titleId} className="text-[16px] font-extrabold text-ink">
            {inv.name}
          </h2>
          {meta && <p className="mt-0.5 text-caption font-normal text-ink-2">{meta}</p>}
        </div>
      </div>
      <p className="mt-3 text-sm text-ink-2">
        با پذیرفتن دعوت، مدیر باشگاه نام و آمار شاگردان شما را می‌بیند. تا پیش از پذیرش، هیچ اطلاعاتی از شاگردان شما به باشگاه نمی‌رسد.
      </p>
      <div className="mt-4 flex gap-2">
        <Button className="flex-1 sm:flex-none" disabled={busy} onClick={() => accept.mutate()}>
          <Check aria-hidden="true" />
          پذیرفتن
        </Button>
        <Button variant="outline" className="flex-1 sm:flex-none" disabled={busy} onClick={() => decline.mutate()}>
          <X aria-hidden="true" />
          رد دعوت
        </Button>
      </div>
    </article>
  );
}

/** Pending invitations from sport clubs (consent step before a club sees the coach's students). */
export default function InvitesPage() {
  const q = useQuery({ queryKey: coachKeys.invites(), queryFn: fetchInvites });
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="دعوت باشگاه‌ها" subtitle="باشگاه‌هایی که شما را به عنوان مربی دعوت کرده‌اند." back={{ to: '/coach', label: 'بازگشت به خانه' }} />
      {q.isLoading ? (
        <Loading />
      ) : q.isError ? (
        <LoadError error={q.error} />
      ) : !q.data?.length ? (
        <EmptyState icon={MailX} className="bg-white" title="دعوت در انتظاری ندارید" description="وقتی باشگاهی شما را با کد مربی دعوت کند، اینجا نمایش داده می‌شود." />
      ) : (
        <div className="flex flex-col gap-3">
          {q.data.map((inv) => (
            <InviteCard key={inv.clubId} inv={inv} />
          ))}
        </div>
      )}
    </div>
  );
}
