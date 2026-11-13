import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/api/client';
import { CitySchema, RefListSchema, SportListSchema, SportSchema, parseOrThrow, type City, type Sport } from '@/api/schemas';

const SPORTS = ['catalog', 'sports'] as const;
const citiesKey = (provinceId: string) => ['catalog', 'cities', provinceId] as const;

export function useAdminSports() {
  return useQuery({
    queryKey: SPORTS,
    queryFn: async ({ signal }) =>
      parseOrThrow(SportListSchema, await apiClient.request('GET', '/api/admin/sports', undefined, { signal })),
  });
}

function useSportWrite<V>(call: (v: V) => { method: string; path: string; body: unknown }) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: V): Promise<Sport> => {
      const { method, path, body } = call(v);
      return parseOrThrow(SportSchema, await apiClient.request(method, path, body));
    },
    onSuccess: (s, v) => {
      const isNew = call(v).method === 'POST';
      qc.setQueryData<Sport[]>(SPORTS, (old) => (old ? (isNew ? [...old, s] : old.map((x) => (x.id === s.id ? s : x))) : old));
    },
  });
}

export const useAddSport = () =>
  useSportWrite<{ name: string; slug?: string }>((body) => ({ method: 'POST', path: '/api/admin/sports', body }));
export const useEditSport = () =>
  useSportWrite<{ id: string; name?: string; order?: number }>(({ id, ...body }) => ({
    method: 'PUT',
    path: `/api/admin/sports/${encodeURIComponent(id)}`,
    body,
  }));
export const useToggleSport = () =>
  useSportWrite<{ id: string; active: boolean }>(({ id, active }) => ({
    method: 'PUT',
    path: `/api/admin/sports/${encodeURIComponent(id)}/active`,
    body: { active },
  }));

export function useCityProvinces() {
  return useQuery({
    queryKey: ['catalog', 'provinces'],
    queryFn: async ({ signal }) =>
      parseOrThrow(RefListSchema, await apiClient.request('GET', '/api/geo/provinces', undefined, { signal })),
  });
}

export function useProvinceCities(provinceId: string) {
  return useQuery({
    queryKey: citiesKey(provinceId),
    enabled: provinceId !== '',
    queryFn: async ({ signal }) =>
      parseOrThrow(
        RefListSchema,
        await apiClient.request('GET', `/api/geo/provinces/${encodeURIComponent(provinceId)}/cities`, undefined, { signal }),
      ),
  });
}

export function useCityWrite(provinceId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id?: string; name: string }): Promise<City> =>
      parseOrThrow(
        CitySchema,
        v.id
          ? await apiClient.request('PUT', `/api/admin/cities/${encodeURIComponent(v.id)}`, { name: v.name })
          : await apiClient.request('POST', '/api/admin/cities', { provinceId, name: v.name }),
      ),
    onSuccess: (c, v) => {
      const row = { id: c.id, name: c.name };
      qc.setQueryData<{ id: string; name: string }[]>(citiesKey(provinceId), (old) =>
        old ? (v.id ? old.map((x) => (x.id === c.id ? row : x)) : [...old, row]) : old,
      );
    },
  });
}
