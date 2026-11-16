import { ApplicantRoles, RegistrationStatus, type ApplicantRole } from '@seko/shared';
import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';
import type { QueueFilters, QueueSort } from './types';

const STATUSES = Object.values(RegistrationStatus) as RegistrationStatus[];

/** Queue filters + selected application live in the URL so the review screen is linkable and back-button friendly. */
export function useQueueParams() {
  const [params, setParams] = useSearchParams();

  const filters = useMemo<QueueFilters>(() => {
    const status = params.get('status') as RegistrationStatus | null;
    const role = params.get('role') as ApplicantRole | null;
    const page = Number(params.get('page'));
    return {
      status: status && STATUSES.includes(status) ? status : 'pending',
      role: role && (ApplicantRoles as readonly string[]).includes(role) ? role : undefined,
      provinceId: params.get('provinceId') || undefined,
      disciplineId: params.get('disciplineId') || undefined,
      q: params.get('q') || undefined,
      sort: (params.get('sort') === 'newest' ? 'newest' : 'oldest') as QueueSort,
      page: Number.isInteger(page) && page > 0 ? page : 1,
    };
  }, [params]);

  /** Sets filter values (empty → removed). Any change other than `page` resets to page 1. */
  const setFilters = useCallback(
    (patch: Partial<Record<keyof QueueFilters, string | number | undefined>>) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [k, v] of Object.entries(patch)) {
            if (v === undefined || v === '' || (k === 'page' && v === 1)) next.delete(k);
            else next.set(k, String(v));
          }
          if (!('page' in patch)) next.delete('page');
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );

  const selectedId = params.get('id') ?? undefined;
  const select = useCallback(
    (id: string | undefined) =>
      setParams((prev) => {
        const next = new URLSearchParams(prev);
        if (id) next.set('id', id);
        else next.delete('id');
        return next;
      }),
    [setParams],
  );

  return { filters, setFilters, selectedId, select };
}
