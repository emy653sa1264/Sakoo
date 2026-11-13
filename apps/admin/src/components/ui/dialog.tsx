import * as React from 'react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { cn } from '@/lib/utils';

/**
 * Accessible modal (Radix): focus trap, Esc to close, focus restored to the opener, aria-modal/labelling.
 * Centred with inset + auto margins so it is direction-agnostic (no physical left/right utilities).
 */
const Dialog = DialogPrimitive.Root;

function DialogContent({
  className,
  children,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content>) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-foreground/50" />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        className={cn(
          'fixed inset-0 z-50 m-auto flex h-fit max-h-[90vh] w-[min(32rem,calc(100%-2rem))] flex-col gap-4 overflow-y-auto rounded-lg border border-border bg-surface p-6 text-foreground',
          className,
        )}
        {...props}
      >
        {children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

function DialogTitle({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return <DialogPrimitive.Title className={cn('text-lg font-bold', className)} {...props} />;
}

function DialogDescription({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return <DialogPrimitive.Description className={cn('text-sm text-foreground-secondary', className)} {...props} />;
}

export { Dialog, DialogContent, DialogDescription, DialogTitle };
