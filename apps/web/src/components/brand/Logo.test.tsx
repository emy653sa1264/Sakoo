import { render, screen } from '@testing-library/react';
import { Logo } from './Logo';

describe('Logo', () => {
  it('renders the wordmark with an accessible name', () => {
    render(<Logo />);
    expect(screen.getByRole('img', { name: 'سِکو' })).toBeInTheDocument();
    expect(screen.getByText('سِکو')).toBeInTheDocument();
  });
  it('puts the arc mark at the start, before the wordmark (boards 01/02/03/06)', () => {
    render(<Logo />);
    const root = screen.getByRole('img', { name: 'سِکو' });
    expect(root.firstElementChild?.tagName.toLowerCase()).toBe('svg');
  });
  it('mark-only hides the wordmark', () => {
    render(<Logo markOnly />);
    expect(screen.queryByText('سِکو')).not.toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'سِکو' })).toBeInTheDocument();
  });
});
