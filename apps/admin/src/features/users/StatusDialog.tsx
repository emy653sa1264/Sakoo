import { ReasonDialog, MSG_FORBIDDEN } from '@/components/reason-dialog';
import type { StatusAction } from './model';
import { useStatusChange } from './useUsers';

export { MSG_FORBIDDEN };

/** Confirmation + reason dialog for one status action (see ReasonDialog for the submit/focus rules). */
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
  const mutation = useStatusChange(userId);
  return (
    <ReasonDialog
      title={action.label}
      description={`آیا از «${action.label}» برای این کاربر مطمئن هستید؟ این تغییر در تاریخچهٔ وضعیت ثبت می‌شود.`}
      reason={action.reasonRequired ? 'required' : 'optional'}
      opener={opener}
      onSubmit={(reason) => mutation.mutateAsync({ to: action.to, ...(reason ? { reason } : {}) })}
      onClose={onClose}
      afterSuccess={afterSuccess}
    />
  );
}
