import { lazy, type ReactNode } from 'react';

// Each coach screen is its own chunk; CoachShell provides the Suspense boundary.
const CoachDashboardPage = lazy(() => import('./CoachDashboardPage'));
const ClassesPage = lazy(() => import('./classes/ClassesPage'));
const ClassFormPage = lazy(() => import('./classes/ClassFormPage'));
const ClassDetailPage = lazy(() => import('./classes/ClassDetailPage'));
const AttendancePage = lazy(() => import('./attendance/AttendancePage'));
const SessionAttendancePage = lazy(() => import('./attendance/SessionAttendancePage'));
const StudentsPage = lazy(() => import('./students/StudentsPage'));
const StudentProfilePage = lazy(() => import('./students/StudentProfilePage'));
const ProgressEntryPage = lazy(() => import('./progress/ProgressEntryPage'));
const ProgramsPage = lazy(() => import('./programs/ProgramsPage'));
const ProgramNewPage = lazy(() => import('./programs/ProgramNewPage'));
const ProgramDetailPage = lazy(() => import('./programs/ProgramDetailPage'));
const InvitesPage = lazy(() => import('./invites/InvitesPage'));
const FinancePage = lazy(() => import('./finance/FinancePage'));
const CoachLeaguesPage = lazy(() => import('@/pages/leagues/CoachLeaguesPage'));
const CoachAnalyticsPage = lazy(() => import('./analytics/CoachAnalyticsPage'));
const CoachCoursesPage = lazy(() => import('@/pages/courses/CourseManager').then((m) => ({ default: m.CoachCoursesPage })));
const CoachMessagesPage = lazy(() => import('./messages/CoachMessagesPage'));
const MySpacesPage = lazy(() => import('@/pages/spaces/owner/MySpacesPage'));
const OwnerBookingsPage = lazy(() => import('@/pages/bookings/owner/OwnerBookingsPage'));
const OffersPage = lazy(() => import('@/pages/spaces/owner/OffersPage'));
const MyEarningsPage = lazy(() => import('@/pages/spaces/owner/MyEarningsPage'));
const SpaceFormPage = lazy(() => import('@/pages/spaces/owner/SpaceFormPage'));
const CompetitionsListPage = lazy(() => import('@/pages/competitions/manage/ManageListPage'));
const CompetitionFormPage = lazy(() => import('@/pages/competitions/manage/CompetitionFormPage'));
const CompetitionManagePage = lazy(() => import('@/pages/competitions/manage/ManageDetailPage'));

/**
 * Real coach pages keyed by path under /coach (`wallet` and the platform links come from the shared role pages).
 */
export const COACH_PAGES: Record<string, ReactNode> = {
  '': <CoachDashboardPage />,
  analytics: <CoachAnalyticsPage />,
  leagues: <CoachLeaguesPage />,
  courses: <CoachCoursesPage />,
  classes: <ClassesPage />,
  'classes/new': <ClassFormPage />,
  'classes/:id': <ClassDetailPage />,
  'classes/:id/edit': <ClassFormPage />,
  attendance: <AttendancePage />,
  'attendance/:sessionId': <SessionAttendancePage />,
  students: <StudentsPage />,
  'students/:id': <StudentProfilePage />,
  progress: <ProgressEntryPage />,
  programs: <ProgramsPage />,
  'programs/new': <ProgramNewPage />,
  'programs/:id': <ProgramDetailPage />,
  invites: <InvitesPage />,
  finance: <FinancePage />,
  messages: <CoachMessagesPage />,
  bookings: <OwnerBookingsPage />,
  spaces: <MySpacesPage />,
  'spaces/new': <SpaceFormPage />,
  offers: <OffersPage />,
  earnings: <MyEarningsPage />,
  'spaces/:id': <SpaceFormPage />,
  competitions: <CompetitionsListPage />,
  'competitions/new': <CompetitionFormPage />,
  'competitions/:id': <CompetitionManagePage />,
  'competitions/:id/edit': <CompetitionFormPage />,
};
