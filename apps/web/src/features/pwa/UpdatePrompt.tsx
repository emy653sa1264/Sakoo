import { useRegisterSW } from 'virtual:pwa-register/react';
import { Button } from '@/components/ui/button';

/** registerType 'prompt': a new service worker waits until the user chooses to apply it. */
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();
  if (!needRefresh) return null;
  return (
    <div
      role="status"
      className="fixed start-4 end-4 bottom-4 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-lg border border-border bg-surface p-4 text-foreground shadow-md"
    >
      <span className="text-sm font-medium">نسخهٔ جدید آماده است</span>
      <span className="flex gap-2">
        <Button size="sm" variant="ghost" onClick={() => setNeedRefresh(false)}>
          بعداً
        </Button>
        <Button size="sm" onClick={() => void updateServiceWorker(true)}>
          به‌روزرسانی
        </Button>
      </span>
    </div>
  );
}
