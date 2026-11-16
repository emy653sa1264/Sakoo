import { render, screen } from '@testing-library/react';
import { App } from './App';

describe('App', () => {
  it('renders the design system page at /design in RTL', async () => {
    window.history.pushState({}, '', '/design');
    render(<App />);
    // /design is a lazy route; a cold vitest transform can exceed the 1 s findBy default.
    expect(
      await screen.findByRole('heading', { level: 1, name: 'سِکو؛ جایی که پیشرفت دیده می‌شود' }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.lang).toBe('fa');
  });
});
