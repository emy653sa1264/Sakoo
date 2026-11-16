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

  it('bar variant shows «قدم ۲ از ۴ · اطلاعات»', () => {
    render(<Stepper steps={steps} current={1} variant="bar" />);
    expect(screen.getByText('قدم ۲ از ۴ · اطلاعات')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')[1]).toHaveAttribute('aria-current', 'step');
  });
});
