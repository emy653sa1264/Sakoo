import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const getHealth = vi.hoisted(() => vi.fn());
vi.mock('@sakko/contract', () => ({
  createClient: () => ({ health: { getHealth } }),
}));

import App from './App';

beforeEach(() => {
  getHealth.mockReset();
  document.documentElement.lang = 'fa';
  document.documentElement.dir = 'rtl';
});

describe('App', () => {
  it('is rtl/fa', () => {
    getHealth.mockReturnValue(new Promise(() => {}));
    render(<App />);
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.lang).toBe('fa');
  });

  it('shows loading first', () => {
    getHealth.mockReturnValue(new Promise(() => {}));
    render(<App />);
    expect(screen.getByRole('status')).toHaveTextContent('در حال بررسی');
  });

  it('shows ok', async () => {
    getHealth.mockResolvedValue({ status: 'ok', mongo: true, redis: true });
    render(<App />);
    expect(await screen.findByText('سالم')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveAttribute('data-state', 'ok');
  });

  it('shows degraded', async () => {
    getHealth.mockResolvedValue({ status: 'degraded', mongo: false, redis: true });
    render(<App />);
    expect(await screen.findByText('ناقص')).toBeInTheDocument();
  });

  it('shows visible error when request rejects', async () => {
    getHealth.mockRejectedValue(new Error('network'));
    render(<App />);
    expect(await screen.findByText('خطا در ارتباط با سرور')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveAttribute('data-state', 'error');
  });
});
