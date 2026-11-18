import { render } from '@testing-library/react';
import { MonthBars } from './charts';

describe('MonthBars axis labels', () => {
  it('a 30-point series shows at most seven full tick labels', () => {
    const data = Array.from({ length: 30 }, (_, i) => ({ key: `k${i}`, label: `روز ${i + 1}`, value: i }));
    const { container } = render(<MonthBars data={data} format={String} />);
    const ticks = [...container.querySelectorAll('ul[aria-hidden="true"] li')].map((li) => li.textContent).filter(Boolean);
    expect(ticks.length).toBeGreaterThan(0);
    expect(ticks.length).toBeLessThanOrEqual(7);
  });
  it('a short series labels every bar', () => {
    const data = Array.from({ length: 6 }, (_, i) => ({ key: `k${i}`, label: `m${i}`, value: i }));
    const { container } = render(<MonthBars data={data} format={String} />);
    expect([...container.querySelectorAll('ul[aria-hidden="true"] li')].map((li) => li.textContent)).toEqual(data.map((d) => d.label));
  });
});
