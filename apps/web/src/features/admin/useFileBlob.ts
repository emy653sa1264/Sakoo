import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { fetchFileBlob } from './api';

/** Object URL for a private stored file (fetched with the bearer token); revoked when no longer used. */
export function useFileBlob(id: string | undefined) {
  const q = useQuery({
    queryKey: ['file-blob', id],
    queryFn: () => fetchFileBlob(id!),
    enabled: !!id,
    staleTime: Infinity,
    gcTime: 5 * 60_000,
  });
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!q.data) {
      setUrl(undefined);
      return;
    }
    const u = URL.createObjectURL(q.data);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [q.data]);
  return { url, blob: q.data, isLoading: q.isLoading, error: q.error };
}
