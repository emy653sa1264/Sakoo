import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/api/client';
import { SETTING_SCHEMAS, SettingResultSchema, SettingsSchema, parseOrThrow, type SettingKey, type Settings } from '@/api/schemas';

const KEY = ['settings'] as const;

export function useSettings() {
  return useQuery({
    queryKey: KEY,
    queryFn: async ({ signal }) =>
      parseOrThrow(SettingsSchema, await apiClient.request('GET', '/api/admin/settings', undefined, { signal })),
  });
}

/** PUT /api/admin/settings/:key with exactly `{ value }`; the echoed value must match that key's schema. */
export function useSaveSetting<K extends SettingKey>(key: K) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (value: Settings[K]) => {
      const res = parseOrThrow(
        SettingResultSchema,
        await apiClient.request('PUT', `/api/admin/settings/${encodeURIComponent(key)}`, { value }),
      );
      return parseOrThrow(SETTING_SCHEMAS[key] as never, res.value) as Settings[K];
    },
    // The PUT may have been applied even when the echo is unusable: re-read the server truth.
    onError: () => void qc.invalidateQueries({ queryKey: KEY }),
    onSuccess: (saved) => {
      qc.setQueryData<Settings>(KEY, (old) => (old ? { ...old, [key]: saved } : old));
    },
  });
}
