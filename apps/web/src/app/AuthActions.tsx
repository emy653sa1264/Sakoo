import { Link } from 'react-router';
import { buttonVariants } from '@/components/ui/button';
import { useAuth } from '@/features/auth/useAuth';
import { UserMenu } from './UserMenu';

export function AuthActions() {
  const { user, status } = useAuth();
  if (status === 'loading') return null;
  if (user) return <UserMenu />;
  return (
    <div className="flex items-center gap-2">
      <Link to="/login" className={buttonVariants({ variant: 'outline' })}>
        ورود
      </Link>
      <Link to="/register" className={buttonVariants()}>
        ثبت‌نام
      </Link>
    </div>
  );
}

