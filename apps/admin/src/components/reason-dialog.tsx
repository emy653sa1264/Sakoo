import { useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ApiError, messageOf } from '@/api/errors';
import { MAX_REASON, reasonError } from '@/features/users/model';

export const MSG_FORBIDDEN = 'شما مجوز انجام این عملیات را ندارید';

/**
 * Confirmation dialog with an optional reason (`reason: 'none'` = plain confirm step).
 * Closes only on success; submits at most once per attempt (synchronous `busy` guard); focus returns to the
 * opener on cancel/Esc and goes to `afterSuccess()` after success (the opener may be gone by then).
 * `onSubmit` throws to signal failure; the Persian error is shown in the dialog.
 */
export function ReasonDialog({
  title,
  description,
  reason: mode,
  submitLabel = 'تأیید و ثبت',
  opener,
  onSubmit,
  onClose,
  afterSuccess,
}: {
  title: string;
  description: string;
  reason: 'required' | 'optional' | 'none';
  submitLabel?: string;
  opener: HTMLElement | null;
  onSubmit: (reason: string | undefined) => Promise<unknown>;
  onClose: () => void;
  afterSuccess: () => void;
}) {
  const id = useId();
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const succeeded = useRef(false);
  const busy = useRef(false); // synchronous guard: a double click must not post twice
  const err = mode === 'none' ? null : reasonError(reason, mode === 'required');
  const trimmed = reason.trim();

  const submit = async () => {
    if (busy.current || err) return;
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      await onSubmit(trimmed || undefined);
      succeeded.current = true;
      onClose();
    } catch (e) {
      setError(e);
    } finally {
      busy.current = false;
      setPending(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          if (succeeded.current) afterSuccess();
          else opener?.focus();
        }}
      >
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          {mode !== 'none' ? (
            <div className="flex flex-col gap-1">
              <Label htmlFor={`${id}-reason`}>{mode === 'required' ? 'دلیل (الزامی)' : 'دلیل (اختیاری)'}</Label>
              <Textarea
                id={`${id}-reason`}
                value={reason}
                maxLength={MAX_REASON}
                aria-invalid={reason.length > 0 && err ? true : undefined}
                aria-describedby={`${id}-reason-msg`}
                onChange={(e) => setReason(e.target.value)}
              />
              <p id={`${id}-reason-msg`} className={err && reason.length > 0 ? 'text-xs text-danger' : 'text-xs text-muted-foreground'}>
                {err ?? ''}
              </p>
            </div>
          ) : null}
          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error instanceof ApiError && error.status === 403 ? MSG_FORBIDDEN : messageOf(error)}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose} disabled={pending}>
              انصراف
            </Button>
            <Button type="submit" disabled={Boolean(err) || pending}>
              {submitLabel}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
