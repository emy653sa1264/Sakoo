import type { ComponentType } from 'react';
import type { RouteObject } from 'react-router';
import { FullPageLoader, RequireAuth } from './guards';

const page = (path: string, load: () => Promise<{ default: ComponentType }>): RouteObject => ({
  path,
  lazy: async () => ({ Component: (await load()).default }),
  HydrateFallback: FullPageLoader,
});

/** Competitions, courses, game and challenges, mounted inside MemberShell. Static segments (`my`, `cards`, `verify`) outrank `:id`. */
export const memberRoutes: RouteObject[] = [
  page('/competitions', () => import('@/pages/competitions/CompetitionsPage')),
  page('/competitions/verify/:code', () => import('@/pages/competitions/VerifyCardPage')),
  page('/competitions/:id', () => import('@/pages/competitions/CompetitionDetailPage')),
  {
    element: <RequireAuth />,
    children: [
      page('/courses', () => import('@/pages/courses/CoursesPage')),
      page('/courses/:id', () => import('@/pages/courses/CourseDetailPage')),
      page('/game', () => import('@/pages/game/GamePage')),
      page('/challenges', () => import('@/pages/challenges/ChallengesPage')),
      page('/competitions/my', () => import('@/pages/competitions/MyRegistrationsPage')),
      page('/competitions/refereeing', () => import('@/pages/competitions/RefereePage')),
      page('/competitions/cards', () => import('@/pages/competitions/CardsPage')),
      page('/competitions/:id/register', () => import('@/pages/competitions/RegisterPage')),
    ],
  },
];
