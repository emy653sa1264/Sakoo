import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { onConsentRefused, type ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { consentKeys } from './api';
import { BirthDateForm } from './BirthDateForm';

const TITLE: Record<string, string> = {
  BIRTH_DATE_REQUIRED: 'تاریخ تولد شما',
  GUARDIAN_REQUIRED: 'اجازهٔ پدر یا مادر لازم است',
  GUARDIAN_APPROVAL_REQUIRED: 'منتظر اجازهٔ پدر یا مادر',
  GUARDIAN_REJECTED: 'پدر یا مادرتان موافق نبود',
};

/** One dialog for the whole app: whatever a person under 18 tries to pay for, it says what is missing and how to go on. */
export function ConsentPrompt({ go }: { go: (to: string) => void }) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const [error, setError] = useState<ApiError | null>(null);
  useEffect(
    () =>
      onConsentRefused((e) => {
        setError(e);
        void qc.invalidateQueries({ queryKey: consentKeys.mine });
      }),
    [qc],
  );
  if (!error) return null;
  const close = () => setError(null);
  const student = user?.roles.some((r) => r.role === 'student' && r.status === 'approved');
  const askAge = error.code === 'BIRTH_DATE_REQUIRED';
  return (
    <Dialog open onOpenChange={(o) => !o && close()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="text-lg font-extrabold text-ink">{TITLE[error.code]}</DialogTitle>
          <DialogDescription className="leading-7 text-ink-2">
            {askAge ? 'برای خرید، رزرو و ثبت‌نام باید سن شما را بدانیم. زیر ۱۸ سال، پدر یا مادر هر مورد را تأیید می‌کند.' : error.message}
          </DialogDescription>
        </DialogHeader>
        {askAge ? (
          <BirthDateForm onDone={close} />
        ) : error.code === 'GUARDIAN_REQUIRED' ? (
          <Button onClick={() => { close(); go(student ? '/student/link-parent' : '/register?role=student'); }}>
            {student ? 'ساخت کد اتصال والدین' : 'ثبت‌نام به‌عنوان هنرجو'}
          </Button>
        ) : (
          <Button variant="outline" onClick={close}>متوجه شدم</Button>
        )}
      </DialogContent>
    </Dialog>
  );
}
