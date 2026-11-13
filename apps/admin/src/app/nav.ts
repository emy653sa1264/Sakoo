import type { ComponentType } from 'react';
import { FileCheck, LayoutDashboard, Medal, Settings, Users } from 'lucide-react';

export const ADMIN_ROLES = [
  'super_admin',
  'users_admin',
  'finance_admin',
  'shop_admin',
  'clubs_admin',
  'judging_admin',
  'content_admin',
  'support',
] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

export type SectionKey = 'dashboard' | 'users' | 'documents' | 'sports' | 'settings';

/**
 * UI-only visibility. The SERVER is the single authority on authorization (policy table); hiding a
 * menu item or showing <Forbidden/> here is a convenience, never a security control.
 */
export const ROLE_SECTIONS: Record<AdminRole, readonly SectionKey[]> = {
  super_admin: ['dashboard', 'users', 'documents', 'sports', 'settings'],
  users_admin: ['dashboard', 'users', 'documents', 'sports', 'settings'],
  finance_admin: ['dashboard'],
  shop_admin: ['dashboard'],
  clubs_admin: ['dashboard'],
  judging_admin: ['dashboard'],
  content_admin: ['dashboard'],
  support: ['dashboard'],
};

export interface NavItem {
  key: SectionKey;
  to: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { key: 'dashboard', to: '/', label: 'داشبورد', icon: LayoutDashboard },
  { key: 'users', to: '/users', label: 'کاربران', icon: Users },
  { key: 'documents', to: '/documents', label: 'مدارک', icon: FileCheck },
  { key: 'sports', to: '/sports', label: 'رشته‌های ورزشی', icon: Medal },
  { key: 'settings', to: '/settings', label: 'تنظیمات', icon: Settings },
];

export function isAdminRole(role: string): role is AdminRole {
  return (ADMIN_ROLES as readonly string[]).includes(role);
}

export function canSee(role: string, section: SectionKey): boolean {
  return isAdminRole(role) && ROLE_SECTIONS[role].includes(section);
}

export function navFor(role: string): NavItem[] {
  return NAV_ITEMS.filter((i) => canSee(role, i.key));
}
