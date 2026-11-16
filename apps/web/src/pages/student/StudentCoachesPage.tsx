import { StudentAddCoachInput } from '@seko/shared';
import { Check, Plus, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Field } from '@/components/auth/fields';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAddStudentCoach, useAnswerCoachInvite, useCoachInvites, useStudentCoaches } from '@/features/family/api';
import type { CoachInfo } from '@/features/family/types';
import { CoachRow, PageTitle, Panel, QueryGate, coachSubtitle } from '@/features/family/ui';

/** «افزودن مربی»: the coach's 4-digit code; the coach is added at once (the student is the one acting). */
function AddCoachForm({ onDone }: { onDone: () => void }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string>();
  const add = useAddStudentCoach();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = StudentAddCoachInput.safeParse({ coachCode: code });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'کد ۴ رقمی مربی را وارد کنید.');
    setError(undefined);
    add.mutate(parsed.data.coachCode, {
      onSuccess: (c) => {
        toast.success(`${c.name} به مربیان شما اضافه شد.`);
        onDone();
      },
      onError: (err: Error) => setError(err.message),
    });
  };

  return (
    <form noValidate onSubmit={submit} className="mt-4 space-y-3 border-t border-line pt-4">
      <Field label="کد مربی" error={error} hint="کد ۴ رقمی را از مربی خود بگیرید.">
        {(p) => (
          <Input {...p} dir="ltr" inputMode="numeric" maxLength={4} autoFocus value={code} onChange={(e) => setCode(e.target.value)} className="text-start" />
        )}
      </Field>
      <div className="flex gap-2">
        <Button type="button" variant="outline" className="w-28 shrink-0" onClick={onDone}>
          انصراف
        </Button>
        <Button type="submit" className="flex-1" disabled={add.isPending}>
          {add.isPending ? 'در حال افزودن…' : 'افزودن'}
        </Button>
      </div>
    </form>
  );
}

function Invitations() {
  const invites = useCoachInvites();
  const answer = useAnswerCoachInvite();
  if (!invites.data?.length) return null;
  const respond = (c: CoachInfo, accept: boolean) =>
    answer.mutate(
      { coachId: c.id, accept },
      {
        onSuccess: () => toast.success(accept ? `${c.name} به مربیان شما اضافه شد.` : `دعوت ${c.name} رد شد.`),
        onError: (e: Error) => toast.error(e.message),
      },
    );
  return (
    <Panel title="دعوت‌های مربیان" subtitle="این مربیان می‌خواهند شما را به شاگردان خود اضافه کنند. تا نپذیرید، به اطلاعات شما دسترسی ندارند.">
      <ul aria-label="دعوت‌های مربیان" className="divide-y divide-line">
        {invites.data.map((c) => (
          <li key={c.id} className="py-3 first:pt-0 last:pb-0">
            <CoachRow
              name={c.name}
              photoFileId={c.photoFileId}
              subtitle={coachSubtitle(c)}
              action={
                <div className="flex shrink-0 gap-2">
                  <Button size="sm" disabled={answer.isPending} onClick={() => respond(c, true)} aria-label={`پذیرفتن دعوت ${c.name}`}>
                    <Check aria-hidden="true" />
                    پذیرفتن
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={answer.isPending}
                    onClick={() => respond(c, false)}
                    aria-label={`رد دعوت ${c.name}`}
                  >
                    <X aria-hidden="true" />
                    رد
                  </Button>
                </div>
              }
            />
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** /student/coaches — «مربیان من»: every coach, adding one by code, and coaches' pending invitations. */
export default function StudentCoachesPage() {
  const coaches = useStudentCoaches();
  const [adding, setAdding] = useState(false);

  return (
    <div className="mx-auto max-w-xl space-y-4 lg:space-y-5">
      <PageTitle title="مربیان من" subtitle="می‌توانید هم‌زمان نزد چند مربی تمرین کنید؛ هر مربی فقط کلاس‌های خودش را می‌بیند." />

      <Invitations />

      <Panel
        title="مربیان من"
        action={
          !adding && (
            <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
              <Plus aria-hidden="true" />
              افزودن مربی
            </Button>
          )
        }
      >
        <QueryGate isLoading={coaches.isLoading} error={coaches.error} retry={() => coaches.refetch()}>
          {coaches.data?.length ? (
            <ul aria-label="مربیان من" className="divide-y divide-line">
              {coaches.data.map((c) => (
                <li key={c.id} className="py-3 first:pt-0 last:pb-0">
                  <CoachRow name={c.name} photoFileId={c.photoFileId} subtitle={coachSubtitle(c)} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-2">هنوز مربی‌ای ندارید. با کد مربی، او را اضافه کنید.</p>
          )}
        </QueryGate>
        {adding && <AddCoachForm onDone={() => setAdding(false)} />}
      </Panel>
    </div>
  );
}
