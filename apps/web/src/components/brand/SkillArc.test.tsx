import { render, screen } from '@testing-library/react';
import { SkillArc } from './SkillArc';

describe('SkillArc', () => {
  it.each([
    [-10, 0],
    [150, 100],
    [Number.NaN, 0],
    [68, 68],
  ])('clamps %s to %s', (value, expected) => {
    render(<SkillArc value={value} size={160} label="کمان پیشرفت" />);
    const meter = screen.getByRole('meter', { name: 'کمان پیشرفت' });
    expect(meter).toHaveAttribute('aria-valuenow', String(expected));
    expect(meter).toHaveAttribute('aria-valuemin', '0');
    expect(meter).toHaveAttribute('aria-valuemax', '100');
    // never emits NaN into the SVG
    expect(meter.outerHTML).not.toMatch(/NaN|Infinity/);
  });

  it('shows the persian percentage', () => {
    render(<SkillArc value={68} size={160} />);
    expect(screen.getByText('۶۸٪')).toBeInTheDocument();
  });
});
