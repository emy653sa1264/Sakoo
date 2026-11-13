import { Outlet } from 'react-router';
import { OnlineBanner } from '@/features/pwa/OnlineBanner';
import { FOCUS_RING } from '@/lib/ui';
import { cn } from '@/lib/utils';
import { Footer } from './Footer';
import Header from './Header';
import { SLOGAN } from './nav';

export default function Layout() {
  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#main"
        className={cn(
          'sr-only focus:not-sr-only focus:absolute focus:start-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-surface focus:px-4 focus:py-2 focus:text-primary',
          FOCUS_RING,
        )}
      >
        پرش به محتوا
      </a>
      <OnlineBanner />
      <Header />
      <main id="main" tabIndex={-1} className={cn('mx-auto w-full max-w-6xl flex-1 px-4 py-8', FOCUS_RING)}>
        <Outlet />
      </main>
      {/* Slogan placement 2 of 3 (v1.1 07 section 1-1): directly above the footer. */}
      <p className="bg-primary-soft px-4 py-6 text-center text-lg font-semibold text-primary-soft-foreground">{SLOGAN}</p>
      <Footer />
    </div>
  );
}
