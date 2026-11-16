import { describe, expect, it } from 'vitest';
import { resolveNotificationLink } from './links';

describe('resolveNotificationLink', () => {
  it('maps the API role-neutral links onto web routes', () => {
    expect(resolveNotificationLink('/clubs/judo-180', '/student')).toBe('/professional-clubs/judo-180');
    expect(resolveNotificationLink('/wallet', '/parent')).toBe('/parent/wallet');
    expect(resolveNotificationLink('/wallet', '/club')).toBe('/club/wallet');
    expect(resolveNotificationLink('/coach/club-invites', '/coach')).toBe('/coach/invites');
    expect(resolveNotificationLink('/admin/clubs?membership=abc123', '/admin')).toBe('/admin/clubs/abc123');
  });

  it('keeps links that already exist as web routes', () => {
    expect(resolveNotificationLink('/certificates/SEKO-1', '/student')).toBe('/certificates/SEKO-1');
    expect(resolveNotificationLink('/shop/orders/o1', '/student')).toBe('/shop/orders/o1');
    expect(resolveNotificationLink('/student/progress', '/student')).toBe('/student/progress');
    expect(resolveNotificationLink('/register/status', '/coach')).toBe('/register/status');
  });

  it('sends the student program notification to the training page', () => {
    expect(resolveNotificationLink('/student/program', '/student')).toBe('/student/training');
  });

  it('maps student links fanned out to parents onto the parent area for that child', () => {
    const data = { studentId: 's1' };
    expect(resolveNotificationLink('/student/progress', '/parent', data)).toBe('/parent/progress?child=s1');
    expect(resolveNotificationLink('/student/attendance', '/parent', data)).toBe('/parent/attendance?child=s1');
    expect(resolveNotificationLink('/student/badges', '/parent', data)).toBe('/parent?child=s1');
    expect(resolveNotificationLink('/student/badges', '/parent')).toBe('/parent');
  });

  it('sends tuition reminders to the payments page of the role (parents: that child)', () => {
    expect(resolveNotificationLink('/payments', '/student', { studentId: 's1' })).toBe('/student/payments');
    expect(resolveNotificationLink('/payments', '/parent', { studentId: 's1' })).toBe('/parent/payments?child=s1');
    expect(resolveNotificationLink('/payments', '/parent')).toBe('/parent/payments');
  });

  it('opens the coach finance page for tuition notifications', () => {
    expect(resolveNotificationLink('/coach/finance', '/coach')).toBe('/coach/finance');
  });

  it('refuses external or empty links', () => {
    expect(resolveNotificationLink(undefined, '/coach')).toBeNull();
    expect(resolveNotificationLink('//evil.example', '/coach')).toBeNull();
    expect(resolveNotificationLink('https://evil.example', '/coach')).toBeNull();
  });
});
