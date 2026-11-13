import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useInstall } from './install';

/** Lives in the mobile drawer. Native prompt button on Chromium, a text hint on iOS, nothing otherwise. */
export function InstallPrompt() {
  const { canInstall, showIosHint, install } = useInstall();
  if (canInstall) {
    return (
      <Button variant="outline" className="w-full justify-start gap-2" onClick={() => void install()}>
        <Download aria-hidden className="size-4" />
        نصب برنامه
      </Button>
    );
  }
  if (showIosHint) {
    return (
      <p className="rounded-md bg-muted p-3 text-sm text-foreground-secondary">
        برای نصب برنامه، دکمهٔ اشتراک‌گذاری مرورگر را بزنید و «افزودن به صفحهٔ اصلی» را انتخاب کنید.
      </p>
    );
  }
  return null;
}
