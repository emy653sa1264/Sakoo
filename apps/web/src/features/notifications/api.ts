import type { NotificationType } from '@seko/shared';
import { api } from '@/lib/api';

/** Mirrors `toNotificationDto` (apps/api/src/notifications/notification.schema.ts). */
export interface NotificationDto {
  id: string;
  type: NotificationType;
  title: string;
  body?: string;
  link?: string;
  data?: Record<string, unknown>;
  read: boolean;
  createdAt: string;
}

export interface NotificationPage {
  items: NotificationDto[];
  total: number;
  unreadCount: number;
}

export const PAGE_SIZE = 20;

export const notificationKeys = {
  all: ['notifications'] as const,
  count: () => ['notifications', 'unread-count'] as const,
  list: (unread: boolean) => ['notifications', 'list', unread] as const,
};

export const fetchUnreadCount = () => api<{ count: number }>('/notifications/unread-count');
export const fetchNotifications = (unread: boolean, page: number) =>
  api<NotificationPage>('/notifications', { query: { unread: unread || undefined, page, limit: PAGE_SIZE } });
export const markRead = (id: string) => api<NotificationDto>(`/notifications/${encodeURIComponent(id)}/read`, { method: 'POST' });
export const markAllRead = () => api<{ updated: number }>('/notifications/read-all', { method: 'POST' });
