import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router';
import { ErrorState, safeNext } from '@sakko/web-common';
import LoginPage from '@/features/auth/LoginPage';
import { useAuth } from '@/features/auth/useAuth';
import RegistrationFlow from '@/features/registration/RegistrationFlow';
import { TermsPage } from '@/features/registration/TermsStep';
import StatusPage from '@/features/home/StatusPage';
import ProfilePage from '@/features/home/ProfilePage';
import { PanelIndex, PanelRole, PanelSectionSoon } from '@/features/home/PanelRouter';
import Layout from './Layout';
import { ComingSoon, Home, NotFound, StaffNotice } from './pages';
import { isStaffRole } from './nav';

/** Signed-in end users only. Admin staff are sent to the "separate panel" message (no link to it). */
function RequireEndUser() {
  const { user, status, refresh } = useAuth();
  const loc = useLocation();
  if (status === 'loading') return <p role="status" className="p-6 text-sm text-foreground-secondary">در حال بارگذاری…</p>;
  if (status === 'error') return <ErrorState onRetry={refresh} />;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(safeNext(loc.pathname + loc.search))}`} replace />;
  if (isStaffRole(user.role)) return <Navigate to="/staff-notice" replace />;
  return <Outlet />;
}

// Pages not built yet: the phase is where the feature arrives (v1.1 integration spec section 5).
const SOON: { path: string; feature: string; phase: number }[] = [
  { path: 'coaches', feature: 'مربیان', phase: 2 },
  { path: 'clubs', feature: 'باشگاه‌ها', phase: 3 },
  { path: 'certificates', feature: 'استعلام احکام', phase: 3 },
  { path: 'club180', feature: 'کلوب ۱۸۰تایی‌ها', phase: 3 },
  { path: 'shop', feature: 'فروشگاه', phase: 4 },
  { path: 'about', feature: 'دربارهٔ ما', phase: 1 },
  { path: 'contact', feature: 'ارتباط با ما', phase: 5 },
  { path: 'rules', feature: 'قوانین و مقررات', phase: 1 },
  { path: 'privacy', feature: 'حریم خصوصی', phase: 1 },
  { path: 'refund', feature: 'سیاست بازگشت وجه', phase: 4 },
  { path: 'faq', feature: 'سؤالات متداول', phase: 5 },
];

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        {SOON.map((s) => (
          <Route key={s.path} path={s.path} element={<ComingSoon feature={s.feature} phase={s.phase} />} />
        ))}
        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<RegistrationFlow />} />
        <Route path="terms" element={<TermsPage />} />
        <Route path="staff-notice" element={<StaffNotice />} />
        <Route element={<RequireEndUser />}>
          <Route path="status" element={<StatusPage />} />
          <Route path="panel" element={<PanelIndex />} />
          <Route path="panel/:segment" element={<PanelRole />} />
          <Route path="panel/:segment/:section" element={<PanelSectionSoon />} />
          <Route path="profile" element={<ProfilePage />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
