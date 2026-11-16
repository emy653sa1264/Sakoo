import { screen } from '@testing-library/react';
import { fakeAuth, me, renderPage } from '@/test/render';
import { PublicLayout } from './PublicLayout';

describe('PublicLayout header', () => {
  it('signed-out visitors get «ثبت‌نام» on phones and desktop', () => {
    renderPage(<PublicLayout><p>محتوا</p></PublicLayout>, { auth: fakeAuth({ status: 'anonymous', user: null }) });
    expect(screen.getAllByRole('link', { name: 'ثبت‌نام' }).every((a) => a.getAttribute('href') === '/register')).toBe(true);
    expect(screen.getAllByRole('link', { name: 'ثبت‌نام' }).length).toBeGreaterThanOrEqual(2);
  });

  it('signed-in users see their dashboard link instead of «ثبت‌نام», on phones too', () => {
    const user = me({ roles: [{ role: 'coach', status: 'approved' }], activeRole: 'coach' });
    renderPage(<PublicLayout><p>محتوا</p></PublicLayout>, { auth: fakeAuth({ user }) });
    expect(screen.queryByRole('link', { name: 'ثبت‌نام' })).not.toBeInTheDocument();
    const panels = screen.getAllByRole('link', { name: 'پنل من' });
    expect(panels).toHaveLength(2); // desktop actions + phone header
    panels.forEach((a) => expect(a).toHaveAttribute('href', '/coach'));
  });
});
