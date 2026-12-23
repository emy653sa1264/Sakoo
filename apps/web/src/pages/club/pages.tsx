import type { ReactNode } from 'react';
import { lazyPage } from '@/pages/clubs/routes';

/** Club manager pages under /club (each its own chunk). */
export const CLUB_MANAGER_PAGES: Record<string, ReactNode> = {
  '': lazyPage(() => import('./ClubHomePage')),
  profile: lazyPage(() => import('./ClubProfilePage')),
  coaches: lazyPage(() => import('./ClubCoachesPage')),
  students: lazyPage(() => import('./ClubStudentsPage')),
  bookings: lazyPage(() => import('@/pages/bookings/owner/OwnerBookingsPage')),
  spaces: lazyPage(() => import('@/pages/spaces/owner/MySpacesPage')),
  'spaces/new': lazyPage(() => import('@/pages/spaces/owner/SpaceFormPage')),
  offers: lazyPage(() => import('@/pages/spaces/owner/OffersPage')),
  earnings: lazyPage(() => import('@/pages/spaces/owner/MyEarningsPage')),
  'spaces/:id': lazyPage(() => import('@/pages/spaces/owner/SpaceFormPage')),
  classes: lazyPage(() => import('./ClubReportPages').then((m) => ({ default: m.ClubClassesPage }))),
  programs: lazyPage(() => import('./ClubReportPages').then((m) => ({ default: m.ClubProgramsPage }))),
  attendance: lazyPage(() => import('./ClubReportPages').then((m) => ({ default: m.ClubAttendancePage }))),
  progress: lazyPage(() => import('./ClubReportPages').then((m) => ({ default: m.ClubProgressPage }))),
  finance: lazyPage(() => import('./ClubReportPages').then((m) => ({ default: m.ClubFinancePage }))),
  registrations: lazyPage(() => import('./ClubReportPages').then((m) => ({ default: m.ClubRegistrationsPage }))),
  announcements: lazyPage(() => import('./ClubReportPages').then((m) => ({ default: m.ClubAnnouncementsPage }))),
  competitions: lazyPage(() => import('@/pages/competitions/manage/ManageListPage')),
  'competitions/new': lazyPage(() => import('@/pages/competitions/manage/CompetitionFormPage')),
  'competitions/:id': lazyPage(() => import('@/pages/competitions/manage/ManageDetailPage')),
  'competitions/:id/edit': lazyPage(() => import('@/pages/competitions/manage/CompetitionFormPage')),
};
