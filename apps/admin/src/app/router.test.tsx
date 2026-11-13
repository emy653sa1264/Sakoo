import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HEALTH, meAs, renderApp, stubApi, userOf } from '@/test-utils';
import { ADMIN_ROLES, navFor } from './nav';

afterEach(() => vi.unstubAllGlobals());

const labels = (role: string) => navFor(role).map((i) => i.label);

describe('role-filtered navigation', () => {
  it('super_admin sees everything; users_admin users+documents+settings; others only dashboard', () => {
    expect(labels('super_admin')).toEqual(['داشبورد', 'کاربران', 'مدارک', 'رشته‌های ورزشی', 'تنظیمات']);
    expect(labels('users_admin')).toEqual(['داشبورد', 'کاربران', 'مدارک', 'رشته‌های ورزشی', 'تنظیمات']);
    for (const r of ADMIN_ROLES.filter((r) => r !== 'super_admin' && r !== 'users_admin')) expect(labels(r)).toEqual(['داشبورد']);
    expect(labels('student')).toEqual([]);
  });

  it('support sees Forbidden on /settings and only the dashboard link', async () => {
    stubApi({ ...HEALTH, ...meAs(userOf('support')) });
    renderApp('/settings');
    expect(await screen.findByText('دسترسی ندارید')).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'منوی اصلی' });
    expect(within(nav).getAllByRole('link')).toHaveLength(1);
  });

  it('super_admin reaches every section; dashboard shows real name and role', async () => {
    stubApi({ ...HEALTH, ...meAs(userOf('super_admin')) });
    renderApp('/');
    expect(await screen.findByText(/علی رضایی/)).toBeInTheDocument();
    expect(screen.getByText(/مدیر کل/)).toBeInTheDocument();
    for (const [path, title] of [
      ['/users', 'کاربران'],
      ['/documents', 'مدارک'],
      ['/sports', 'رشته‌های ورزشی'],
      ['/settings', 'تنظیمات'],
    ]) {
      const { unmount } = renderApp(path);
      expect(await screen.findByRole('heading', { name: title })).toBeInTheDocument();
      unmount();
    }
  });
});

describe('nameless staff', () => {
  it('parses /me without names and the dashboard greets with the role label', async () => {
    stubApi({ ...HEALTH, ...meAs({ id: 's1', role: 'support', status: 'approved' }) });
    renderApp('/');
    expect(await screen.findByText(/خوش آمدید، پشتیبانی/)).toBeInTheDocument();
    expect(screen.queryByText(/undefined/)).not.toBeInTheDocument();
  });
});

describe('layout', () => {
  it('Jalali date is isolated in <bdi dir="ltr"> and the health badge reports status', async () => {
    stubApi({ ...HEALTH, ...meAs(userOf('super_admin')) });
    const { container } = renderApp('/');
    expect(await screen.findByText('سالم')).toBeInTheDocument();
    expect(container.querySelector('bdi[dir="ltr"]')).not.toBeNull();
  });
});
