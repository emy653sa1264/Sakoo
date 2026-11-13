import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/api/client';
import {
  RefListSchema,
  UserDetailSchema,
  UserSearchResponseSchema,
  parseOrThrow,
  type AccountStatus,
  type UserDetail,
} from '@/api/schemas';
import { searchKey, type SearchBody } from './model';

const detailKey = (id: string) => ['users', 'detail', id] as const;

/** POST so that no PII (q, filters) can ever appear in a URL. The key holds a hash, see searchKey. */
export function useUsersSearch(body: SearchBody) {
  return useQuery({
    queryKey: searchKey(body),
    queryFn: async ({ signal }) =>
      parseOrThrow(UserSearchResponseSchema, await apiClient.request('POST', '/api/admin/users/search', body, { signal })),
  });
}

export function useUserDetail(id: string) {
  return useQuery({
    queryKey: detailKey(id),
    queryFn: async ({ signal }) =>
      parseOrThrow(UserDetailSchema, await apiClient.request('GET', `/api/admin/users/${encodeURIComponent(id)}`, undefined, { signal })),
  });
}

export function useStatusChange(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (vars: { to: AccountStatus; reason?: string }): Promise<UserDetail> =>
      parseOrThrow(
        UserDetailSchema,
        await apiClient.request('POST', `/api/admin/users/${encodeURIComponent(id)}/status`, vars),
      ),
    onSuccess: async (data) => {
      qc.setQueryData(detailKey(id), data);
      qc.invalidateQueries({ queryKey: ['users', 'search'] }).catch(() => undefined);
      await qc.invalidateQueries({ queryKey: detailKey(id) });
    },
  });
}

const STATIC = { staleTime: 5 * 60_000 } as const;

export function useProvinces() {
  return useQuery({
    queryKey: ['geo', 'provinces'],
    queryFn: async ({ signal }) => parseOrThrow(RefListSchema, await apiClient.request('GET', '/api/geo/provinces', undefined, { signal })),
    ...STATIC,
  });
}

export function useSports() {
  return useQuery({
    queryKey: ['sports'],
    queryFn: async ({ signal }) => parseOrThrow(RefListSchema, await apiClient.request('GET', '/api/sports', undefined, { signal })),
    ...STATIC,
  });
}

/** Cities of every selected province: Map<provinceId, {id,name}[]> containing the provinces loaded so far. */
export function useCities(provinceIds: readonly string[]) {
  return useQueries({
    queries: provinceIds.map((pid) => ({
      queryKey: ['geo', 'cities', pid],
      queryFn: async ({ signal }: { signal: AbortSignal }) =>
        parseOrThrow(RefListSchema, await apiClient.request('GET', `/api/geo/provinces/${encodeURIComponent(pid)}/cities`, undefined, { signal })),
      ...STATIC,
    })),
    combine: (results) => {
      const byProvince = new Map<string, { id: string; name: string }[]>();
      const failedProvinces = new Set<string>();
      results.forEach((r, i) => {
        if (r.data) byProvince.set(provinceIds[i], r.data);
        else if (r.isError) failedProvinces.add(provinceIds[i]);
      });
      return {
        byProvince,
        failedProvinces,
        loading: results.some((r) => r.isPending),
        failed: failedProvinces.size > 0,
        retry: () => results.forEach((r) => r.isError && void r.refetch()),
      };
    },
  });
}
