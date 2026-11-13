import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { messageOf } from '@/api/errors';
import { MAX_REASON, reasonError, type StatusAction } from './model';
import { useStatusChange } from './useUsers';

/** Confirmation + reason dialog for one status action. Closes only on success; submits at most once per attempt. */
export function StatusDialog({ action, userId, onClose }: { action: StatusAction; userId: string; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const mutation = useStatusChange(userId);
  // Radix restores focus to its Trigger only; this dialog is opened from a button state, so remember the opener ourselves.
  const [opener] = useState(() => (document.activeElement instanceof HTMLElement ? document.activeElement : null));
  const busy = useRef(false); // synchronous guard: a double click must not post twice
  const err = reasonError(reason, action.reasonRequired);
  const trimmed = reason.trim();

  const submit = async () => {
    if (busy.current || err) return;
    busy.current = true;
    try {
      await mutation.mutateAsync({ to: action.to, ...(trimmed ? { reason: trimmed } : {}) });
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
          opener?.focus();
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
              {messageOf(mutation.error)}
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
