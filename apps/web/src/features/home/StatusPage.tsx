import { useState, type ReactNode } from 'react';
import { Link, Navigate } from 'react-router';
import { ApiError, MSG_OFFLINE } from '@sakko/web-common';
import { apiClient } from '@/api/client';
import { buttonVariants } from '@/components/ui/button';
import { useAuth } from '@/features/auth/useAuth';
import { usePublicContact, filled } from '@/features/settings/usePublicSettings';
import { cn } from '@/lib/utils';
import { REVIEW_SLA } from './panel-model';

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mx-auto flex max-w-md flex-col items-center gap-4 rounded-lg border border-border bg-surface p-8 text-center">
      <h1 className="text-xl font-bold">{title}</h1>
      {children}
    </section>
  );
}

/** Support contact from settings; renders nothing when not configured (never fake values). */
function Support() {
  const c = usePublicContact();
  const phone = filled(c.phone) ?? filled(c.mobile);
  const email = filled(c.email);
  if (!phone && !email) return null;
  return (
    <p className="text-sm text-foreground-secondary">
      پشتیبانی: {phone}
      {phone && email ? ' — ' : null}
      {email}
    </p>
  );
}

export default function StatusPage() {
  const { user, logout, refresh } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!user) return null;

  const resubmit = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await apiClient.request('POST', '/api/registration/resubmit', {});
      refresh(); // /me now answers the new status
    } catch (e) {
      const missing = e instanceof ApiError && e.code === 'DOCUMENTS_MISSING';
      setError(e instanceof ApiError ? (missing ? 'برخی مدارک الزامی بارگذاری نشده است؛ ابتدا مدارک را اصلاح کنید.' : e.message) : MSG_OFFLINE);
    } finally {
      setBusy(false);
    }
  };
  const logoutBtn = (
    <button type="button" onClick={() => void logout()} className={cn(buttonVariants({ variant: 'outline' }))}>
      خروج
    </button>
  );

  switch (user.status) {
    case 'approved':
      return <Navigate to="/panel" replace />;
    case 'unverified':
      return (
        <Card title="ثبت‌نام شما کامل نشده است">
          <Link to="/register" className={buttonVariants()}>ادامهٔ ثبت‌نام</Link>
        </Card>
      );
    case 'pending_review':
      return (
        <Card title="مدارک شما در حال بررسی است">
          <p className="text-sm text-foreground-secondary">زمان تقریبی بررسی: {REVIEW_SLA[user.role] ?? 'به‌زودی'}</p>
          <p className="text-sm text-foreground-secondary">تا زمان تأیید فقط به داشبورد و پروفایل دسترسی دارید.</p>
          <Link to="/profile" className={buttonVariants({ variant: 'outline' })}>پروفایل</Link>
          {logoutBtn}
        </Card>
      );
    case 'rejected':
      return (
        <Card title="مدارک شما تأیید نشد">
          {user.statusReason ? <p role="note" className="text-sm">دلیل: {user.statusReason}</p> : null}
          <p className="text-sm text-foreground-secondary">مدارک را اصلاح کنید و دوباره برای بررسی ارسال کنید.</p>
          <button type="button" disabled={busy} onClick={() => void resubmit()} className={buttonVariants()}>
            ارسال مجدد برای بررسی
          </button>
          {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
          {logoutBtn}
        </Card>
      );
    case 'suspended':
    case 'blocked':
      return (
        <Card title={user.status === 'suspended' ? 'حساب شما معلق شده است' : 'حساب شما مسدود شده است'}>
          {user.statusReason ? <p className="text-sm">دلیل: {user.statusReason}</p> : null}
          <p className="text-sm text-foreground-secondary">برای پیگیری با پشتیبانی تماس بگیرید.</p>
          <Support />
          {logoutBtn}
        </Card>
      );
    default:
      return <Card title="وضعیت حساب نامشخص است">{logoutBtn}</Card>;
  }
}
