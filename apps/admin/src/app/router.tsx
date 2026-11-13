import type { ReactNode } from 'react';
import { Route, Routes } from 'react-router';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
            <Route path="users" element={<Guarded section="users"><ComingSoon title="کاربران" task="وظیفه ۱۹" /></Guarded>} />
            <Route path="documents" element={<Guarded section="documents"><ComingSoon title="مدارک" task="وظیفه ۲۰" /></Guarded>} />
            <Route path="sports" element={<Guarded section="sports"><ComingSoon title="رشته‌های ورزشی" task="وظیفه ۲۱" /></Guarded>} />
            <Route path="settings" element={<Guarded section="settings"><ComingSoon title="تنظیمات" task="وظیفه ۲۱" /></Guarded>} />
            <Route path="*" element={<ComingSoon title="صفحه پیدا نشد" task="۴۰۴" />} />
          </Route>
        </Route>
      </Route>
    </Routes>
  );
}
