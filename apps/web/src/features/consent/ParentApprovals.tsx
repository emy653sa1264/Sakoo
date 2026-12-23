import { ConsentKindLabels, type ConsentRequestDto } from '@seko/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { LoadError, Loading, Panel } from '@/features/coach/ui';
import { faMoney, faRelative } from '@/lib/format';
import { consentKeys, decideConsent, useParentConsents } from './api';
import { ConsentPill } from './MyConsentCard';

const About = ({ r }: { r: ConsentRequestDto }) => (
  <div className="min-w-0 flex-1">
    <p className="text-sm font-extrabold break-words text-ink">{r.title}</p>
    <p className="mt-1 text-caption font-normal text-ink-2">
      {[r.child?.name, ConsentKindLabels[r.kind], faRelative(r.decidedAt ?? r.askedAt)].filter(Boolean).join(' · ')}
    </p>
    <p className="mt-1 text-sm font-bold text-ink">{r.amount ? faMoney(r.amount) : 'رایگان'}</p>
  </div>
);

/** What the children asked for. On the home page (`hideEmpty`) only waiting requests show; the full page adds the history. */
export function ParentApprovals({ hideEmpty }: { hideEmpty?: boolean }) {
  const qc = useQueryClient();
  const q = useParentConsents();
  const m = useMutation({
    mutationFn: (v: { id: string; approve: boolean }) => decideConsent(v.id, v.approve),
    onSuccess: (r) => toast.success(r.status === 'approved' ? 'اجازه دادید. فرزندتان تا ۷ روز می‌تواند آن را کامل کند.' : 'درخواست رد شد.'),
    onError: (e) => toast.error((e as Error).message),
    onSettled: () => qc.invalidateQueries({ queryKey: consentKeys.parent }),
  });
  const items = q.data?.items ?? [];
  const waiting = items.filter((r) => r.status === 'pending');
  const done = items.filter((r) => r.status !== 'pending');
  if (hideEmpty && !waiting.length) return null;
  if (q.isLoading) return <Loading className="min-h-32" />;
  if (q.isError) return <LoadError error={q.error} />;
  return (
    <>
      <Panel title="منتظر اجازهٔ شما" subtitle="فرزند زیر ۱۸ سال تا شما تأیید نکنید نمی‌تواند این موارد را بپردازد.">
        {!waiting.length ? (
          <EmptyState icon={ShieldCheck} title="درخواستی در انتظار شما نیست" />
        ) : (
          <ul className="space-y-3">
            {waiting.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 rounded-control border border-line p-4">
                <About r={r} />
                <div className="flex w-full gap-2 sm:w-auto">
                  <Button className="flex-1" disabled={m.isPending} aria-label={`اجازه می‌دهم: ${r.title}`} onClick={() => m.mutate({ id: r.id, approve: true })}>اجازه می‌دهم</Button>
                  <Button className="flex-1" variant="outline" disabled={m.isPending} aria-label={`رد: ${r.title}`} onClick={() => m.mutate({ id: r.id, approve: false })}>رد</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {!hideEmpty && done.length > 0 && (
        <Panel title="تصمیم‌های قبلی">
          <ul className="divide-y divide-line">
            {done.map((r) => <li key={r.id} className="flex items-center gap-3 py-3"><About r={r} /><ConsentPill status={r.status} /></li>)}
          </ul>
        </Panel>
      )}
    </>
  );
}
