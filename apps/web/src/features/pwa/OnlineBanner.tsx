import { useSyncExternalStore } from 'react';

function subscribe(cb: () => void) {
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => {
    window.removeEventListener('online', cb);
    window.removeEventListener('offline', cb);
  };
}
export const useOnline = () =>
  useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );

export const OFFLINE_MESSAGE = 'اتصال اینترنت برقرار نیست';

export function OnlineBanner() {
  const online = useOnline();
  if (online) return null;
  return (
    <div role="status" className="bg-warning-soft px-4 py-2 text-center text-sm text-warning-soft-foreground">
      {OFFLINE_MESSAGE}. برخی بخش‌ها تا برقراری دوباره اتصال کار نمی‌کنند و عملیات حساس انجام نمی‌شود.
    </div>
  );
}
