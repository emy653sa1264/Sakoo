import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Forbidden, toJalali } from '@sakko/web-common';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { DataTable, type Column } from '@/components/data-table';
import { ApiError } from '@/api/errors';
import { DOC_STATUSES, type DocQueueItem, type DocStatus } from '@/api/schemas';
import { CONTROL, CheckboxGroup } from '@/features/users/filters';
import { DOC_STATUS_LABELS, DOC_TYPE_LABELS, roleLabel } from '@/features/users/model';
import { useProvinces, useSports } from '@/features/users/useUsers';
import {
  DEFAULT_FILTERS,
  DOC_ROLES,
  DOC_STATUS_VARIANT,
  PAGE_SIZE,
  buildSearchBody,
  filtersFromParams,
  filtersToParams,
  type DocFilters,
} from './model';
import { useDocumentsSearch } from './useDocuments';

/** Only safe columns: no filename, no national ID. */
const COLUMNS: readonly Column<DocQueueItem>[] = [
  {
    key: 'type',
    header: 'نوع مدرک',
    cell: (d) => (
      <Link
        to={`/documents/${encodeURIComponent(d.userId)}/${encodeURIComponent(d.id)}`}
        className="font-medium text-primary underline focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        {DOC_TYPE_LABELS[d.type] ?? d.type}
      </Link>
    ),
  },
  { key: 'user', header: 'کاربر', cell: (d) => d.userFullName },
  { key: 'role', header: 'نقش', cell: (d) => roleLabel(d.role) },
  { key: 'province', header: 'استان', cell: (d) => d.province },
  { key: 'sport', header: 'رشته', cell: (d) => d.sport },
  { key: 'status', header: 'وضعیت', cell: (d) => <Badge variant={DOC_STATUS_VARIANT[d.status]}>{DOC_STATUS_LABELS[d.status]}</Badge> },
  { key: 'uploaded', header: 'تاریخ بارگذاری', cell: (d) => <bdi dir="ltr">{toJalali(new Date(d.uploadedAt))}</bdi> },
];

export default function DocumentsQueuePage() {
  const [sp, setSp] = useSearchParams();
  const filters = useMemo(() => filtersFromParams(sp), [sp]);
  const setFilters = (next: DocFilters) => setSp(filtersToParams(next));
  const change = (patch: Partial<DocFilters>) => setFilters({ ...filters, page: 1, ...patch });

  const provinces = useProvinces();
  const sports = useSports();
  const body = useMemo(() => buildSearchBody(filters), [filters]);
  const query = useDocumentsSearch(body);

  if (query.error instanceof ApiError && query.error.status === 403) return <Forbidden />;

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-xl font-bold">مدارک</h2>
      <Card>
        <CardContent className="pt-6">
          <form role="search" aria-label="فیلتر مدارک" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" onSubmit={(e) => e.preventDefault()}>
            <div className="flex flex-col gap-1">
              <Label htmlFor="d-status">وضعیت</Label>
              <select
                id="d-status"
                className={CONTROL}
                value={filters.status ?? 'all'}
                onChange={(e) => change({ status: e.target.value === 'all' ? undefined : (e.target.value as DocStatus) })}
              >
                <option value="all">همه</option>
                {DOC_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {DOC_STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="d-role">نقش</Label>
              <select id="d-role" className={CONTROL} value={filters.role ?? ''} onChange={(e) => change({ role: e.target.value || undefined })}>
                <option value="">همه</option>
                {DOC_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {roleLabel(r)}
                  </option>
                ))}
              </select>
            </div>
            <CheckboxGroup legend="استان" options={provinces.data ?? []} selected={filters.provinceIds} onChange={(ids) => change({ provinceIds: ids })} />
            <CheckboxGroup legend="رشته" options={sports.data ?? []} selected={filters.sportIds} onChange={(ids) => change({ sportIds: ids })} />
          </form>
          {provinces.isError || sports.isError ? (
            <p className="mt-2 text-xs text-danger-soft-foreground">بارگذاری برخی فهرست‌های فیلتر ناموفق بود.</p>
          ) : null}
        </CardContent>
      </Card>
      <DataTable
        columns={COLUMNS}
        rows={query.data?.items ?? []}
        rowKey={(d) => d.id}
        loading={query.isPending}
        error={query.isError}
        onRetry={() => void query.refetch()}
        empty={{
          title: 'مدرکی برای بررسی یافت نشد',
          description: 'با این فیلترها هیچ مدرکی وجود ندارد.',
          actionLabel: 'نمایش صف بررسی',
          onAction: () => setFilters(DEFAULT_FILTERS),
        }}
        page={filters.page}
        pageSize={query.data?.pageSize ?? PAGE_SIZE}
        total={query.data?.total ?? 0}
        onPageChange={(page) => setFilters({ ...filters, page })}
      />
    </div>
  );
}
