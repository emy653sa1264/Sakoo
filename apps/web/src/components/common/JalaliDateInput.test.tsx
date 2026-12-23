import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { JalaliDateInput, JalaliDateTimeInput } from './JalaliDateInput';

function Host({ start = '', spy }: { start?: string; spy: (v: string) => void }) {
  const [v, setV] = useState(start);
  return (
    <>
      <JalaliDateInput aria-label="تاریخ" value={v} years={[-100, 0]} onChange={(x) => { setV(x); spy(x); }} />
      <button onClick={() => setV('')}>پاک</button>
    </>
  );
}

describe('JalaliDateInput', () => {
  it('reads a typed Persian date in any digits and ignores an impossible one', async () => {
    const spy = vi.fn();
    render(<Host spy={spy} />);
    const input = screen.getByLabelText('تاریخ');
    await userEvent.type(input, '1392/4/7');
    expect(spy).toHaveBeenLastCalledWith('2013-06-28');
    fireEvent.blur(input);
    expect(input).toHaveValue('۱۳۹۲/۰۴/۰۷');
    fireEvent.change(input, { target: { value: '۱۳۹۲/۱۳/۰۱' } });
    expect(spy).toHaveBeenLastCalledWith('');
    // What was typed stays, so it can be corrected.
    expect(input).toHaveValue('۱۳۹۲/۱۳/۰۱');
  });

  it('shows a loaded value and follows a reset', async () => {
    render(<Host start="2013-06-28" spy={vi.fn()} />);
    expect(screen.getByLabelText('تاریخ')).toHaveValue('۱۳۹۲/۰۴/۰۷');
    await userEvent.click(screen.getByText('پاک'));
    expect(screen.getByLabelText('تاریخ')).toHaveValue('');
  });

  it('picks a day of any year from the calendar', async () => {
    const spy = vi.fn();
    render(<Host spy={spy} />);
    await userEvent.click(screen.getByRole('button', { name: 'تقویم تاریخ' }));
    await userEvent.selectOptions(await screen.findByLabelText('سال'), '1392');
    await userEvent.selectOptions(screen.getByLabelText('ماه'), '4');
    await userEvent.click(screen.getByRole('button', { name: /(^|[^۰-۹])۷ تیر/ }));
    expect(spy).toHaveBeenLastCalledWith('2013-06-28');
  });

  it('keeps day and time together', () => {
    const spy = vi.fn();
    const { rerender } = render(<JalaliDateTimeInput aria-label="مهلت" value="" defaultTime="23:59" onChange={spy} />);
    fireEvent.change(screen.getByLabelText('مهلت'), { target: { value: '1405/10/20' } });
    expect(spy).toHaveBeenLastCalledWith('2027-01-10T23:59');
    rerender(<JalaliDateTimeInput aria-label="مهلت" value="2027-01-10T23:59" onChange={spy} />);
    fireEvent.change(screen.getByLabelText('ساعت'), { target: { value: '12:00' } });
    expect(spy).toHaveBeenLastCalledWith('2027-01-10T12:00');
  });
});
