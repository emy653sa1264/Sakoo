import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeAuth, me, renderPage } from '@/test/render';
import { RoleSwitcher } from './RoleSwitcher';

describe('RoleSwitcher', () => {
  it('lists approved roles, roles under review and «افزودن نقش», and switches instantly', async () => {
    const u = userEvent.setup();
    const user = me({
      roles: [
        { role: 'coach', status: 'approved' },
        { role: 'parent', status: 'approved' },
        { role: 'student', status: 'pending' },
      ],
      activeRole: 'coach',
    });
    const setActiveRole = vi.fn(async () => ({ ...user, activeRole: 'parent' as const }));
    renderPage(<RoleSwitcher role="coach" />, { path: '/coach', auth: fakeAuth({ user, setActiveRole }) });

    await u.click(screen.getByRole('button', { name: 'نقش فعلی: مربی — تغییر نقش' }));
    expect(screen.getByRole('menuitem', { name: 'مربی' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /هنرجو.*در حال بررسی/ })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'افزودن نقش' })).toBeInTheDocument();

    await u.click(screen.getByRole('menuitem', { name: 'والدین' }));
    expect(setActiveRole).toHaveBeenCalledWith('parent');
    expect(await screen.findByTestId('where')).toHaveTextContent('/parent');
  });

  it('«افزودن نقش» opens registration', async () => {
    const u = userEvent.setup();
    renderPage(<RoleSwitcher role="coach" />, { path: '/coach', auth: fakeAuth({ user: me({ roles: [{ role: 'coach', status: 'approved' }] }) }) });
    await u.click(screen.getByRole('button', { name: /تغییر نقش/ }));
    await u.click(screen.getByRole('menuitem', { name: 'افزودن نقش' }));
    expect(await screen.findByTestId('where')).toHaveTextContent('/register');
  });
});
