import { lazy, type ReactNode } from 'react';

// Each admin page is its own chunk; only super admins ever download them.
const AdminOverviewPage = lazy(() => import('./AdminOverviewPage'));
const RegistrationsPage = lazy(() => import('./RegistrationsPage'));
const WithdrawalsAdminPage = lazy(() => import('./commerce/WithdrawalsAdminPage'));
const ShopAdminPage = lazy(() => import('./commerce/ShopAdminPage'));
const BlogAdminPage = lazy(() => import('./commerce/BlogAdminPage'));
const ClubReviewQueuePage = lazy(() => import('./clubs/ClubReviewQueuePage'));
const ClubReviewPage = lazy(() => import('./clubs/ClubReviewPage'));
const AppealsAdminPage = lazy(() => import('./clubs/AppealsAdminPage'));
const JudgesAdminPage = lazy(() => import('./clubs/JudgesAdminPage'));
const ClubsManagePage =lazy(() => import('./clubs/ClubsManagePage'));
const ClubFormPage = lazy(() => import('./clubs/ClubFormPage'));
const CertificateTemplatesPage = lazy(() => import('./clubs/CertificateTemplatesPage'));
const CertificatesAdminPage =lazy(() => import('./clubs/CertificatesAdminPage'));
const UsersPage = lazy(() => import('./users/UsersPage'));
const UserDetailPage = lazy(() => import('./users/UserDetailPage'));
const ReportsPage = lazy(() => import('./reports/ReportsPage'));
const SettingsPage = lazy(() => import('./settings/SettingsPage'));
const RevenueSharesPage = lazy(() => import('./settings/RevenueSharesPage'));
const AdminSpacesPage = lazy(() => import('./spaces/AdminSpacesPage'));
const AdminBookingsPage = lazy(() => import('./bookings/AdminBookingsPage'));
const AdminCouponsPage = lazy(() => import('./coupons/AdminCouponsPage'));
const AdminCommissionPage = lazy(() => import('./commission/AdminCommissionPage'));
const AdminLeaguesPage = lazy(() => import('@/pages/leagues/AdminLeaguesPage'));
const AdminGamePage = lazy(() => import('@/pages/game/AdminGamePage'));
const AdminChallengesPage = lazy(() => import('./challenges/AdminChallengesPage'));
const AdminCoachAdsPage = lazy(() => import('./coach-ads/AdminCoachAdsPage'));
const AdminCoursesPage = lazy(() => import('@/pages/courses/CourseManager').then((m) => ({ default: m.AdminCoursesPage })));
const FinancialAnalyticsPage = lazy(() => import('./analytics/FinancialAnalyticsPage'));
const MarketingAnalyticsPage = lazy(() => import('./analytics/MarketingAnalyticsPage'));
const SpaceFormPage = lazy(() => import('@/pages/spaces/owner/SpaceFormPage'));
const AdminCompetitionsPage = lazy(() => import('@/pages/competitions/manage/AdminCompetitionsPage'));
const CompetitionFormPage = lazy(() => import('@/pages/competitions/manage/CompetitionFormPage'));
const CompetitionManagePage = lazy(() => import('@/pages/competitions/manage/ManageDetailPage'));
const MyWalletPage = lazy(() => import('@/pages/wallet/WalletPage'));

/** Admin pages keyed by path under /admin (every admin nav item now has a real page). */
export const ADMIN_PAGES: Record<string, ReactNode> = {
  '': <AdminOverviewPage />,
  registrations: <RegistrationsPage />,
  withdrawals: <WithdrawalsAdminPage />,
  shop: <ShopAdminPage />,
  blog: <BlogAdminPage />,
  clubs: <ClubReviewQueuePage />,
  'clubs/:id': <ClubReviewPage />,
  // Static segments outrank `clubs/:id` in react-router's ranking, so these never reach the review page.
  'clubs/appeals': <AppealsAdminPage />,
  'clubs/judges': <JudgesAdminPage />,
  'clubs/manage': <ClubsManagePage />,
  'clubs/manage/new': <ClubFormPage />,
  'clubs/manage/:clubId': <ClubFormPage />,
  'clubs/templates': <CertificateTemplatesPage />,
  certificates: <CertificatesAdminPage />,
  bookings: <AdminBookingsPage />,
  spaces: <AdminSpacesPage />,
  'spaces/:id/edit': <SpaceFormPage admin />,
  competitions: <AdminCompetitionsPage />,
  'competitions/new': <CompetitionFormPage />,
  'competitions/:id': <CompetitionManagePage />,
  'competitions/:id/edit': <CompetitionFormPage />,
  coupons: <AdminCouponsPage />,
  commission: <AdminCommissionPage />,
  challenges: <AdminChallengesPage />,
  leagues: <AdminLeaguesPage />,
  game: <AdminGamePage />,
  'coach-ads': <AdminCoachAdsPage />,
  courses: <AdminCoursesPage />,
  'analytics/financial': <FinancialAnalyticsPage />,
  'analytics/marketing': <MarketingAnalyticsPage />,
  users: <UsersPage />,
  'users/:id': <UserDetailPage />,
  reports: <ReportsPage />,
  settings: <SettingsPage />,
  'revenue-shares': <RevenueSharesPage />,
  // The admin's own wallet (monitoring everyone else's lives under «برداشت‌ها»; balances are never editable).
  wallet: <MyWalletPage />,
};
