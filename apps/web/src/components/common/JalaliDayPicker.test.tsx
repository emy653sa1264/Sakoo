import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { JalaliDayPicker, jalaliOf, shiftDay } from './JalaliDayPicker';

const TODAY = '2026-11-17'; // سه‌شنبه ۲۶ آبان ۱۴۰۵

function Harness({ start = TODAY, max = TODAY }: { start?: string; max?: string }) {
  const [v, setV] = useState(start);
  return (
    <>
      <JalaliDayPicker value={v} onChange={setV} today={TODAY} max={max} />
      <output data-testid="value">{v}</output>
    </>
  );
}

describe('JalaliDayPicker', () => {
  it('converts to the Jalali calendar', () => {
    expect(jalaliOf(TODAY)).toEqual({ y: 1405, m: 8, d: 26 });
    expect(jalaliOf('2026-03-21')).toEqual({ y: 1405, m: 1, d: 1 }); // نوروز
    expect(shiftDay('2026-03-20', 1)).toBe('2026-03-21');
  });

  it('shows the week from شنبه to جمعه, marks today, and disables days after max', () => {
    render(<Harness />);
    const days = within(screen.getByRole('group', { name: 'روزهای هفته' })).getAllByRole('button');
    expect(days).toHaveLength(7);
    expect(days[0]).toHaveAccessibleName(/^شنبه ۲۳ آبان ۱۴۰۵/);
    expect(days[3]).toHaveAccessibleName('سه‌شنبه ۲۶ آبان ۱۴۰۵ (امروز)');
    expect(days[3]).toHaveAttribute('aria-pressed', 'true');
    expect(days[4]).toBeDisabled(); // tomorrow
    expect(screen.getByRole('button', { name: 'هفتهٔ بعد' })).toBeDisabled();
  });

  it('one tap picks a day this week; «امروز» comes back', async () => {
    const u = userEvent.setup();
    render(<Harness />);
    await u.click(screen.getByRole('button', { name: /^شنبه ۲۳ آبان/ }));
    expect(screen.getByTestId('value')).toHaveTextContent('2026-11-14');
    await u.click(screen.getByRole('button', { name: 'امروز' }));
    expect(screen.getByTestId('value')).toHaveTextContent(TODAY);
  });

  it('the month calendar reaches any earlier date in two taps', async () => {
    const u = userEvent.setup();
    render(<Harness />);
    await u.click(screen.getByRole('button', { name: /^انتخاب تاریخ/ }));
    await u.click(screen.getByRole('button', { name: 'ماه قبل' }));
    expect(screen.getByRole('grid', { name: /مهر ۱۴۰۵/ })).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: /^سه‌شنبه ۷ مهر ۱۴۰۵$/ }));
    expect(screen.getByTestId('value')).toHaveTextContent('2026-09-29');
    // The week strip follows the picked date.
    expect(screen.getByRole('button', { name: /^سه‌شنبه ۷ مهر/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('week arrows move a whole week', async () => {
    const u = userEvent.setup();
    render(<Harness />);
    await u.click(screen.getByRole('button', { name: 'هفتهٔ قبل' }));
    expect(screen.getByTestId('value')).toHaveTextContent('2026-11-10');
    await u.click(screen.getByRole('button', { name: 'هفتهٔ بعد' }));
    expect(screen.getByTestId('value')).toHaveTextContent(TODAY);
  });
});
