import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { MoneyInput } from './MoneyInput';
import { formatShebaInput, groupDigits, parseToman } from './money';

describe('parseToman', () => {
  it.each([
    ['۵۰۰٬۰۰۰', 500000],
    ['500,000', 500000],
    ['٥٠٠٠٠', 50000],
    [' ۱ ۲۰۰ ', 1200],
    ['۱۲٫۵', null],
    ['', null],
    ['abc', null],
    ['-500', null],
  ])('%s → %s', (input, out) => {
    expect(parseToman(input)).toBe(out);
  });
});

it('groups digits with the Persian separator', () => {
  expect(groupDigits(1250000)).toBe('۱٬۲۵۰٬۰۰۰');
  expect(groupDigits(0)).toBe('۰');
});

it('formats a Sheba number for display', () => {
  expect(formatShebaInput('ir ۰۶۲۹ ۶۰۰۰-۰۰۰۰')).toBe('IR062960000000');
});

function Harness({ onValue }: { onValue: (v: number | null) => void }) {
  const [v, setV] = useState<number | null>(null);
  return (
    <>
      <label htmlFor="m">مبلغ</label>
      <MoneyInput
        id="m"
        value={v}
        onChange={(n) => {
          setV(n);
          onValue(n);
        }}
      />
    </>
  );
}

describe('MoneyInput', () => {
  it('accepts Persian digits and shows a grouped Toman value', async () => {
    const onValue = vi.fn();
    render(<Harness onValue={onValue} />);
    const input = screen.getByLabelText('مبلغ');
    await userEvent.type(input, '۲۵۰۰۰۰');
    expect(onValue).toHaveBeenLastCalledWith(250000);
    expect(input).toHaveValue('۲۵۰٬۰۰۰');
    expect(screen.getByText('تومان')).toBeInTheDocument();
  });

  it('accepts Latin digits and clears to null', async () => {
    const onValue = vi.fn();
    render(<Harness onValue={onValue} />);
    const input = screen.getByLabelText('مبلغ');
    await userEvent.type(input, '7000');
    expect(onValue).toHaveBeenLastCalledWith(7000);
    expect(input).toHaveValue('۷٬۰۰۰');
    await userEvent.clear(input);
    expect(onValue).toHaveBeenLastCalledWith(null);
  });
});
