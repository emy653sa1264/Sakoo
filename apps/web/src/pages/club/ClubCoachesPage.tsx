import { toAsciiDigits } from '@seko/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Clock3, Loader2, Trash2, UserCog, UserPlus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { FormAlert } from '@/components/auth/fields';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { inviteClubCoach, removeClubCoach, sportKeys, useClubCoaches, type ClubCoach } from '@/features/sport-clubs/api';
import { isNoProfile, NoClubProfile } from '@/features/sport-clubs/NoClubProfile';
import { Initials } from '@/pages/admin/components/RegistrationQueue';
import { faInt, faNum } from '@/lib/format';

function InviteForm() {
  const qc = useQueryClient();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string>();
  const invite = useMutation({
    mutationFn: (c: string) => inviteClubCoach(c),
    onSuccess: (row) => {
      qc.setQueryData<ClubCoach[]>(sportKeys.coaches, (old) => [...(old ?? []), row]);
      setCode('');
      toast.success(`دعوت برای ${row.name} فرستاده شد.`);
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const c = toAsciiDigits(code).trim();
    if (!/^\d{4}$/.test(c)) return setError('کد مربی ۴ رقم است.');
    setError(undefined);
    invite.mutate(c);
  }

  return (
    <form onSubmit={submit} noValidate className="rounded-card border border-line/70 bg-white p-5 shadow-card sm:p-6" aria-labelledby="invite-h">
      <h2 id="invite-h" className="text-base font-extrabold text-ink">
        دعوت مربی
      </h2>
      <p className="mt-1 text-[13px] leading-6 text-ink-2">
        کد ۴ رقمی مربی را وارد کنید. مربی باید دعوت را بپذیرد؛ تا آن زمان شاگردانش برای شما نمایش داده نمی‌شوند.
      </p>
      <div className="mt-4 flex gap-2">
        <label htmlFor="coach-code" className="sr-only">
          کد مربی
        </label>
        <input
          id="coach-code"
          inputMode="numeric"
          dir="ltr"
          maxLength={4}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="۴۲۱۸"
          aria-invalid={error ? true : undefined}
          className="h-11 w-28 rounded-control border border-line bg-white text-center text-lg font-bold tracking-[0.3em] text-ink outline-none focus:border-primary focus:ring-3 focus:ring-primary/20"
        />
        <Button type="submit" disabled={invite.isPending} className="flex-1 sm:flex-none">
          {invite.isPending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <UserPlus aria-hidden="true" />}
          ارسال دعوت
        </Button>
      </div>
      {(error || invite.error) && <FormAlert className="mt-3">{error ?? invite.error?.message}</FormAlert>}
    </form>
  );
}

/** `/club/coaches` — invite by code, pending/active, remove. */
export default function ClubCoachesPage() {
  const qc = useQueryClient();
  const coaches = useClubCoaches();
  const [removing, setRemoving] = useState<ClubCoach>();
  const remove = useMutation({
    mutationFn: (c: ClubCoach) => removeClubCoach(c.id),
    onSuccess: (_v, c) => {
      qc.setQueryData<ClubCoach[]>(sportKeys.coaches, (old) => old?.filter((x) => x.id !== c.id));
      void qc.invalidateQueries({ queryKey: ['club', 'students'] });
      setRemoving(undefined);
      toast.success(`${c.name} از باشگاه حذف شد.`);
    },
  });

  if (isNoProfile(coaches.error)) {
    return (
      <div className="space-y-5">
        <h1 className="text-[26px] leading-tight font-extrabold text-ink sm:text-h1">مربیان</h1>
        <NoClubProfile />
      </div>
    );
  }

  const active = coaches.data?.filter((c) => c.status === 'active').length ?? 0;
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[26px] leading-tight font-extrabold text-ink sm:text-h1">مربیان</h1>
        {coaches.data && (
          <p className="mt-1 text-sm text-ink-2">{`${faInt(active)} مربی فعال · ${faInt(coaches.data.length - active)} دعوت در انتظار`}</p>
        )}
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <section className="rounded-card border border-line/70 bg-white shadow-card" aria-label="فهرست مربیان">
          {coaches.isLoading ? (
            <Skeleton className="m-5 h-16 rounded-card" />
          ) : coaches.error ? (
            <FormAlert className="m-5">{coaches.error.message}</FormAlert>
          ) : !coaches.data?.length ? (
            <EmptyState className="m-5" icon={UserCog} title="هنوز مربی‌ای به باشگاه نپیوسته" description="با کد مربی، اولین دعوت را بفرستید." />
          ) : (
            <ul className="divide-y divide-line">
              {coaches.data.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-3 px-4 py-4 sm:px-5">
                  <Initials id={c.id} name={c.name} />
                  <div className="min-w-[140px] flex-1">
                    <p className="font-bold text-ink">{c.name}</p>
                    <p className="mt-0.5 text-[13px] text-ink-2">
                      {[c.coachCode && `کد ${faNum(c.coachCode)}`, c.disciplines.map((d) => d.name).join('، ')].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  {c.status === 'pending' ? (
                    <span className="inline-flex h-7 items-center gap-1.5 rounded-pill bg-warning-50 px-3 text-[13px] font-semibold text-warning">
                      <Clock3 className="size-3.5" aria-hidden="true" />
                      در انتظار پذیرش مربی
                    </span>
                  ) : (
                    <span className="text-[13px] font-semibold text-ink">{`${faInt(c.studentCount)} هنرجو`}</span>
                  )}
                  <Button variant="ghost" size="icon-sm" aria-label={`حذف ${c.name}`} onClick={() => setRemoving(c)} className="text-ink-2 hover:text-danger">
                    <Trash2 aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
        <InviteForm />
      </div>

      <Dialog open={!!removing} onOpenChange={(o) => !o && setRemoving(undefined)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{removing ? `حذف ${removing.name}؟` : ''}</DialogTitle>
            <DialogDescription>
              {removing?.status === 'pending' ? 'دعوت این مربی لغو می‌شود.' : 'شاگردان این مربی دیگر در فهرست هنرجویان باشگاه نمایش داده نمی‌شوند.'}
            </DialogDescription>
          </DialogHeader>
          {remove.error && <FormAlert>{remove.error.message}</FormAlert>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setRemoving(undefined)}>
              انصراف
            </Button>
            <Button variant="destructive" onClick={() => removing && remove.mutate(removing)} disabled={remove.isPending}>
              حذف از باشگاه
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
