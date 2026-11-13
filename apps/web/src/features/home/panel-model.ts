import { z } from 'zod';

/** role (API/auth) -> panel route segment and the API path of its home. */
export const ROLE_ROUTES: Record<string, { segment: string; api: string }> = {
  student: { segment: 'student', api: '/api/panel/student/home' },
  trainer: { segment: 'trainer', api: '/api/panel/trainer/home' },
  club_manager: { segment: 'club', api: '/api/panel/club/home' },
  organization: { segment: 'org', api: '/api/panel/org/home' },
  referee: { segment: 'referee', api: '/api/panel/referee/home' },
};
export const SEGMENT_ROLE: Record<string, string> = Object.fromEntries(Object.entries(ROLE_ROUTES).map(([r, v]) => [v.segment, r]));

export const ProfileSummarySchema = z.object({
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  status: z.string(),
  memberSince: z.string(),
});
export const PanelHomeSchema = z.object({
  role: z.string(),
  profileSummary: ProfileSummarySchema,
  sections: z.array(z.object({ key: z.string(), label: z.string() })),
});
export const DashboardSchema = z.object({ role: z.string(), profileSummary: ProfileSummarySchema, limited: z.boolean() });

/** Expected review time per role (docs/v1.1/10 section 5-3). */
export const REVIEW_SLA: Record<string, string> = {
  student: 'فوری',
  trainer: '۳ روز کاری',
  referee: '۳ روز کاری',
  club_manager: '۵ روز کاری',
  organization: '۵ روز کاری',
};
