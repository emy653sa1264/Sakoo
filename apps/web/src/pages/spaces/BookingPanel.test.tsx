import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockFetch, renderPage } from '@/test/render';
import { tehranToday } from '@/features/bookings/api';
import { BookingPanel } from './BookingPanel';

const space = { id: 's1', pricingType: 'hourly', basePrice: 300000 } as never;
const slot = (start: string, end: string, state = 'free') => ({ start, end, price: 300000, state });
const day = () => [{ date: tehranToday(), slots: [slot('14:00', '15:00', 'booked'), slot('15:00', '16:00'), slot('16:00', '17:00'), slot('17:00', '18:00', 'booked')] }];

afterEach(() => vi.unstubAllGlobals());

describe('BookingPanel', () => {
  it('shows Jalali day chips and a slot grid with booked slots disabled; picking a slot enables continue', async () => {
    mockFetch({ 'GET /spaces/s1/availability': day });
    renderPage(<BookingPanel space={space} />, { path: '/spaces/s1', pattern: '/spaces/:id' });
    expect(screen.getByRole('group', { name: 'روزهای هفته' })).toBeInTheDocument();
    const booked = await screen.findByRole('button', { name: /ساعت ۱۴:۰۰/ });
    expect(booked).toBeDisabled();
    const next = screen.getByRole('button', { name: 'ادامه و پرداخت' });
    expect(next).toBeDisabled();
    const free = screen.getByRole('button', { name: /ساعت ۱۵:۰۰/ });
    await userEvent.click(free);
    expect(free).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'ادامه و پرداخت' })).toBeEnabled();
    expect(screen.getByText(/۳۰۰٬۰۰۰ تومان/, { selector: '[data-testid="total"]' })).toBeInTheDocument();
  });

  it('offers only contiguous free hours as duration and carries the choice to checkout', async () => {
    mockFetch({ 'GET /spaces/s1/availability': day });
    renderPage(<BookingPanel space={space} />, { path: '/spaces/s1', pattern: '/spaces/:id' });
    await userEvent.click(await screen.findByRole('button', { name: /ساعت ۱۵:۰۰/ }));
    expect(screen.getByRole('radio', { name: '۲ ساعت' })).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: '۳ ساعت' })).toBeNull();
    await userEvent.click(screen.getByRole('radio', { name: '۲ ساعت' }));
    expect(screen.getByTestId('total')).toHaveTextContent('۶۰۰٬۰۰۰ تومان');
    await userEvent.click(screen.getByRole('button', { name: 'ادامه و پرداخت' }));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent(`/spaces/s1/book?date=${tehranToday()}&start=15%3A00&units=2`));
  });
});
