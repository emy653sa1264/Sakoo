import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ApiError, messageOf } from '@/api/errors';
import { MAX_REASON, reasonError, type StatusAction } from './model';
import { useStatusChange } from './useUsers';

/** Confirmation + reason dialog for one status action. Closes only on success; submits at most once per attempt. */
export const MSG_FORBIDDEN = 'شما مجوز انجام این عملیات را ندارید';

export function StatusDialog({
  action,
  userId,
  opener,
  onClose,
  afterSuccess,
}: {
  action: StatusAction;
  userId: string;
  /** The button that opened the dialog (from its click event); focus returns here on cancel/Esc. */
  opener: HTMLElement | null;
  onClose: () => void;
  /** After success the opener may be gone (the status changed): move focus somewhere stable. */
  afterSuccess: () => void;
}) {
  const [reason, setReason] = useState('');
  const mutation = useStatusChange(userId);
  const succeeded = useRef(false);
  const busy = useRef(false); // synchronous guard: a double click must not post twice
  const err = reasonError(reason, action.reasonRequired);
  const trimmed = reason.trim();

  const submit = async () => {
    if (busy.current || err) return;
    busy.current = true;
    try {
      await mutation.mutateAsync({ to: action.to, ...(trimmed ? { reason: trimmed } : {}) });
      succeeded.current = true;
      onClose();
    } catch {
      // surfaced below through mutation.error
    } finally {
      busy.current = false;
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !mutation.isPending && onClose()}>
      <DialogContent
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          if (succeeded.current) afterSuccess();
          else opener?.focus();
        }}
      >
        <DialogTitle>{action.label}</DialogTitle>
        <DialogDescription>
          آیا از «{action.label}» برای این کاربر مطمئن هستید؟ این تغییر در تاریخچهٔ وضعیت ثبت می‌شود.
        </DialogDescription>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <div className="flex flex-col gap-1">
            <Label htmlFor="status-reason">{action.reasonRequired ? 'دلیل (الزامی)' : 'دلیل (اختیاری)'}</Label>
            <Textarea
              id="status-reason"
              value={reason}
              maxLength={MAX_REASON}
              aria-invalid={reason.length > 0 && err ? true : undefined}
              aria-describedby="status-reason-msg"
              onChange={(e) => setReason(e.target.value)}
            />
            <p id="status-reason-msg" className={err && reason.length > 0 ? 'text-xs text-danger' : 'text-xs text-muted-foreground'}>
              {err ?? ''}
            </p>
          </div>
          {mutation.isError ? (
            <p role="alert" className="text-sm text-danger">
              {mutation.error instanceof ApiError && mutation.error.status === 403 ? MSG_FORBIDDEN : messageOf(mutation.error)}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>
              انصراف
            </Button>
            <Button type="submit" disabled={Boolean(err) || mutation.isPending}>
              تأیید و ثبت
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
