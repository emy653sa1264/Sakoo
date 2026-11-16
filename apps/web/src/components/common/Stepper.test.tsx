import { render, screen } from '@testing-library/react';
import { Stepper } from './Stepper';

const steps = ['نقش', 'اطلاعات', 'مدارک', 'تأیید'];

describe('Stepper', () => {
  it('marks the current step with aria-current and done steps as completed', () => {
    render(<Stepper steps={steps} current={1} />);
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(4);
    expect(items[1]).toHaveAttribute('aria-current', 'step');
    expect(items[0]).not.toHaveAttribute('aria-current');
    expect(items[0]).toHaveAttribute('data-state', 'done');
    expect(items[2]).toHaveAttribute('data-state', 'upcoming');
    expect(screen.getByText('۲')).toBeInTheDocument();
  });

  it('bar variant shows «قدم ۲ از ۴ | اطلاعات»', () => {
    render(<Stepper steps={steps} current={1} variant="bar" />);
    const caption = screen.getByText((_, el) => el?.tagName === 'P' && el.textContent === 'قدم ۲ از ۴، اطلاعات');
    // The separator is a drawn bar, not a «·» that reads as a Persian zero next to the digits.
    expect(caption.textContent).not.toContain('·');
    expect(caption.querySelector('[data-separator]')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getAllByRole('listitem')[1]).toHaveAttribute('aria-current', 'step');
  });

  it('bar variant can colour completed steps primary (board 03)', () => {
    render(<Stepper steps={steps} current={2} variant="bar" doneTone="primary" />);
    const items = screen.getAllByRole('listitem');
    expect(items[0]).toHaveClass('bg-primary');
    expect(items[0]).not.toHaveClass('bg-success');
    expect(items[3]).toHaveClass('bg-line');
    expect(screen.getByText((_, el) => el?.tagName === 'P' && el.textContent === 'قدم ۳ از ۴، مدارک')).toHaveClass('text-primary');
  });
});
