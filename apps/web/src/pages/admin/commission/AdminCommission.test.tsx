import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockFetch, renderPage } from '@/test/render';
import AdminCommissionPage from './AdminCommissionPage';

const settings = { percent: 10, basis: 'final_price', overrides: [{ scope: 'space', targetId: 's1', targetName: 'سالن تاتامی A', percent: 7, updatedAt: '2026-11-20T10:00:00.000Z' }] };

afterEach(() => vi.unstubAllGlobals());

describe('AdminCommissionPage', () => {
  it('shows overrides, totals and history; saves a new percent', async () => {
    const fetch = mockFetch({
      'GET /admin/commission': () => settings,
      'GET /admin/commission/history': () => [{ id: 'h1', actorId: 'a', action: 'settings.update', changes: { 'spaces.commissionPercent': { before: 8, after: 10 } }, createdAt: '2026-11-20T10:00:00.000Z' }],
      'GET /admin/earnings/overview': () => ({ gross: 600000, commission: 60000, commissionSettled: 30000, ownerPayouts: 270000, ownerPending: 270000, bookings: 2, voided: 0, byOwner: [{ ownerId: 'o1', ownerName: 'باشگاه آریا', bookings: 2, gross: 600000, commission: 60000, ownerAmount: 540000 }] }),
      'PATCH /admin/commission': () => ({ ...settings, percent: 12 }),
    });
    renderPage(<AdminCommissionPage />, { path: '/admin/commission' });
    expect(await screen.findByText('سالن تاتامی A')).toBeInTheDocument();
    expect(await screen.findByText('باشگاه آریا')).toBeInTheDocument();
    expect(await screen.findByText(/کارمزد پلتفرم: ۸ ← ۱۰/)).toBeInTheDocument();
    const input = screen.getByLabelText('کارمزد پیش‌فرض (٪)');
    await userEvent.clear(input);
    await userEvent.type(input, '12');
    await userEvent.click(screen.getByRole('button', { name: 'ذخیره کارمزد' }));
    await waitFor(() => {
      const call = fetch.mock.calls.find(([u, i]) => String(u).endsWith('/admin/commission') && (i as RequestInit).method === 'PATCH')!;
      expect(JSON.parse((call[1] as RequestInit).body as string)).toEqual({ percent: 12 });
    });
  });

  it('adds an override', async () => {
    const fetch = mockFetch({
      'GET /admin/commission': () => ({ ...settings, overrides: [] }),
      'GET /admin/commission/history': () => [],
      'GET /admin/earnings/overview': () => ({ gross: 0, commission: 0, commissionSettled: 0, ownerPayouts: 0, ownerPending: 0, bookings: 0, voided: 0, byOwner: [] }),
      'PUT /admin/commission/overrides/space/s9': () => settings,
    });
    renderPage(<AdminCommissionPage />, { path: '/admin/commission' });
    await screen.findByText('استثنایی ثبت نشده است.');
    await userEvent.type(screen.getByLabelText('شناسه'), 's9');
    await userEvent.type(screen.getByLabelText('درصد استثنا'), '5');
    await userEvent.click(screen.getByRole('button', { name: 'افزودن استثنا' }));
    await waitFor(() => expect(fetch.mock.calls.some(([u, i]) => String(u).endsWith('/overrides/space/s9') && (i as RequestInit).method === 'PUT')).toBe(true));
  });
});
