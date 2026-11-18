import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Gavel, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { FormAlert } from '@/components/auth/fields';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { faDate } from '@/lib/format';
import { clubKeys, fileAppeal } from './api';
import type { Membership } from './types';

/** True when this section has anything to show for the membership. */
export const hasAppealContent = (m: Membership) => !!m.canAppeal || !!m.appeal;

/** «ثبت اعتراض» for a rejected video, plus the appeal's state and result. Shown only when the server allows it. */
export function AppealSection({ slug, m }: { slug: string; m: Membership }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string>();
  const send = useMutation({
    mutationFn: () => fileAppeal(slug, reason.trim()),
    onSuccess: (next) => {
      qc.setQueryData(clubKeys.membership(slug), next);
      setOpen(false);
    },
  });
  if (!hasAppealContent(m)) return null;
  const a = m.appeal;

  return (
    <section className="rounded-card border border-line/70 bg-white p-5 shadow-card sm:p-7" aria-labelledby="appeal-title">
      <h2 id="appeal-title" className="flex items-center gap-2 text-base font-extrabold text-ink">
        <Gavel className="size-5 text-primary" aria-hidden="true" />
        اعتراض به نتیجهٔ داوری
      </h2>

      {m.canAppeal && !open && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm leading-7 text-ink-2">اگر با رد شدن ویدیو موافق نیستید، یک بار می‌توانید اعتراض خود را ثبت کنید.</p>
          <Button onClick={() => setOpen(true)}>ثبت اعتراض</Button>
        </div>
      )}
      {m.canAppeal && open && (
        <form
          className="mt-3 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (reason.trim().length < 10) return setError('دلیل را حداقل در ۱۰ کاراکتر بنویسید.');
            setError(undefined);
            send.mutate();
          }}
        >
          <label htmlFor="appeal-reason" className="block text-sm font-bold text-ink">
            دلیل اعتراض
          </label>
          <Textarea id="appeal-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} rows={4} />
          {(error || send.error) && <FormAlert>{error ?? send.error?.message}</FormAlert>}
          <div className="flex gap-2">
            <Button type="submit" disabled={send.isPending} aria-busy={send.isPending || undefined}>
              {send.isPending && <Loader2 className="animate-spin" aria-hidden="true" />}
              ارسال اعتراض
            </Button>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              انصراف
            </Button>
          </div>
        </form>
      )}

      {a?.status === 'pending' && (
        <p className="mt-3 text-sm leading-7 text-ink">{`اعتراض شما در ${faDate(a.filedAt)} ثبت شد و در انتظار بررسی مدیر است.`}</p>
      )}
      {a?.status === 'upheld' && (
        <p className="mt-3 text-sm leading-7 text-success">
          اعتراض شما پذیرفته شد و ویدیوی شما تأیید شد.
          {a.decisionNote && <span className="block text-ink">{`توضیح مدیر: ${a.decisionNote}`}</span>}
        </p>
      )}
      {a?.status === 'denied' && (
        <div className="mt-3 text-sm leading-7 text-ink">
          <p className="text-danger">اعتراض شما رد شد.</p>
          {a.decisionNote && <p>{`دلیل: ${a.decisionNote}`}</p>}
          {m.extraSubmission === 'available' && <p className="font-bold">فقط یک بار دیگر می‌توانید ویدیوی جدید بارگذاری کنید.</p>}
          {m.extraSubmission === 'used' && <p className="text-ink-2">فرصت بارگذاری دوبارهٔ ویدیو استفاده شده است.</p>}
        </div>
      )}
    </section>
  );
}
