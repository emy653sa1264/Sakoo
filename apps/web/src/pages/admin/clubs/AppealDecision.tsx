import { useMutation } from '@tanstack/react-query';
import { Check, X } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { FormAlert } from '@/components/auth/fields';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { decideAppeal } from '@/features/clubs/api';
import type { MembershipDetail } from '@/features/clubs/types';
import { faDate, faTime } from '@/lib/format';

const RESULT = { pending: 'در انتظار بررسی', upheld: 'پذیرفته شد', denied: 'رد شد' } as const;

/** The student's appeal against a rejection: read the reason, then uphold (→ approved) or deny (→ one more upload). */
export function AppealDecision({ m, onDone }: { m: MembershipDetail; onDone: (d: MembershipDetail) => void }) {
  const [note, setNote] = useState('');
  const [error, setError] = useState<string>();
  const decide = useMutation({
    mutationFn: (decision: 'uphold' | 'deny') => decideAppeal(m.id, { decision, ...(note.trim() ? { note: note.trim() } : {}) }),
    onSuccess: (d, decision) => {
      toast.success(decision === 'uphold' ? 'اعتراض پذیرفته شد و هنرجو مطلع شد.' : 'اعتراض رد شد و هنرجو مطلع شد.');
      onDone(d);
    },
  });
  const a = m.appeal;
  if (!a) return null;
  return (
    <section className="space-y-3 rounded-card border border-line/70 bg-white p-5 shadow-card sm:p-6" aria-labelledby="appeal-h">
      <div className="flex items-center justify-between gap-3">
        <h2 id="appeal-h" className="text-base font-extrabold text-ink">
          اعتراض هنرجو
        </h2>
        <span className="rounded-pill bg-surface px-2.5 py-0.5 text-[12px] font-bold text-ink-2">{RESULT[a.status]}</span>
      </div>
      <p className="rounded-card bg-primary-50 p-3 text-sm leading-7 text-ink">{a.reason}</p>
      <p className="text-[13px] text-ink-2">{`ثبت: ${faDate(a.filedAt)} · ساعت ${faTime(a.filedAt)}`}</p>
      {a.decisionNote && <p className="text-sm text-ink">{`پاسخ مدیر: ${a.decisionNote}`}</p>}
      {a.status === 'pending' && (
        <>
          <label htmlFor="appeal-note" className="block text-sm font-bold text-ink">
            پاسخ به هنرجو
          </label>
          <Textarea id="appeal-note" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
          {(error || decide.error) && <FormAlert>{error ?? decide.error?.message}</FormAlert>}
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" className="text-success" disabled={decide.isPending} onClick={() => (setError(undefined), decide.mutate('uphold'))}>
              <Check aria-hidden="true" />
              پذیرش اعتراض
            </Button>
            <Button
              variant="outline"
              className="text-danger"
              disabled={decide.isPending}
              onClick={() => (note.trim().length < 10 ? setError('دلیل را حداقل در ۱۰ کاراکتر بنویسید.') : (setError(undefined), decide.mutate('deny')))}
            >
              <X aria-hidden="true" />
              رد اعتراض
            </Button>
          </div>
          <p className="text-[12px] text-ink-2">با رد اعتراض، هنرجو فقط یک بار دیگر می‌تواند ویدیوی جدید بارگذاری کند؛ با پذیرش، ویدیو تأیید می‌شود.</p>
        </>
      )}
    </section>
  );
}
