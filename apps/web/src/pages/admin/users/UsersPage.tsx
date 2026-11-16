import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, RotateCw, Users } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import type { Role } from '@seko/shared';
import { RoleLabels } from '@seko/shared';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { fetchUsers, platformKeys, USERS_PAGE_SIZE, type UserFilters, type UserStatusFilter } from '@/features/admin/platform-api';
import { faDate, faInt, faNum, faRelative } from '@/lib/format';
import { cn } from '@/lib/utils';
import { AdminSearch, FilterSelect } from '../commerce/parts';
import { Initials } from '../components/RegistrationQueue';
import { AccountBadge, roleText, USER_ROLES } from './parts';

const GRID = 'md:grid md:grid-cols-[minmax(0,1.6fr)_minmax(0,1.3fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_minmax(0,0.7fr)] md:items-center md:gap-3';

function useUserFilters(): [UserFilters, (patch: Partial<Record<keyof UserFilters, string | number | undefined>>) => void] {
  const [params, setParams] = useSearchParams();
  const role = params.get('role') as Role | null;
  const status = params.get('status') as UserStatusFilter | null;
  const filters: UserFilters = {
    q: params.get('q') || undefined,
    role: role && USER_ROLES.includes(role) ? role : undefined,
    status: status === 'active' || status === 'suspended' ? status : undefined,
    page: Math.max(1, Number(params.get('page')) || 1),
  };
  const set = (patch: Partial<Record<keyof UserFilters, string | number | undefined>>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined || v === '' || (k === 'page' && v === 1)) next.delete(k);
      else next.set(k, String(v));
    }
    if (!('page' in patch)) next.delete('page');
    setParams(next, { replace: true });
  };
  return [filters, set];
}

/** /admin/users — every account on the platform (board 06 table look). */
export default function UsersPage() {
  const [filters, setFilters] = useUserFilters();
  const q = useQuery({ queryKey: platformKeys.users(filters), queryFn: () => fetchUsers(filters), placeholderData: (p) => p });
  const pages = Math.max(1, Math.ceil((q.data?.total ?? 0) / USERS_PAGE_SIZE));

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[26px] leading-tight font-extrabold text-ink sm:text-h1">کاربران</h1>
          <p className="mt-1 text-sm text-ink-2">
            {q.data ? `${faInt(q.data.total)} حساب` : 'همهٔ حساب‌های سکو'} · جستجو با نام، موبایل یا کد ملی
          </p>
        </div>
        <AdminSearch label="جستجوی کاربر" placeholder="نام، موبایل یا کد ملی" value={filters.q ?? ''} onChange={(v) => setFilters({ q: v || undefined })} />
      </header>

      <section aria-label="فهرست کاربران" className="overflow-hidden rounded-card border border-line/70 bg-white shadow-card">
        <div className="flex flex-wrap items-center gap-2 px-4 py-4 sm:px-5">
          <FilterSelect
            label="نقش"
            value={filters.role ?? ''}
            onChange={(v) => setFilters({ role: v || undefined })}
            options={USER_ROLES.map((r) => ({ v: r, label: RoleLabels[r] }))}
          />
          <FilterSelect
            label="وضعیت حساب"
            value={filters.status ?? ''}
            onChange={(v) => setFilters({ status: v || undefined })}
            options={[
              { v: 'active', label: 'فعال' },
              { v: 'suspended', label: 'مسدود' },
            ]}
          />
        </div>

        <div className={cn('hidden border-b border-line px-4 pb-2.5 text-[13px] font-medium text-ink-2 sm:px-5', GRID)} aria-hidden="true">
          <span>کاربر</span>
          <span>نقش‌ها</span>
          <span>عضویت</span>
          <span>آخرین ورود</span>
          <span>وضعیت</span>
        </div>

        {q.isLoading ? (
          <ul aria-busy="true" aria-label="در حال بارگذاری" className="divide-y divide-line">
            {Array.from({ length: 6 }, (_, i) => (
              <li key={i} className="flex items-center gap-3 px-4 py-4">
                <Skeleton className="size-10 rounded-full" />
                <Skeleton className="h-4 w-40" />
              </li>
            ))}
          </ul>
        ) : q.isError ? (
          <div className="px-5 py-10 text-center">
            <p className="text-sm text-danger">{q.error.message}</p>
            <Button variant="outline" size="sm" className="mt-3" onClick={() => q.refetch()}>
              <RotateCw aria-hidden="true" />
              تلاش دوباره
            </Button>
          </div>
        ) : !q.data?.items.length ? (
          <EmptyState
            className="m-4 border-line"
            icon={Users}
            title="کاربری پیدا نشد"
            description={filters.q || filters.role || filters.status ? 'فیلترها یا عبارت جستجو را تغییر دهید.' : undefined}
          />
        ) : (
          <ul className="divide-y divide-line">
            {q.data.items.map((u) => (
              <li key={u.id}>
                <Link
                  to={`/admin/users/${u.id}`}
                  className={cn(
                    'relative flex flex-wrap items-center gap-x-3 gap-y-1.5 py-3.5 ps-[68px] pe-4 text-sm transition-colors hover:bg-surface/70 focus-visible:outline-2 focus-visible:outline-primary md:px-5 md:py-3',
                    GRID,
                  )}
                >
                  <span className="order-1 flex min-w-0 flex-1 items-center gap-3 md:order-none">
                    <Initials id={u.id} name={u.name ?? 'ک'} className="absolute start-4 top-3.5 md:static" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold text-ink">{u.name ?? 'بدون نام'}</span>
                      <span className="mt-0.5 block text-caption text-ink-2" dir="ltr" style={{ textAlign: 'right' }}>
                        {faNum(u.mobile)}
                      </span>
                    </span>
                  </span>
                  <span className="order-3 basis-full md:hidden" aria-hidden="true" />
                  <span className="order-4 min-w-0 text-caption text-ink-2 md:order-none md:text-sm md:text-ink">
                    {u.roles.length ? u.roles.map(roleText).join('، ') : 'بدون نقش'}
                  </span>
                  <span className="order-4 hidden text-ink-2 md:order-none md:block">{faDate(u.createdAt)}</span>
                  <span className={cn('order-4 text-caption text-ink-2 md:order-none md:block md:text-sm', !u.lastLoginAt && 'hidden')}>
                    <span className="md:hidden">· ورود </span>
                    {u.lastLoginAt ? faRelative(u.lastLoginAt) : '—'}
                  </span>
                  <span className="order-2 md:order-none">
                    <AccountBadge suspended={u.suspended} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}

        {pages > 1 && (
          <nav aria-label="صفحه‌بندی" className="flex items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm text-ink-2 sm:px-5">
            <span>
              صفحهٔ {faInt(filters.page)} از {faInt(pages)}
            </span>
            <div className="flex gap-2">
              <Button variant="outline" size="icon-sm" aria-label="صفحهٔ قبل" disabled={filters.page <= 1} onClick={() => setFilters({ page: filters.page - 1 })}>
                <ChevronRight aria-hidden="true" />
              </Button>
              <Button variant="outline" size="icon-sm" aria-label="صفحهٔ بعد" disabled={filters.page >= pages} onClick={() => setFilters({ page: filters.page + 1 })}>
                <ChevronLeft aria-hidden="true" />
              </Button>
            </div>
          </nav>
        )}
      </section>
    </div>
  );
}
