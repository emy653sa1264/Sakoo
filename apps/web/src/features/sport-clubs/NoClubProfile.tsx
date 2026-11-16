import { Building2 } from 'lucide-react';
import { Link } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api';

export const isNoProfile = (e: unknown) => e instanceof ApiError && e.code === 'CLUB_PROFILE_NOT_FOUND';

/** Shown on club-manager pages until the club profile exists. */
export function NoClubProfile({ className }: { className?: string }) {
  return (
    <EmptyState
      className={className ?? 'bg-white'}
      icon={Building2}
      title="ابتدا مشخصات باشگاه را ثبت کنید"
      description="نام، شهر و رشته‌های باشگاه را وارد کنید تا بتوانید مربیان را دعوت کنید."
      action={
        <Button asChild>
          <Link to="/club/profile">ثبت مشخصات باشگاه</Link>
        </Button>
      }
    />
  );
}
