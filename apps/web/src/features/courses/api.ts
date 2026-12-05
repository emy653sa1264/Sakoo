import type { CoachAnalyticsDto, CourseDto, CourseInput, CourseStatus } from '@seko/shared';
import { ApiError, api, buildUrl, getAccessToken, refreshSession } from '@/lib/api';

export const courseKeys = {
  all: ['courses'] as const,
  list: ['courses', 'list'] as const,
  one: (id: string) => ['courses', 'one', id] as const,
  managed: (admin: boolean) => ['courses', 'managed', admin] as const,
  analytics: (months: number) => ['coach-analytics', months] as const,
};

export const fetchCourses = () => api<{ items: CourseDto[] }>('/courses');
export const fetchCourse = (id: string) => api<CourseDto>(`/courses/${id}`);
export const buyCourse = (id: string, payWith: 'wallet' | 'gateway') => api<{ course: CourseDto; redirectUrl?: string }>(`/courses/${id}/buy`, { method: 'POST', body: { payWith } });
export const finishLesson = (id: string, lessonId: string) => api<CourseDto>(`/courses/${id}/lessons/${lessonId}/done`, { method: 'POST' });

const base = (admin: boolean) => (admin ? '/admin/courses' : '/coach/courses');
export const fetchManagedCourses = (admin: boolean) => api<{ items: CourseDto[] }>(base(admin));
export const saveCourse = (admin: boolean, id: string | undefined, body: CourseInput) =>
  api<CourseDto>(id ? `${base(admin)}/${id}` : base(admin), { method: id ? 'PUT' : 'POST', body });
export const reviewCourse = (id: string, status: Exclude<CourseStatus, 'pending'>, reason = '') => api<CourseDto>(`/admin/courses/${id}`, { method: 'PATCH', body: { status, reason } });

/** Lesson videos are private: fetched with the bearer token. */
export async function fetchLessonVideo(courseId: string, lessonId: string): Promise<Blob> {
  const get = () => fetch(buildUrl(`/courses/${courseId}/lessons/${lessonId}/video`), { headers: { Authorization: `Bearer ${getAccessToken()}` } });
  let res = await get();
  if (res.status === 401 && (await refreshSession())) res = await get();
  if (!res.ok) throw new ApiError(res.status, `HTTP_${res.status}`, 'دریافت ویدئو ممکن نشد.');
  return res.blob();
}

export const fetchCoachAnalytics = (months: number) => api<CoachAnalyticsDto>('/coach/analytics', { query: { months } });
