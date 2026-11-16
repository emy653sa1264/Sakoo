import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { useAuth, displayName } from '@/lib/auth';
import { AdminStats } from './components/AdminStats';
import { VideoReviewCard, WeeklyBars } from './components/WeeklyBars';

/** /admin — overview for the Super Admin (review workload until the other admin modules land). */
export default function AdminOverviewPage() {
  const { user } = useAuth();
  return (
    <div className="space-y-5 lg:space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[26px] leading-tight font-extrabold text-ink sm:text-h1">نمای کلی</h1>
          {user && <p className="mt-1 text-sm text-ink-2">{displayName(user)}، خوش آمدید.</p>}
        </div>
        <Button asChild>
          <Link to="/admin/registrations">
            <ShieldCheck aria-hidden="true" />
            رفتن به صف بررسی
            <ArrowLeft aria-hidden="true" />
          </Link>
        </Button>
      </header>
      <AdminStats />
      <div className="grid gap-5 md:grid-cols-2">
        <VideoReviewCard />
        <WeeklyBars />
      </div>
    </div>
  );
}
