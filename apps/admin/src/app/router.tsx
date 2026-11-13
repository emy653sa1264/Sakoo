import type { ReactNode } from 'react';
import { Link, Route, Routes } from 'react-router';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import DocumentReviewPage from '@/features/documents/DocumentReviewPage';
import DocumentsQueuePage from '@/features/documents/DocumentsQueuePage';
import UserDetailPage from '@/features/users/UserDetailPage';
import UsersPage from '@/features/users/UsersPage';
import LoginPage from '@/features/auth/LoginPage';
import { RequireAuth, RequireRole, RequireStaff } from '@/features/auth/guards';
import { useAuth } from '@/features/auth/useAuth';
import Layout from './layout';
import type { SectionKey } from './nav';

const ROLE_LABEL: Record<string, string> = {
  super_admin: 'مدیر کل',
  users_admin: 'مدیر کاربران',
  finance_admin: 'مدیر مالی',
  shop_admin: 'مدیر فروشگاه',
  clubs_admin: 'مدیر باشگاه‌ها',
  judging_admin: 'مدیر داوری',
  content_admin: 'مدیر محتوا',
  support: 'پشتیبانی',
};

function Dashboard() {
  const { user } = useAuth();
  if (!user) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          خوش آمدید، {user.firstName} {user.lastName}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-foreground-secondary">نقش: {ROLE_LABEL[user.role] ?? user.role}</p>
      </CardContent>
    </Card>
  );
}

/** Placeholder owned by a later task (19-21). */
function ComingSoon({ title, task }: { title: string; task: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-foreground-secondary">به‌زودی ({task})</p>
      </CardContent>
    </Card>
  );
}

function NotFound() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>صفحه‌ای که دنبالش هستید وجود ندارد</CardTitle>
      </CardHeader>
      <CardContent>
        <Link to="/" className="text-sm font-medium text-primary underline focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
          بازگشت به داشبورد
        </Link>
      </CardContent>
    </Card>
  );
}

function Guarded({ section, children }: { section: SectionKey; children: ReactNode }) {
  return <RequireRole section={section}>{children}</RequireRole>;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<RequireAuth />}>
        <Route element={<RequireStaff />}>
          <Route element={<Layout />}>
            <Route index element={<Dashboard />} />
            <Route path="users" element={<Guarded section="users"><UsersPage /></Guarded>} />
            <Route path="users/:id" element={<Guarded section="users"><UserDetailPage /></Guarded>} />
            <Route path="documents" element={<Guarded section="documents"><DocumentsQueuePage /></Guarded>} />
            <Route path="documents/:userId/:docId" element={<Guarded section="documents"><DocumentReviewPage /></Guarded>} />
            <Route path="sports" element={<Guarded section="sports"><ComingSoon title="رشته‌های ورزشی" task="وظیفه ۲۱" /></Guarded>} />
            <Route path="settings" element={<Guarded section="settings"><ComingSoon title="تنظیمات" task="وظیفه ۲۱" /></Guarded>} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Route>
      </Route>
    </Routes>
  );
}
