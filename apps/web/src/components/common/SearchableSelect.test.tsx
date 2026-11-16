import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { SearchableSelect } from './SearchableSelect';

const options = [
  { value: '1', label: 'تهران' },
  { value: '2', label: 'شیراز' },
  { value: '3', label: 'اصفهان' },
];

function Harness({ onChange }: { onChange: (v: string) => void }) {
  const [v, setV] = useState<string | undefined>();
  return (
    <SearchableSelect
      options={options}
      value={v}
      onChange={(nv) => {
        setV(nv);
        onChange(nv);
      }}
      placeholder="انتخاب شهر"
      searchPlaceholder="جستجوی شهر…"
    />
  );
}

describe('SearchableSelect', () => {
  it('filters «شیر» to «شیراز» and selects it', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await user.click(screen.getByRole('combobox', { name: 'انتخاب شهر' }));
    await user.type(screen.getByPlaceholderText('جستجوی شهر…'), 'شیر');
    const opts = screen.getAllByRole('option');
    expect(opts.map((o) => o.textContent)).toEqual(['شیراز']);
    await user.click(opts[0]);
    expect(onChange).toHaveBeenCalledWith('2');
    expect(screen.getByRole('combobox')).toHaveTextContent('شیراز');
  });
});
