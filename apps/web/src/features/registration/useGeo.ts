import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { apiClient } from '@/api/client';
import type { Option } from './controls';

const ListSchema = z.array(z.object({ id: z.string().min(1), name: z.string() }));

/** Province, city and sport lists always come from the API (admin-editable); nothing is hard-coded here. */
async function fetchList(path: string, signal: AbortSignal): Promise<Option[]> {
  return ListSchema.parse(await apiClient.request('GET', path, undefined, { signal }));
}

export function useProvinces() {
  return useQuery({ queryKey: ['geo', 'provinces'], queryFn: ({ signal }) => fetchList('/api/geo/provinces', signal), staleTime: 5 * 60_000 });
}

export function useCities(provinceId: string) {
  return useQuery({
    queryKey: ['geo', 'cities', provinceId],
    enabled: !!provinceId,
    queryFn: ({ signal }) => fetchList(`/api/geo/provinces/${encodeURIComponent(provinceId)}/cities`, signal),
    staleTime: 5 * 60_000,
  });
}

export function useSports() {
  return useQuery({ queryKey: ['sports'], queryFn: ({ signal }) => fetchList('/api/sports', signal), staleTime: 5 * 60_000 });
}

/** Search key: Arabic yeh/kaf -> Persian, ZWNJ/ZWJ/tatweel and diacritics dropped, digits Latin, lower-case, single spaces. */
export function normalizeSearch(s: string): string {
  return s
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[‌‍ـً-ٟ]/g, '')
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function filterByName(options: Option[], query: string): Option[] {
  const q = normalizeSearch(query);
  return q ? options.filter((o) => normalizeSearch(o.name).includes(q)) : options;
}
