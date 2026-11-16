import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeAuth, me, mockFetch, renderPage } from '@/test/render';
import InvitesPage from './InvitesPage';

afterEach(() => vi.unstubAllGlobals());

const auth = fakeAuth({ user: me({ roles: [{ role: 'coach', status: 'approved' }] }) });

describe('InvitesPage', () => {
  it('accepts one invitation and declines another', async () => {
    let list = [
      { clubId: 'k1', name: 'باشگاه آرین', provinceName: 'فارس', cityName: 'شیراز', disciplines: [{ id: 'taekwondo', name: 'تکواندو' }] },
      { clubId: 'k2', name: 'باشگاه نور', disciplines: [] },
    ];
    const fetch = mockFetch({
      'GET /coach/club-invites': () => list,
      'POST /coach/club-invites/k1/accept': () => {
        const c = list[0];
        list = list.filter((x) => x.clubId !== 'k1');
        return c;
      },
      'POST /coach/club-invites/k2/decline': () => {
        list = list.filter((x) => x.clubId !== 'k2');
        return undefined;
      },
    });
    renderPage(<InvitesPage />, { path: '/coach/invites', auth });
    const card = await screen.findByRole('article', { name: 'باشگاه آرین' });
    expect(within(card).getByText('شیراز، فارس · تکواندو')).toBeInTheDocument();
    await userEvent.click(within(card).getByRole('button', { name: 'پذیرفتن' }));
    await waitFor(() => expect(screen.queryByRole('article', { name: 'باشگاه آرین' })).not.toBeInTheDocument());
    await userEvent.click(within(screen.getByRole('article', { name: 'باشگاه نور' })).getByRole('button', { name: 'رد دعوت' }));
    expect(await screen.findByText('دعوت در انتظاری ندارید')).toBeInTheDocument();
    expect(fetch.mock.calls.filter(([, i]) => i?.method === 'POST')).toHaveLength(2);
  });
});
