import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockFetch, renderPage } from '@/test/render';
import AdminSpacesPage from './AdminSpacesPage';

vi.setConfig({ testTimeout: 30_000 });
afterEach(() => vi.unstubAllGlobals());

const row = (over: object = {}) => ({
  id: 's1', name: 'رینگ بوکس', clubName: 'باشگاه پویا', ownerKind: 'club', ownerName: 'رضا', sportId: 'boxing', address: 'شیراز', provinceId: 'fars', cityId: 'fars-shiraz',
  imageUrls: [], equipment: [], capacity: 8, pricingType: 'hourly', basePrice: 250000, schedule: [], status: 'pending',
  createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-01T00:00:00.000Z', ...over,
});

describe('AdminSpacesPage', () => {
  it('lists pending spaces; approve calls the endpoint and removes the row', async () => {
    let pending = [row(), row({ id: 's2', name: 'سالن دوم' })];
    const approved: string[] = [];
    mockFetch({
      'GET /reference/disciplines': () => [{ id: 'boxing', name: 'بوکس' }],
      'GET /admin/spaces': () => ({ items: pending, total: pending.length, page: 1, pageSize: 20, pendingCount: pending.length }),
      'POST /admin/spaces/s1/approve': () => {
        approved.push('s1');
        pending = pending.filter((p) => p.id !== 's1');
        return row({ status: 'published' });
      },
    });
    renderPage(<AdminSpacesPage />, { path: '/admin/spaces' });
    expect(await screen.findByRole('button', { name: 'مشاهدهٔ رینگ بوکس' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'تأیید و انتشار' }));
    await waitFor(() => expect(approved).toEqual(['s1']));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'مشاهدهٔ رینگ بوکس' })).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'مشاهدهٔ سالن دوم' })).toBeInTheDocument();
  });

  it('reject needs a reason before the confirm button enables', async () => {
    let body: unknown;
    mockFetch({
      'GET /reference/disciplines': () => [],
      'GET /admin/spaces': () => ({ items: [row()], total: 1, page: 1, pageSize: 20, pendingCount: 1 }),
      'POST /admin/spaces/s1/reject': (b) => ((body = b), row({ status: 'rejected' })),
    });
    renderPage(<AdminSpacesPage />, { path: '/admin/spaces' });
    await userEvent.click(await screen.findByRole('button', { name: 'رد' }));
    const confirm = screen.getByRole('button', { name: 'تأیید رد فضا' });
    expect(confirm).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/دلیل رد/), 'تصاویر واضح نیست');
    expect(confirm).toBeEnabled();
    await userEvent.click(confirm);
    await waitFor(() => expect(body).toEqual({ reason: 'تصاویر واضح نیست' }));
  });
});
