import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

/** The non-standard event Chromium fires when the app is installable. */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export interface InstallState {
  /** A native install prompt is available (Chromium). */
  canInstall: boolean;
  /** iOS Safari has no prompt: show the manual "add to home screen" hint. */
  showIosHint: boolean;
  install(): Promise<void>;
}

const InstallContext = createContext<InstallState>({ canInstall: false, showIosHint: false, install: async () => {} });

export function isIos(ua: string, maxTouchPoints = 0): boolean {
  return /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && maxTouchPoints > 1);
}

function isStandalone(): boolean {
  return (
    (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches) ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/** Mounted once at the root so the event is captured even before the drawer is ever opened. */
export function InstallProvider({ children }: { children: ReactNode }) {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault(); // keep the event so the drawer button can trigger it
      setDeferred(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setDeferred(null);
      setInstalled(true);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const install = useCallback(async () => {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice;
    setDeferred(null); // a prompt event can only be used once
  }, [deferred]);

  const value = useMemo<InstallState>(
    () => ({
      canInstall: deferred !== null && !installed,
      showIosHint: !installed && isIos(navigator.userAgent, navigator.maxTouchPoints) && !isStandalone(),
      install,
    }),
    [deferred, installed, install],
  );
  return <InstallContext.Provider value={value}>{children}</InstallContext.Provider>;
}

export const useInstall = () => useContext(InstallContext);
