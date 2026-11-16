import { Download, Share, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { LogoMark } from '@/components/brand/Logo';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export const INSTALL_HINT_KEY = 'seko.installHint.dismissed';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function readDismissed(): boolean {
  try {
    return localStorage.getItem(INSTALL_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

function writeDismissed() {
  try {
    localStorage.setItem(INSTALL_HINT_KEY, '1');
  } catch {
    /* storage unavailable (private mode): hint just reappears next visit */
  }
}

function isStandalone(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches === true;
}

/** iPhone/iPad Safari (not Chrome/Firefox/Edge wrappers, which cannot add to home screen). */
function isIosSafari(ua: string): boolean {
  const ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  return ios && /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
}

/**
 * PWA install guide. iOS Safari: share-sheet instructions. Android/Chromium: native prompt via
 * `beforeinstallprompt`. Hidden when already installed or dismissed (remembered in localStorage).
 */
export function InstallHint({ className }: { className?: string }) {
  const [dismissed, setDismissed] = useState(readDismissed);
  const [standalone] = useState(isStandalone);
  const [ios] = useState(() => isIosSafari(navigator.userAgent));
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setDeferred(null);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (dismissed || standalone || (!ios && !deferred)) return null;

  const dismiss = () => {
    writeDismissed();
    setDismissed(true);
  };

  return (
    <div
      role="region"
      aria-label="نصب اپلیکیشن سِکو"
      className={cn('flex items-center gap-3 rounded-card border border-line bg-white p-3 shadow-card', className)}
    >
      <span className="grid size-11 shrink-0 place-items-center rounded-control bg-primary-50">
        <LogoMark width={30} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-bold text-ink">سِکو را روی گوشی نصب کنید</div>
        {ios ? (
          <p className="mt-0.5 flex items-center gap-1 text-[13px] text-ink-2">
            <Share className="size-3.5 shrink-0" aria-hidden="true" />
            <span>برای نصب: دکمهٔ اشتراک‌گذاری ← Add to Home Screen</span>
          </p>
        ) : (
          <p className="mt-0.5 text-[13px] text-ink-2">دسترسی سریع‌تر، حتی با اینترنت ضعیف.</p>
        )}
      </div>
      {!ios && deferred && (
        <Button
          size="sm"
          className="h-10 px-3.5"
          onClick={async () => {
            await deferred.prompt();
            const choice = await deferred.userChoice.catch(() => null);
            setDeferred(null);
            if (choice?.outcome === 'accepted') dismiss();
          }}
        >
          <Download data-icon="inline-start" aria-hidden="true" />
          نصب اپلیکیشن
        </Button>
      )}
      <button type="button" onClick={dismiss} aria-label="بستن" className="grid size-11 shrink-0 place-items-center rounded-full text-ink-2">
        <X className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}
