import { render, screen } from '@testing-library/react';
import { App } from './App';

describe('App', () => {
  it('renders the design system page at /design in RTL', async () => {
    window.history.pushState({}, '', '/design');
    render(<App />);
    expect(await screen.findByRole('heading', { level: 1, name: 'سِکو؛ جایی که پیشرفت دیده می‌شود' })).toBeInTheDocument();
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.lang).toBe('fa');
  });
});
