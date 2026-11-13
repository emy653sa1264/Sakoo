import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { toJalali, toPersianDigits } from '@sakko/web-common';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { DataTable, type Column } from '@/components/data-table';
import type { UserListItem } from '@/api/schemas';
import { UsersFilters } from './filters';
import {
  EMPTY_FILTERS,
  PAGE_SIZE,
  STATUS_LABELS,
  STATUS_VARIANT,
  buildSearchBody,
  filtersFromParams,
  filtersToParams,
  roleLabel,
  type UserFilters,
} from './model';
import { useCities, useProvinces, useSports, useUsersSearch } from './useUsers';

export const SEARCH_DEBOUNCE_MS = 300;

/** Latin LTR token (digits, masked ID) inside RTL text, shown with Persian digits. */
export const Ltr = ({ children }: { children: string }) => <bdi dir="ltr">{toPersianDigits(children)}</bdi>;

const COLUMNS: readonly Column<UserListItem>[] = [
  {
    key: 'name',
    header: 'نام',
    cell: (u) => (
      <Link
        to={`/users/${encodeURIComponent(u.id)}`}
        className="font-medium text-primary underline focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        {u.fullName}
      </Link>
    ),
  },
  { key: 'role', header: 'نقش', cell: (u) => roleLabel(u.role) },
  {
    key: 'status',
    header: 'وضعیت',
    cell: (u) => <Badge variant={STATUS_VARIANT[u.status]}>{STATUS_LABELS[u.status]}</Badge>,
  },
  { key: 'nid', header: 'کد ملی', cell: (u) => <Ltr>{u.maskedNationalId}</Ltr> },
  { key: 'mobile', header: 'موبایل', cell: (u) => <Ltr>{u.mobile}</Ltr> },
  { key: 'province', header: 'استان', cell: (u) => u.province },
  { key: 'city', header: 'شهر', cell: (u) => u.city },
  { key: 'sport', header: 'رشته', cell: (u) => u.sport },
  { key: 'created', header: 'تاریخ ثبت', cell: (u) => <bdi dir="ltr">{toJalali(new Date(u.createdAt))}</bdi> },
];

export default function UsersPage() {
  const [sp, setSp] = useSearchParams();
  const filters = useMemo(() => filtersFromParams(sp), [sp]);
  // Search text is PII: component state + POST body only. Never in the URL, document title or query key text.
  const [q, setQ] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');

  const filtersRef = useRef(filters);
  filtersRef.current = filters;
  const appliedQ = useRef('');

  const setFilters = useCallback(
    (next: UserFilters, replace = false) => setSp(filtersToParams(next), { replace }),
    [setSp],
  );

  // Debounce the search text; a changed query returns to page 1.
  useEffect(() => {
    const t = setTimeout(() => {
      const next = q.trim();
      if (next === appliedQ.current) return;
      appliedQ.current = next;
      setDebouncedQ(next);
      if (filtersRef.current.page > 1) setFilters({ ...filtersRef.current, page: 1 }, true);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [q, setFilters]);

  const provinces = useProvinces();
  const sports = useSports();
  const cities = useCities(filters.provinceIds);
  const cityOptions = useMemo(
    () => filters.provinceIds.flatMap((p) => cities.byProvince.get(p) ?? []),
    [filters.provinceIds, cities.byProvince],
  );

  const onProvinces = (ids: string[]) => {
    let cityIds: string[] = [];
    if (ids.length > 0) {
      const kept = new Set(ids.flatMap((p) => (cities.byProvince.get(p) ?? []).map((c) => c.id)));
      const removed = new Set(
        filters.provinceIds.filter((p) => !ids.includes(p)).flatMap((p) => (cities.byProvince.get(p) ?? []).map((c) => c.id)),
      );
      const allKeptLoaded = ids.every((p) => cities.byProvince.has(p));
      cityIds = filters.cityIds.filter((c) => (allKeptLoaded ? kept.has(c) : !removed.has(c) || kept.has(c)));
    }
    setFilters({ ...filters, provinceIds: ids, cityIds, page: 1 });
  };

  const body = useMemo(() => buildSearchBody(filters, debouncedQ), [filters, debouncedQ]);
  const query = useUsersSearch(body);

  const clearAll = () => {
    setQ('');
    appliedQ.current = '';
    setDebouncedQ('');
    setFilters(EMPTY_FILTERS);
  };

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-xl font-bold">کاربران</h2>
      <Card>
        <CardContent className="pt-6">
          <UsersFilters
            filters={filters}
            onProvinces={onProvinces}
            onChange={(patch) => setFilters({ ...filters, ...patch })}
            q={q}
            onQ={setQ}
            provinces={provinces.data ?? []}
            sports={sports.data ?? []}
            cities={cityOptions}
            citiesLoading={cities.loading}
          />
          {provinces.isError || sports.isError || cities.failed ? (
            <p className="mt-2 text-xs text-danger-soft-foreground">بارگذاری برخی فهرست‌های فیلتر ناموفق بود.</p>
          ) : null}
        </CardContent>
      </Card>
      <DataTable
        columns={COLUMNS}
        rows={query.data?.items ?? []}
        rowKey={(u) => u.id}
        loading={query.isPending}
        error={query.isError}
        onRetry={() => void query.refetch()}
        empty={{
          title: 'کاربری یافت نشد',
          description: 'با این فیلترها هیچ کاربری وجود ندارد.',
          actionLabel: 'پاک کردن فیلترها',
          onAction: clearAll,
        }}
        page={filters.page}
        pageSize={query.data?.pageSize ?? PAGE_SIZE}
        total={query.data?.total ?? 0}
        onPageChange={(page) => setFilters({ ...filters, page })}
      />
    </div>
  );
}
