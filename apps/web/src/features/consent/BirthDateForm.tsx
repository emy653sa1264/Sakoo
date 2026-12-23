import { birthDateSchema } from '@seko/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Field } from '@/components/auth/fields';
import { JalaliDateInput } from '@/components/common/JalaliDateInput';
import { Button } from '@/components/ui/button';
import { consentKeys, saveBirthDate } from './api';

/** Asked once from accounts that have no birth date yet. */
export function BirthDateForm({ onDone }: { onDone?: () => void }) {
  const qc = useQueryClient();
  const [date, setDate] = useState('');
  const [error, setError] = useState<string>();
  const m = useMutation({
    mutationFn: saveBirthDate,
    onSuccess: (r) => {
      qc.setQueryData(consentKeys.mine, r);
      toast.success('تاریخ تولد ثبت شد.');
      onDone?.();
    },
    onError: (e) => setError((e as Error).message),
  });
  return (
    <form
      noValidate
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        const r = birthDateSchema.safeParse(date);
        if (!r.success) return setError(date ? r.error.issues[0].message : 'تاریخ تولد را کامل وارد کنید.');
        setError(undefined);
        m.mutate(date);
      }}
    >
      <Field label="تاریخ تولد" required error={error} hint="سال/ماه/روز، مثل ۱۳۹۲/۰۴/۰۷. فقط یک بار ثبت می‌شود.">
        {(p) => <JalaliDateInput {...p} years={[-100, 0]} value={date} onChange={setDate} />}
      </Field>
      <Button type="submit" className="w-full sm:w-auto" disabled={m.isPending}>{m.isPending ? 'در حال ثبت…' : 'ثبت تاریخ تولد'}</Button>
    </form>
  );
}
