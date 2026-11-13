import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DataTable } from './data-table';

type Row = { id: string; name: string };
const columns = [{ key: 'name', header: 'نام', cell: (r: Row) => r.name }];
const base = { columns, rowKey: (r: Row) => r.id, page: 1, pageSize: 10, total: 0, onPageChange: () => {} };
const empty = { title: 'موردی نیست', actionLabel: 'بارگذاری دوباره', onAction: vi.fn() };

describe('DataTable', () => {
  it('rows=[] renders EmptyState with an action, never an empty table', async () => {
    const onAction = vi.fn();
    render(<DataTable {...base} rows={[]} empty={{ ...empty, onAction }} />);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByText('موردی نیست')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'بارگذاری دوباره' }));
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('loading shows skeleton rows (not the empty state)', () => {
    render(<DataTable {...base} rows={[]} loading empty={empty} />);
    expect(screen.getAllByTestId('skeleton-row')).toHaveLength(5);
    expect(screen.queryByText('موردی نیست')).not.toBeInTheDocument();
  });

  it('error shows ErrorState with retry', async () => {
    const onRetry = vi.fn();
    render(<DataTable {...base} rows={[]} error onRetry={onRetry} empty={empty} />);
    await userEvent.click(screen.getByRole('button', { name: 'تلاش دوباره' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('renders rows in a scroll box and paginates with Persian digits', async () => {
    const onPageChange = vi.fn();
    const { container } = render(
      <DataTable {...base} rows={[{ id: '1', name: 'الف' }]} total={25} page={2} onPageChange={onPageChange} empty={empty} />,
    );
    expect(screen.getByText('الف')).toBeInTheDocument();
    expect(container.querySelector('.overflow-x-auto')).not.toBeNull();
    expect(screen.getByText(/۲ از ۳/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'بعدی' }));
    expect(onPageChange).toHaveBeenCalledWith(3);
    await userEvent.click(screen.getByRole('button', { name: 'قبلی' }));
    expect(onPageChange).toHaveBeenCalledWith(1);
  });
});
