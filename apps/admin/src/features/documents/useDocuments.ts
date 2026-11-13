import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/api/client';
import { DocActionResultSchema, DocByUserSchema, DocSearchResponseSchema, SignedUrlSchema, parseOrThrow } from '@/api/schemas';
import type { DocSearchBody } from './model';

const byUserKey = (userId: string) => ['documents', 'by-user', userId] as const;

/** POST: filters never reach a URL. The key holds only non-PII filters. */
export function useDocumentsSearch(body: DocSearchBody) {
  return useQuery({
    queryKey: ['documents', 'search', body],
    queryFn: async ({ signal }) =>
      parseOrThrow(DocSearchResponseSchema, await apiClient.request('POST', '/api/admin/documents/search', body, { signal })),
  });
}

export function useDocumentsByUser(userId: string) {
  return useQuery({
    queryKey: byUserKey(userId),
    queryFn: async ({ signal }) =>
      parseOrThrow(DocByUserSchema, await apiClient.request('GET', `/api/admin/documents/by-user/${encodeURIComponent(userId)}`, undefined, { signal })),
  });
}

/**
 * Signed URL fetch. Deliberately NOT a query/mutation: the URL is a secret capability and must live only in the
 * viewer's component state (never in the React Query caches). Caller owns the AbortSignal.
 */
export async function fetchSignedUrl(docId: string, signal: AbortSignal) {
  return parseOrThrow(
    SignedUrlSchema,
    await apiClient.request('GET', `/api/admin/documents/${encodeURIComponent(docId)}/url`, undefined, { signal }),
  );
}

export function useDocumentAction(userId: string, docId: string, kind: 'approve' | 'reject') {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (vars: { reason?: string }) =>
      parseOrThrow(
        DocActionResultSchema,
        await apiClient.request('POST', `/api/admin/documents/${encodeURIComponent(docId)}/${kind}`, kind === 'reject' ? { reason: vars.reason } : undefined),
      ),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['documents', 'search'] }),
        qc.invalidateQueries({ queryKey: byUserKey(userId) }),
        qc.invalidateQueries({ queryKey: ['users', 'detail', userId] }),
      ]);
    },
  });
}
