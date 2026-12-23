import { CoachAddStudentInput } from '@seko/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Field, MobileInput } from '@/components/auth/fields';
import { JalaliDateInput } from '@/components/common/JalaliDateInput';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { addStudent, coachKeys } from '@/features/coach/api';
import { ApiError } from '@/lib/api';

type Key = 'firstName' | 'lastName' | 'mobile' | 'nationalId' | 'birthDate';
const EMPTY: Record<Key, string> = { firstName: '', lastName: '', mobile: '', nationalId: '', birthDate: '' };
const SERVER_FIELD: Record<string, Key> = {
  ALREADY_YOUR_STUDENT: 'mobile',
  ALREADY_INVITED: 'mobile',
  HAS_ACCOUNT: 'mobile',
  CANNOT_ADD_SELF: 'mobile',
  INVITE_DECLINED: 'mobile',
  NATIONAL_ID_IN_USE: 'nationalId',
};

/**
 * «افزودن هنرجو»: the coach registers one of their own students (who gets an SMS with how to sign in), or invites an
 * existing student account, which joins the roster only once the student accepts.
 */
export function AddStudentDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<Key, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const close = () => {
    setForm(EMPTY);
    setErrors({});
    setFormError(null);
    onClose();
  };

  const save = useMutation({
    mutationFn: addStudent,
    onSuccess: (r) => {
      if (r.invited) toast.success(`دعوت برای ${r.name} فرستاده شد؛ پس از پذیرش، در شاگردان شما نمایش داده می‌شود.`);
      else toast.success(`${r.name} به شاگردان شما اضافه شد و پیامک ورود برایش ارسال شد.`);
      void qc.invalidateQueries({ queryKey: coachKeys.students() });
      void qc.invalidateQueries({ queryKey: coachKeys.dashboard() });
      close();
    },
    onError: (e: Error) => {
      const field = e instanceof ApiError ? SERVER_FIELD[e.code] : undefined;
      if (field) setErrors({ [field]: e.message });
      else setFormError(e.message);
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const parsed = CoachAddStudentInput.safeParse(form);
    if (!parsed.success) {
      const next: Partial<Record<Key, string>> = {};
      for (const issue of parsed.error.issues) {
        const k = issue.path[0] as Key;
        next[k] ??= k === 'firstName' || k === 'lastName' ? 'حداقل ۲ حرف وارد کنید.' : k === 'birthDate' && !form.birthDate ? 'تاریخ تولد را کامل وارد کنید.' : issue.message;
      }
      setErrors(next);
      return;
    }
    setErrors({});
    save.mutate(parsed.data);
  };

  const set = (k: Key) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-lg font-extrabold text-ink">افزودن هنرجو</DialogTitle>
          <DialogDescription className="text-ink-2">
            اگر هنرجو هنوز در سِکو حساب ندارد، مستقیم به شاگردان شما اضافه می‌شود و پیامک ورود دریافت می‌کند. اگر حساب هنرجو دارد، برایش دعوت فرستاده می‌شود و پس از پذیرش، در شاگردان شما نمایش داده می‌شود.
          </DialogDescription>
        </DialogHeader>
        <form noValidate onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="نام" required error={errors.firstName}>
              {(p) => <Input {...p} value={form.firstName} onChange={set('firstName')} autoFocus />}
            </Field>
            <Field label="نام خانوادگی" required error={errors.lastName}>
              {(p) => <Input {...p} value={form.lastName} onChange={set('lastName')} />}
            </Field>
          </div>
          <Field label="شمارهٔ موبایل هنرجو" required error={errors.mobile}>
            {(p) => <MobileInput {...p} value={form.mobile} onChange={set('mobile')} />}
          </Field>
          <Field label="کد ملی" required error={errors.nationalId}>
            {(p) => <Input {...p} dir="ltr" inputMode="numeric" value={form.nationalId} onChange={set('nationalId')} className="text-start" />}
          </Field>
          <Field label="تاریخ تولد" required error={errors.birthDate} hint="سال/ماه/روز، مثل ۱۳۹۲/۰۴/۰۷">
            {(p) => <JalaliDateInput {...p} years={[-100, 0]} value={form.birthDate} onChange={(birthDate) => setForm((f) => ({ ...f, birthDate }))} />}
          </Field>
          {formError && <p className="text-[13px] text-danger">{formError}</p>}
          <div className="flex gap-3 pt-1">
            <Button type="button" variant="outline" className="w-28 shrink-0" onClick={close}>
              انصراف
            </Button>
            <Button type="submit" className="flex-1" disabled={save.isPending}>
              {save.isPending ? 'در حال ثبت…' : 'افزودن هنرجو'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
