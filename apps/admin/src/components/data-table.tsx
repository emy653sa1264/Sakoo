import type { ReactNode } from 'react';
import { EmptyState, ErrorState, toPersianDigits } from '@sakko/web-common';
import { Button } from '@/components/ui/button';

export interface Column<T> {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
}

export interface DataTableProps<T> {
  columns: readonly Column<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  loading?: boolean;
  /** Set when the data call failed; shows ErrorState with a retry. */
  error?: boolean;
  onRetry?: () => void;
  /** Shown instead of an (empty) table when rows=[]: text plus ONE action. */
  empty: { title: string; description?: string; actionLabel: string; onAction: () => void };
  page: number; // 1-based
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
}

const SKELETON_ROWS = 5;

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading,
  error,
  onRetry,
  empty,
  page,
  pageSize,
  total,
  onPageChange,
}: DataTableProps<T>) {
  if (error) return <ErrorState onRetry={onRetry} />;
  if (!loading && rows.length === 0) return <EmptyState {...empty} />;

  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="flex flex-col gap-3">
      {/* scroll box keeps wide tables usable on narrow screens */}
      <div className="overflow-x-auto rounded-lg border border-border bg-surface">
        <table className="w-full text-start text-sm" aria-busy={loading || undefined}>
          <thead className="bg-muted">
            <tr>
              {columns.map((c) => (
                <th key={c.key} scope="col" className="px-4 py-2 text-start font-medium">
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading
              ? Array.from({ length: SKELETON_ROWS }, (_, i) => (
                  <tr key={i} data-testid="skeleton-row" className="border-t border-border">
                    {columns.map((c) => (
                      <td key={c.key} className="px-4 py-3">
                        <div className="h-4 w-3/4 animate-pulse rounded-sm bg-muted" />
                      </td>
                    ))}
                  </tr>
                ))
              : rows.map((r) => (
                  <tr key={rowKey(r)} className="border-t border-border">
                    {columns.map((c) => (
                      <td key={c.key} className="px-4 py-2 text-start">
                        {c.cell(r)}
                      </td>
                    ))}
                  </tr>
                ))}
          </tbody>
        </table>
      </div>
      <nav aria-label="صفحه‌بندی" className="flex items-center justify-between gap-2 text-sm">
        <span>
          صفحهٔ {toPersianDigits(String(page))} از {toPersianDigits(String(pages))}
        </span>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" disabled={page <= 1 || loading} onClick={() => onPageChange(page - 1)}>
            قبلی
          </Button>
          <Button variant="outline" size="sm" disabled={page >= pages || loading} onClick={() => onPageChange(page + 1)}>
            بعدی
          </Button>
        </div>
      </nav>
    </div>
  );
}
